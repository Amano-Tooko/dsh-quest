// Host-only admission and capture. The host owns stateDir, pins the returned
// baseline, selects the runner, and provides its full TAP stream independently.
// No producer path, workspace report or model-supplied assertion is trusted.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { directory, hash, roots, currentStore, readBytes, readText } from './storage.js';

const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const taskId = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(x);
const valid = (v,keys) => v && Object.getPrototypeOf(v) === Object.prototype &&
  v.schemaVersion === 1 && taskId(v.task) && Object.keys(v).every(k=>keys.includes(k));
const error = code => ({schemaVersion:1,status:'error',ready:false,code});
const countLimit = 1024;

// Only flat Node TAP 13 with complete accounting, including failing cases.
// Unknown reporters, nested suites, skips at enrollment and duplicate titles
// cannot establish a baseline. Discard diagnostics and hash all case names.
function parseTap(tap,exitCode) {
  if (typeof tap !== 'string' || Buffer.byteLength(tap)>2097152 || tap.includes('\0') ||
      ![0,1].includes(exitCode)) return;
  const lines = tap.replaceAll('\r\n','\n').trimEnd().split('\n');
  if (lines[0]!=='TAP version 13' || !/^# duration_ms \d+(?:\.\d+)?$/.test(lines.pop())) return;
  const tail = lines.slice(-8);
  const total = Number(/^1\.\.([1-9]\d{0,3})$/.exec(tail[0])?.[1]);
  if (!total || total>countLimit) return;
  const names = new Set(), failures = [];
  let title, skipped=0, todo=0;
  for (const line of lines.slice(1,-8)) {
    if (line.startsWith('# Subtest: ')) {
      if (title !== undefined) return;
      title = line.slice(11);
      if (!title || /\.(?:[mc]?js|[mc]?ts)$/i.test(title) || title.length>256 || title.trim()!==title || /[\r\n]|#\s*(?:skip|todo)\b/i.test(title)) return;
    } else if (/^(?:not )?ok /.test(line)) {
      if (!title || names.has(title)) return;
      const failed = line.startsWith('not ok ');
      const prefix = (failed?'not ok ':'ok ')+(names.size+1)+' - '+title;
      if (!line.startsWith(prefix)) return;
      const suffix = line.slice(prefix.length);
      if (/^ # SKIP(?: .*)?$/.test(suffix)) skipped++;
      else if (/^ # TODO(?: .*)?$/.test(suffix)) todo++;
      else if (suffix) return;
      else if (failed) failures.push(hash(title));
      names.add(title);
      title = undefined;
    } else if (!line.startsWith('  ') && !/^# (?!Subtest|tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)/.test(line)) return;
    else if (/^  (?:# Subtest:|(?:not )?ok \d+ - |1\.\.|type: 'suite')/.test(line)) return;
  }
  const passed = total-failures.length-skipped-todo;
  if (title !== undefined || names.size!==total || exitCode!==Number(failures.length>0) ||
      tail.join('\n')!==['1..'+total,'# tests '+total,'# suites 0','# pass '+passed,
        '# fail '+failures.length,'# cancelled 0','# skipped '+skipped,'# todo '+todo].join('\n')) return;
  return {names:Array.from(names,hash).sort(),failures:failures.sort(),passed,skipped,todo};
}

// Protect a whole dedicated tree, not a caller-selected list of failing files.
// Bind paths and raw bytes (including BOM), keeping only the aggregate digest.
function sourceDigest(ws,suite) {
  if (typeof suite!=='string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/.test(suite) ||
      suite.toLowerCase()==='quest-evidence') throw Error();
  const records=[];
  let bytes=0,entries=0;
  function visit(dir,rel,depth) {
    if (depth>8) throw Error();
    directory(dir);
    for (const name of fs.readdirSync(dir).sort()) {
      if (++entries>512 || /[\\/:]|[. ]$/.test(name)) throw Error();
      const file = path.join(dir,name), key=rel+'/'+name;
      const st = fs.lstatSync(file);
      if (st.isDirectory() && !st.isSymbolicLink()) visit(file,key,depth+1);
      else {
        bytes+=st.size;
        if (bytes>8388608) throw Error();
        records.push([key,hash(readBytes(file,st,2097152))]);
      }
    }
    directory(dir);
  }
  visit(path.join(ws.path,suite),suite,0);
  if (!records.length) throw Error();
  return hash(JSON.stringify(records));
}

function scope(options,task) {
  const {ws,state}=roots(options.workspace,options.stateDir);
  if (!state || !taskId(task)) throw Error();
  const workspace=hash(ws.id+state.id);
  const key=hash(JSON.stringify([workspace,task]));
  const base=path.join(state.path,'qvs1-'+key);
  return {ws,state,workspace,key,base};
}

function readRecord(file) {
  const st=fs.lstatSync(file,{throwIfNoEntry:false});
  if (!st) return;
  const {value,digest}=JSON.parse(readText(file,st,262144));
  if (!value || hash(JSON.stringify(value))!==digest) throw Error();
  return value;
}

function save(file,value,replace=false) {
  const target=replace ? file+'.'+randomBytes(16).toString('hex')+'.tmp' : file;
  const fd=fs.openSync(target,'wx',0o600);
  try {
    fs.writeFileSync(fd,JSON.stringify({value,digest:hash(JSON.stringify(value))}));
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  if (replace) fs.renameSync(target,file);
}

function active(s) {
  const data=readRecord(s.base);
  if (data && (data.key!==s.key || data.version!==1 || !Array.isArray(data.report?.names) ||
      !data.report.names.length || !hex(data.source))) throw Error();
  return data;
}

const idOf = data => data && hash(JSON.stringify(data));

// Explicit host review is required to replace an existing registration.
// Serialize competing reviewers and refuse to adopt a missing or corrupt record.
export function registerSuite(options,request) {
  if (!valid(request,['schemaVersion','task','suite','tap','exitCode','replaces']))
    return error('INVALID_REGISTRATION');
  try {
    const s=scope(options,request.task);
    const report=parseTap(request.tap,request.exitCode);
    if (!report || report.skipped || report.todo) return error('INCOMPLETE_SUITE');
    const lock=s.base+'.lock';
    fs.closeSync(fs.openSync(lock,'wx',0o600));
    try {
      const prior=active(s);
      const previous=currentStore(s.state,s.workspace).get(request.task);
      if (!prior && previous && JSON.parse(previous).request.baseline) return error('BASELINE_MISSING');
      if (prior ? idOf(prior)!==request.replaces : 'replaces' in request)
        return error('REVIEW_REQUIRED');
      const source=sourceDigest(s.ws,request.suite);
      const data={version:1,key:s.key,suite:request.suite,source,report,nonce:randomBytes(16).toString('hex')};
      save(s.base,data,!!prior);
      return {schemaVersion:1,status:'registered',ready:false,baseline:idOf(data),
        total:report.names.length,failed:report.failures.length};
    } finally { fs.unlinkSync(lock); }
  } catch { return error('REGISTRATION_UNAVAILABLE'); }
}

// Never turn an enrolled task into an ordinary unprotected check.
export function checkBinding(options,request) {
  if (!options.stateDir) return request.baseline===undefined;
  const s=scope(options,request.task);
  const base=active(s);
  return base ? idOf(base)===request.baseline : request.baseline===undefined;
}

// Host supplies exactly one complete process result for the active run.
// Rechecking is read-only. A new capture requires a new begin.
export function recordSuite(options,request) {
  if (!valid(request,['schemaVersion','task','baseline','run','tap','exitCode']) ||
      !hex(request.baseline) || typeof request.run!=='string' || !/^[a-f0-9]{32}$/.test(request.run))
    return error('INVALID_CAPTURE');
  try {
    const s=scope(options,request.task);
    const baseline=active(s);
    const text=currentStore(s.state,s.workspace).get(request.task);
    if (!text || hash(text).slice(0,32)!==request.run || idOf(baseline)!==request.baseline ||
        JSON.parse(text).request.baseline!==request.baseline) return error('RUN_UNAVAILABLE');
    const report=parseTap(request.tap,request.exitCode);
    if (!report) return error('INCOMPLETE_SUITE');
    const source=sourceDigest(s.ws,baseline.suite);
    save(s.base+'-'+request.run,{version:1,run:request.run,baseline:request.baseline,source,report});
    return {schemaVersion:1,status:'recorded',ready:false,total:report.names.length,
      passed:report.passed,failed:report.failures.length,skipped:report.skipped+report.todo};
  } catch { return error('CAPTURE_UNAVAILABLE'); }
}

export function verifySuite(options,request,run) {
  try {
    const s=scope(options,request.task);
    const baseline=active(s);
    if (!baseline || idOf(baseline)!==request.baseline) return ['skipped','Missing or superseded baseline'];
    if (typeof run!=='string' || !/^[a-f0-9]{32}$/.test(run)) return ['skipped','Invalid run'];
    const text=currentStore(s.state,s.workspace).get(request.task);
    if (!text || hash(text).slice(0,32)!==run) return ['skipped','Superseded run'];
    const start=JSON.parse(text);
    if (start.request.baseline!==request.baseline || Date.now()<start.start || Date.now()-start.start>3600000)
      return ['skipped','Expired or unrelated run'];
    const result=readRecord(s.base+'-'+run);
    if (result?.version!==1 || result.run!==run || result.baseline!==request.baseline)
      return ['skipped','Missing or unrelated host capture'];
    const before=new Set(baseline.report.names), after=new Set(result.report.names);
    const removed=Array.from(before).filter(x=>!after.has(x)).length;
    const added=Array.from(after).filter(x=>!before.has(x)).length;
    if (removed || added) return ['failed','Suite changed: removed '+removed+', added '+added];
    if (result.report.failures.length) return ['failed','Tests failed: '+result.report.failures.length];
    if (result.report.skipped || result.report.todo) return ['skipped','Skipped or pending tests'];
    if (result.source!==baseline.source || sourceDigest(s.ws,baseline.suite)!==baseline.source)
      return ['skipped','Test source changed; host review required'];
    if (result.report.passed!==before.size) return ['skipped','Incomplete suite'];
    return ['passed',before.size+' tests passed with reviewed sources'];
  } catch { return ['skipped','Baseline, capture or source unavailable']; }
}
