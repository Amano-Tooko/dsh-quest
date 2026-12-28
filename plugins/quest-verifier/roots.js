// Only trusted host configuration selects roots. Tool arguments never supply
// a filesystem path, a timestamp or a serialized contract.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const samePath = (a,b) => path.relative(a,b) === '';

export function directory(dir) {
  const st = fs.lstatSync(dir,{bigint:true});
  if (!st.isDirectory() || st.isSymbolicLink() || !samePath(dir,fs.realpathSync.native(dir)))
    throw Error('unsafe directory');
  return st;
}

export function root(dir) {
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
