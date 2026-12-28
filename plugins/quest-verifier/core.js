import fs from 'node:fs';
import { checkBinding, verifySuite } from './suite.js';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { metricChecks, parseMetric, testCheck } from './checks.js';
import { roots, currentStore, directory, hash, readText } from './storage.js';

export const schemaVersion = 1;
const base = 'quest-evidence';
const ttl = 60 * 60 * 1000;
const maxText = 256 * 1024;
const filename = /^[a-z0-9][a-z0-9_-]{0,47}\.(json|csv|txt|png|bin|zip|pdf|xml|dat|step|stp)$/i;
const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)\./i;
const exact = (obj,keys) => Object.keys(obj).every(k => keys.includes(k));
const taskName = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
export const refusal = code => ({schemaVersion,status:'error',ready:false,code});

function valid(a) {
  return a && Object.getPrototypeOf(a) === Object.prototype &&
    a.schemaVersion === schemaVersion && typeof a.task === 'string' && taskName.test(a.task);
}

function contract(a) {
  if (!exact(a,['schemaVersion','task','artifact','tests','metrics','baseline'])) return;
  if ('baseline' in a && ('tests' in a || typeof a.baseline !== 'string' || !/^[a-f0-9]{64}$/.test(a.baseline))) return;
  if ('artifact' in a && (typeof a.artifact !== 'string' || !filename.test(a.artifact) || reserved.test(a.artifact))) return;
  // Require the expected test names up front. Node also reports an empty
  // script with exit 0 as a passing file-level test, which is not proof.
  if ('tests' in a && (!Array.isArray(a.tests) || !a.tests.length || a.tests.length > 256 ||
      new Set(a.tests).size !== a.tests.length ||
      Array.from(a.tests).some(x=>typeof x !== 'string' || !/^[a-z0-9_\u4e00-\u9fff][a-z0-9_ \u4e00-\u9fff-]{0,47}$/i.test(x)))) return;
  if ('metrics' in a && (!Array.isArray(a.metrics) || !a.metrics.length || a.metrics.length > 6)) return;
  const metrics = Array.from(a.metrics ?? [],parseMetric);
  if (metrics.some(m => !m) || (!metrics.length && !a.tests && !a.baseline)) return;
  return { artifact:a.artifact, tests:a.tests?.slice(), metrics };
}

// Only a generated, previously absent subdirectory of the policy workspace.
// Never open arbitrary paths, devices or links. Cap reads even if a file grows.
function evidence(run, file, metadataOnly = false) {
  const parent = path.join(run.root,base), folder = path.join(parent,run.key);
  const target = path.join(folder,file);
  try {
    directory(parent);
    directory(folder);
    const st = fs.lstatSync(target);
    if (!st.isFile() || st.nlink !== 1 || path.relative(target,fs.realpathSync.native(target)))
      return { error:'Unsafe evidence' };
    // NTFS fractional times can lead Date.now() by just over 1 ms.
    // No grace before begin: a stale mtime must never pass.
    if (!(st.mtimeMs >= run.start && st.mtimeMs <= Date.now()+2 && st.birthtimeMs >= run.start))
      return { error:'Evidence outside this run' };
    if (metadataOnly) return { size:st.size };
    if (!st.size || st.size > maxText) return { error:'Empty or oversized evidence' };
    const text = readText(target,st,maxText);
    directory(parent);
    directory(folder);
    return { text };
  } catch (e) {
    return e.code === 'ENOENT' ? { missing:true, error:'Evidence missing' } : { error:'Unsafe or unreadable evidence' };
  }
}

