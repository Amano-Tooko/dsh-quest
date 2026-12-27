import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { metricChecks, parseMetric, testCheck } from './checks.js';

export const name = 'dsh-quest-verifier';
export const inject = ['tools', 'sandboxPolicy'];
const base = 'quest-evidence';
const ttl = 60 * 60 * 1000;
const maxText = 256 * 1024;
const filename = /^[a-z0-9][a-z0-9_-]{0,47}\.(json|csv|txt|png|bin|zip|pdf|xml|dat|step|stp)$/i;
const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)\./i;
const refused = reason => ({ ready:false, error:reason });
const samePath = (a,b) => path.relative(a,b) === '';
const exact = (obj, keys) => Object.keys(obj).every(k => keys.includes(k));

function directory(dir) {
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.isSymbolicLink() || !samePath(dir, fs.realpathSync.native(dir)))
    throw Error('unsafe directory');
  return st;
}

function scope(ctx, exec) {
  const agent = exec?.agent, session = agent?.session, header = session?.header;
  if (exec?.host !== undefined || exec?.signal?.aborted || !agent?.id ||
      agent.id !== session?.id || header?.id !== agent.id || typeof agent.id !== 'string') return;
  const root = header.cwd;
  if (typeof root !== 'string' || !path.isAbsolute(root) || /^[\\/]{2}/.test(root) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(root)) ||
      samePath(root, path.parse(root).root)) return;
  const policy = ctx.sandboxPolicy.resolve({session});
  if (policy.sessionId !== session.id || !path.isAbsolute(policy.workspaceRoot) ||
      !samePath(root,policy.workspaceRoot)) return;
  const st = directory(root);
  return { id:agent.id, root:path.resolve(root), identity:st.dev+':'+st.ino };
}

function contract(a) {
  if (!exact(a,['action','task','artifact','tests','metrics'])) return;
  if ('artifact' in a && (typeof a.artifact !== 'string' || !filename.test(a.artifact) || reserved.test(a.artifact))) return;
  // Require the expected test names up front. Node also reports an empty
  // script with exit 0 as a passing file-level test, which is not proof.
  if ('tests' in a && (!Array.isArray(a.tests) || !a.tests.length || a.tests.length > 8 ||
      new Set(a.tests).size !== a.tests.length ||
      Array.from(a.tests).some(x=>typeof x !== 'string' || !/^[a-z0-9_\u4e00-\u9fff][a-z0-9_ \u4e00-\u9fff-]{0,47}$/i.test(x)))) return;
  if ('metrics' in a && (!Array.isArray(a.metrics) || !a.metrics.length || a.metrics.length > 6)) return;
  const metrics = Array.from(a.metrics ?? [],parseMetric);
  if (metrics.some(m => !m) || (!metrics.length && !a.tests)) return;
  return { artifact:a.artifact, tests:a.tests?.slice(), metrics };
}

function sameFile(a,b) {
  return ['dev','ino','size','mtimeMs','ctimeMs','birthtimeMs','nlink'].every(key => a[key] === b[key]);
}

