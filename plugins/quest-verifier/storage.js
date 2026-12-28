// Only trusted host configuration selects roots. Tool arguments never supply
// a filesystem path, a timestamp or a serialized contract.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

const samePath = (a,b) => path.relative(a,b) === '';

export function directory(dir) {
  const st = fs.lstatSync(dir,{bigint:true});
  if (!st.isDirectory() || st.isSymbolicLink() || !samePath(dir,fs.realpathSync.native(dir)))
    throw Error('unsafe directory');
  return st;
}

function root(dir) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || /^[\\/]{2}/.test(dir) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(dir)) ||
      samePath(dir,path.parse(dir).root)) throw Error('unsafe root');
  const canonical = fs.realpathSync.native(dir);
  const st = directory(dir);
  return { path:canonical, id:hash(JSON.stringify([canonical,String(st.dev),String(st.ino)])) };
}

function under(parent,child) {
  const rel = path.relative(parent,child);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep);
}

export function roots(workspace,stateDir) {
  const ws = root(workspace);
  if (stateDir === undefined) return { ws };
  const state = root(stateDir);
  if (under(ws.path,state.path) || under(state.path,ws.path)) throw Error('overlapping roots');
  return {ws,state};
}

export function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}

function sameFile(a,b) {
  return ['dev','ino','size','mtimeMs','ctimeMs','birthtimeMs','nlink'].every(key => a[key] === b[key]);
}

// Open the same regular file we inspected and read a bounded snapshot.
export function readText(target,st,limit) {
  if (!st.isFile() || st.nlink !== 1 || !samePath(target,fs.realpathSync.native(target)) ||
      !st.size || st.size > limit) throw Error('unsafe file');
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(target,O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    if (!sameFile(st,fs.fstatSync(fd))) throw Error('changed');
    const data = Buffer.alloc(st.size+1);
    if (fs.readSync(fd,data,0,data.length,0) !== st.size || !sameFile(st,fs.fstatSync(fd)) ||
        !sameFile(st,fs.lstatSync(target))) throw Error('changed');
    const text = new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,st.size));
    if (text.includes('\0')) throw Error('invalid text');
    return text;
  } finally {
    fs.closeSync(fd);
  }
}

// One host-owned current record per (workspace, task). A rename commits
// the complete record. The digest used as run ID binds its exact content,
// including the nonce. It is not a signature or an authorization credential.
export function currentStore(state,workspaceId) {
  const memory = new Map();
  function slot(task) {
    if (state && root(state.path).id !== state.id) throw Error('state directory changed');
    return state ? path.join(state.path,'qv1-'+hash(JSON.stringify([workspaceId,task]))+'.json') : task;
  }
  function get(task) {
    const key = slot(task);
    if (!state) return memory.get(key);
    const st = fs.lstatSync(key,{throwIfNoEntry:false});
    if (!st) return;
    const text = readText(key,st,8192);
    const record = JSON.parse(text);
    if (record?.workspace !== workspaceId || record?.request?.task !== task ||
        record?.request?.schemaVersion !== 1 || !/^[0-9a-f]{32}$/.test(record?.nonce))
      throw Error('invalid record');
    return text;
  }
  function put(task,text) {
    const key = slot(task);
    if (!state) {
      if (memory.size >= 256 && !memory.has(task)) memory.delete(memory.keys().next().value);
      memory.set(task,text);
      return;
    }
    // Refuse a pre-existing link, corrupt record or foreign file.
    get(task);
    const tmp = key+'.'+randomBytes(16).toString('hex')+'.tmp';
    const fd = fs.openSync(tmp,'wx',0o600);
    try {
      try {
        fs.writeFileSync(fd,text);
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      fs.renameSync(tmp,key);
    } catch (error) {
      try { fs.unlinkSync(tmp); } catch {}
      throw error;
    }
  }
  return { get,put };
}