function assess(run,options,request) {
  const checks = [];
  function add(name,[state,reason]) {
    checks.push({name,state:state === 'skipped' ? 'unverified' : state,reason});
  }
  if (run.artifact) {
    const f = evidence(run,run.artifact,true);
    add('Artifact',f.missing || f.size === 0 ? ['failed','Missing or empty artifact'] :
      f.error ? ['skipped',f.error] : ['passed','Fresh nonempty file']);
  }
  if (request.baseline) add('Protected suite',verifySuite(options,request,run.key));
  if (run.tests) {
    const f = evidence(run,'tests.tap');
    add('Node tests',f.error ? ['skipped',f.error] : testCheck(f.text,run.tests));
  }
  if (run.metrics.length) {
    const f = evidence(run,'metrics.log');
    const results = f.error ? run.metrics.map(() => ['skipped',f.error]) : metricChecks(f.text,run.metrics);
    results.forEach((item,i) => add('Metric '+(i+1),item));
  }
  // Absence of a required artifact is an observed failure of existence.
  // We keep missing/unusable measurements distinct in the check list.
  const status = checks.some(c=>c.state === 'failed') ? 'failed' :
    checks.length && checks.every(c=>c.state === 'passed') ? 'passed' : 'unverified';
  return {schemaVersion,status,ready:status === 'passed',run:run.key,checks};
}

const runKey = text => hash(text).slice(0,32);
const stale = () => refusal('RUN_UNAVAILABLE');

// workspace and stateDir are host policy, never fields of a request. Omit
// stateDir for a process-local verifier (including the DSH adapter).
export function createVerifier(options = {}) {
  let store, binding;
  const workspace = options?.workspace, stateDir = options?.stateDir;
  function open() {
    const {ws,state} = roots(workspace,stateDir);
    const id = ws.id + (state?.id ?? '');
    if (!store) {
      binding = id;
      store = currentStore(state,hash(id));
    }
    if (id !== binding) throw Error('changed root');
    return ws;
  }
  async function begin(a) {
    try {
      if (!valid(a) || !contract(a)) return refusal('INVALID_CONTRACT');
      const ws = open();
      if (!checkBinding({workspace,stateDir},a)) return refusal('BASELINE_REQUIRED');
      const previous=store.get(a.task);
      if (!a.baseline && previous && JSON.parse(previous).request.baseline) return refusal('BASELINE_REQUIRED');
      const text = JSON.stringify({workspace:hash(binding),nonce:randomBytes(16).toString('hex'),start:Date.now(),request:a});
      const key = runKey(text);
      const parent = path.join(ws.path,base);
      if (fs.lstatSync(parent,{throwIfNoEntry:false})) {
        directory(parent);
        if (fs.lstatSync(path.join(parent,key),{throwIfNoEntry:false})) return refusal('RUN_COLLISION');
      }
      store.put(a.task,text);
      // Allow fractional filesystem clock skew without accepting old mtimes.
      await delay(5);
      open();
      if (store.get(a.task) !== text) return stale();
      return {schemaVersion,status:'begun',ready:false,run:key,folder:base+'/'+key};
    } catch { return refusal('BEGIN_UNAVAILABLE'); }
  }
  async function verify(a) {
    try {
      if (!valid(a) || !exact(a,['schemaVersion','task','run']) ||
          typeof a.run !== 'string' || !/^[a-f0-9]{32}$/.test(a.run)) return refusal('INVALID_REQUEST');
      const ws = open();
      const text = store.get(a.task);
      if (!text || runKey(text) !== a.run) return stale();
      const {workspace:owner,start,request} = JSON.parse(text);
      const spec = valid(request) && contract(request);
      if (!spec || owner !== hash(binding) || request.task !== a.task || !Number.isSafeInteger(start) ||
          Date.now() < start || Date.now()-start > ttl) return stale();
      if (!checkBinding({workspace,stateDir},request)) return refusal('BASELINE_REQUIRED');
      const result = assess({...spec,root:ws.path,key:a.run,start},{workspace,stateDir},request);
      if (!checkBinding({workspace,stateDir},request)) return refusal('BASELINE_REQUIRED');
      open();
      return store.get(a.task) === text ? result : stale();
    } catch { return refusal('VERIFY_UNAVAILABLE'); }
  }
  return {begin,verify};
}