// Only a generated, previously absent subdirectory of the policy workspace.
// Never open arbitrary paths, devices or links. Cap reads even if a file grows.
function evidence(run, file, metadataOnly = false) {
  const parent = path.join(run.root,base), folder = path.join(parent,run.key);
  const target = path.join(folder,file);
  let fd;
  try {
    directory(parent);
    directory(folder);
    const st = fs.lstatSync(target);
    if (!st.isFile() || st.nlink !== 1 || !samePath(target,fs.realpathSync.native(target)))
      return { error:'Unsafe evidence' };
    // NTFS fractional times can lead Date.now() by just over 1 ms.
    // No grace before begin: a stale mtime must never pass.
    if (!(st.mtimeMs >= run.start && st.mtimeMs <= Date.now()+2 && st.birthtimeMs >= run.start))
      return { error:'Evidence outside this run' };
    if (metadataOnly) return { size:st.size };
    if (!st.size || st.size > maxText) return { error:'Empty or oversized evidence' };
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
    fd = fs.openSync(target,O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    if (!sameFile(st,fs.fstatSync(fd))) return { error:'Evidence changed' };
    const data = Buffer.alloc(st.size+1);
    if (fs.readSync(fd,data,0,data.length,0) !== st.size || !sameFile(st,fs.fstatSync(fd)) ||
        !sameFile(st,fs.lstatSync(target))) return { error:'Evidence changed' };
    directory(parent);
    directory(folder);
    const text = new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,st.size));
    if (!text.includes('\0')) return { text };
    return { error:'Invalid text' };
  } catch (e) {
    return e.code === 'ENOENT' ? { missing:true, error:'Evidence missing' } : { error:'Unsafe or unreadable evidence' };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function verify(run) {
  const checks = [], evidenceNotes = [];
  function add(name,[state,reason]) {
    checks.push({ name,state });
    evidenceNotes.push({ name,reason });
  }
  if (run.artifact) {
    const f = evidence(run,run.artifact,true);
    add('Artifact',f.missing || f.size === 0 ? ['failed','Missing or empty artifact'] :
      f.error ? ['skipped',f.error] : ['passed','Fresh nonempty file']);
  }
  if (run.tests) {
    const f = evidence(run,'tests.tap');
    add('Node tests',f.error ? ['skipped',f.error] : testCheck(f.text,run.tests));
  }
  if (run.metrics.length) {
    const f = evidence(run,'metrics.log');
    const results = f.error ? run.metrics.map(() => ['skipped',f.error]) : metricChecks(f.text,run.metrics);
    results.forEach((item,i) => add('Metric '+(i+1),item));
  }
  const ready = checks.every(c => c.state === 'passed');
  const summary = ready ? 'Quest checks passed' : 'Quest checks incomplete or failed';
  return { ready, report:{ summary,checks }, evidence:evidenceNotes };
}

const parameters = {
  type:'object', additionalProperties:false, required:['action','task'],
  properties:{
    action:{ type:'string', enum:['begin','check'] },
    task:{ type:'string', description:'Current work task ID, e.g. t123ab.' },
    artifact:{ type:'string', description:'Optional output basename such as result.json. No paths.' },
    tests:{ type:'array', items:{type:'string'}, description:'1–8 required flat Node test names in tests.tap, e.g. ["smoke"]. Use node --test --test-reporter=tap.' },
    metrics:{ type:'array', items:{type:'string'}, description:'1–6 mandatory limits in order, e.g. ["val_loss < 0.1"]. Read metrics.log.' },
    run:{ type:'string', description:'For check only. Use the run from begin.' },
  },
};
const string = {type:'string'};
const rows = (key,field) => ({ type:'array', items:{ type:'object', additionalProperties:false,
  required:['name',key], properties:{ name:string,[key]:field } } });
const schema = {
  type:'object', additionalProperties:false, required:['ready'],
  properties:{
    ready:{type:'boolean'}, error:string, run:string, folder:string,
    evidence:rows('reason',string),
    report:{ type:'object',additionalProperties:false,required:['summary','checks'],
      properties:{summary:string,checks:rows('state',{type:'string',enum:['passed','failed','skipped']})} },
  },
};

export function apply(ctx) {
  // One active contract per local session. No background activity or persistent state.
  const runs = new Map();
  ctx.tools.register({
    name:'quest_verify',
    description:'Local read-only evidence checks, no command execution. Before each attempt use begin with task, tests and/or metrics, optional artifact. Produce fresh outputs inside the returned folder using your normal authorized workflow. Then check with only task and run. Only if ready:true may you pass report to peers_work with done. Otherwise fix and begin again or ask for help. No automatic Hive enforcement.',
    parameters,
    output:{ schema,render:(_args,value) => [{type:'text',text:JSON.stringify(value)}] },
    isConcurrencySafe:() => false,
    async execute(a,exec) {
      const id = exec?.agent?.id;
      try {
        const session = scope(ctx,exec);
        const run = runs.get(id);
        if (!session || (run && (run.identity !== session.identity || run.root !== session.root))) {
          runs.delete(id);
          if (!session || a?.action !== 'begin') return refused('Local session or workspace unavailable');
        }
        if (a?.action === 'begin') runs.delete(id);
        if (!a || typeof a.task !== 'string' || !/^t[a-z0-9]{5}$/.test(a.task))
          return refused('Expected a Hive task ID');
        if (a.action === 'begin') {
          const spec = contract(a);
          if (!spec) return refused('Invalid contract. Require tests or numeric limits');
          const key = randomBytes(16).toString('hex');
          const parent = path.join(session.root,base);
          try {
            directory(parent);
            if (fs.lstatSync(path.join(parent,key),{throwIfNoEntry:false})) return refused('Run collision');
          } catch (e) {
            if (e.code !== 'ENOENT') throw e;
          }
          if (runs.size >= 256) runs.delete(runs.keys().next().value);
          const entry = {...session,...spec,start:Date.now(),key,task:a.task};
          runs.set(id,entry);
          // Keep the start boundary strict. Let sub-ms filesystem clock skew
          // settle before the producer can see the new output folder.
          await delay(5);
          if (runs.get(id) !== entry || exec.signal?.aborted) return refused('Run superseded or cancelled');
          return { ready:false, run:key, folder:base+'/'+key };
        }
        if (a.action !== 'check' || !exact(a,['action','task','run']) || !run ||
            run.task !== a.task || run.key !== a.run || Date.now() < run.start || Date.now()-run.start > ttl)
          return refused('Missing, mismatched or expired run. Begin again');
        return verify(run);
      } catch {
        runs.delete(id);
        return refused('Cannot verify local workspace or evidence');
      }
    },
  });
}
