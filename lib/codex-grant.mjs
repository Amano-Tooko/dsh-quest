// A disposable edit set. Never pass the original workspace as a CLI write root.
// Only the service, in a short synchronous compare-and-apply step, delivers files.
import fs from 'node:fs';
import { isUtf8 } from 'node:buffer';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';

const fold = p => process.platform === 'win32' ? p.toLowerCase() : p;
const fail = code => { throw Object.assign(new Error(code), { grantError: code }); };
const stat = p => fs.lstatSync(p, { bigint: true, throwIfNoEntry: false });
const same = (a,b) => a && b && a.dev === b.dev && a.ino === b.ino;
const under = (p, dir) => p === dir || p.startsWith(dir + '/');
const reserved = /^(?:\.git.*|\.hg|\.svn|\.codex|\.dsh|\.quest|\.ssh|\.aws|\.env.*|\.token|\.npmrc|\.pypirc|\.netrc|AGENTS\.md|quest-config\.json|codex-governance\.json|auth\.json|credentials(?:\..*)?|id_(?:rsa|ed25519)|.*\.(?:pem|key|pfx)|(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\..*)?)$/i;

function validate(rel) {
  const parts = rel.split('/');
  if (!rel || rel.length > 240 || parts.length > 16 || parts.some(p =>
    !p || p !== p.trim() || /[. ]$|[\x00-\x1f<>:"\\|?*~]/.test(p) || reserved.test(p))) fail('grant-invalid-path');
  return rel;
}

function scopes(paths) {
  if (!Array.isArray(paths) || !paths.length || paths.length > 16) fail('grant-paths-required');
  const result = [];
  for (const raw of paths) {
    if (typeof raw !== 'string') fail('grant-invalid-path');
    const name = raw.replaceAll('\\','/');
    const dir = name.endsWith('/');
    const rel = validate(dir ? name.slice(0,-1) : name);
    if (result.some(x => under(fold(rel),fold(x.rel)) || under(fold(x.rel),fold(rel)))) fail('grant-overlap');
    result.push({name, rel, dir});
  }
  return result;
}

function checkPath(p, s, isDir) {
  if (!s || s.isSymbolicLink() || (isDir ? !s.isDirectory() : !s.isFile() || s.nlink !== 1n) ||
      fold(fs.realpathSync.native(p)) !== fold(p)) fail('grant-unsafe-path');
}

function snapshot(root, selected) {
  const files = new Map(), dirs = new Map(), names = new Set();
  let bytes = 0;
  function visit(rel, dir, recurse) {
    if (dirs.has(rel)) {
      if (!dir) fail('grant-type-mismatch');
      return;
    }
    validate(rel);
    const p = path.join(root,rel), s = stat(p);
    if (names.has(fold(rel))) fail('grant-overlap');
    names.add(fold(rel));
    if (names.size > 192) fail('grant-too-large');
    if (!s && selected && !dir) return; // May create one file in an existing parent.
    checkPath(p,s,dir);
    if (dir) {
      dirs.set(rel,s);
      if (recurse) walk(rel);
      return;
    }
    bytes += Number(s.size);
    if (s.size > 1048576n || bytes > 4194304) fail('grant-too-large');
    const data = fs.readFileSync(p);
    if (data.length !== Number(s.size) || data.includes(0) || !isUtf8(data)) fail('grant-text-only');
    files.set(rel,{s,data});
  }
  function walk(base) {
    const d = fs.opendirSync(path.join(root,base));
    try {
      let e;
      while ((e = d.readSync())) visit(base ? base+'/'+e.name : e.name, e.isDirectory(), true);
    } finally { d.closeSync(); }
  }
  if (!selected) walk('');
  else for (const {rel,dir} of selected) {
    const parts = rel.split('/');
    for (let i=1; i<parts.length; i++) visit(parts.slice(0,i).join('/'),true,false);
    visit(rel,dir,dir);
  }
  return {files,dirs};
}

function fingerprint({dirs,files}) {
  const hash = createHash('sha256').update(JSON.stringify([...dirs.keys()].sort()));
  for (const rel of [...files.keys()].sort()) {
    const {data} = files.get(rel);
    hash.update(JSON.stringify([rel,data.length])).update(data);
  }
  return hash.digest('hex');
}

function checkUnchanged(original,current) {
  for (const [rel,dir] of original.dirs) if (!same(dir,current.dirs.get(rel))) fail('grant-conflict');
  if (current.files.size !== original.files.size || current.dirs.size !== original.dirs.size) fail('grant-conflict');
  for (const [rel,{data,s}] of original.files) {
    const now = current.files.get(rel);
    if (!now || !same(s,now.s) || s.mode !== now.s.mode || s.ctimeNs !== now.s.ctimeNs ||
        !data.equals(now.data)) fail('grant-conflict');
  }
}

// A structured patch is data, never a shell command. Require a single exact
// anchor per existing file, or an empty anchor for a new/empty file.
function patch(next, edits) {
  if (!Array.isArray(edits) || edits.length > 32) fail('grant-invalid-edit');
  for (const e of edits) {
    if (!e || Object.keys(e).length !== 3 || typeof e.path !== 'string' ||
        typeof e.before !== 'string' || typeof e.after !== 'string' ||
        !e.after.length || e.after.includes('\0')) fail('grant-invalid-edit');
    const rel = validate(e.path.replaceAll('\\','/'));
    const dir = path.posix.dirname(rel);
    if (dir !== '.' && !next.dirs.has(dir)) fail('grant-invalid-parent');
    const prior = next.files.get(rel)?.data ?? Buffer.alloc(0);
    const text = prior.toString('utf8');
    if (!prior.equals(Buffer.from(text))) fail('grant-text-only');
    const i = text.indexOf(e.before);
    if (i < 0 || (!e.before && text.length) || text.lastIndexOf(e.before) !== i) fail('grant-anchor-mismatch');
    const data = Buffer.from(text.slice(0,i) + e.after + text.slice(i+e.before.length));
    if (data.length > 1048576) fail('grant-too-large');
    next.files.set(rel,{data});
  }
  if (next.files.size + next.dirs.size > 192 ||
      [...next.files.values()].reduce((sum,x)=>sum+x.data.length,0) > 4194304) fail('grant-too-large');
}

// New files are linked exclusively. Replacements use same-directory rename.
// Keep undo data in memory and never recursively remove anything in the workspace.
function apply(root, identity, original, proposed, changed) {
  const undo = [];
  const parents = new Map([[root,identity]]);
  for (const [rel,dir] of original.dirs) parents.set(path.join(root,rel),dir);
  function checkParent(p) {
    const dir = path.dirname(p), s = stat(dir);
    if (!same(s,parents.get(dir))) fail('grant-conflict');
    checkPath(dir,s,true);
  }
  function put(p, data, old) {
    checkParent(p);
    const tmp = path.join(path.dirname(p),'.quest-'+randomUUID());
    const fd = fs.openSync(tmp,'wx',0o600);
    try {
      try {
        fs.writeFileSync(fd,data);
        if (old) fs.fchmodSync(fd,Number(old.s.mode & 0o777n));
      } finally { fs.closeSync(fd); }
      checkParent(p);
      if (old) {
        const s = stat(p);
        if (!same(s,old.s) || s.nlink !== 1n || !old.data.equals(fs.readFileSync(p))) fail('grant-conflict');
        fs.renameSync(tmp,p);
      } else fs.linkSync(tmp,p);
    } finally { try { fs.unlinkSync(tmp); } catch {} }
  }
  try {
    for (const rel of proposed.dirs.keys()) if (!original.dirs.has(rel)) {
      const p = path.join(root,rel);
      checkParent(p);
      fs.mkdirSync(p);
      parents.set(p,stat(p));
      undo.push(() => {
        checkParent(p);
        if (!same(stat(p),parents.get(p))) fail('grant-rollback-incomplete');
        fs.rmdirSync(p);
      });
    }
    for (const rel of changed) {
      const p = path.join(root,rel), old = original.files.get(rel), {data} = proposed.files.get(rel);
      put(p,data,old);
      const s = stat(p);
      undo.push(() => {
        checkParent(p);
        if (!same(stat(p),s) || !data.equals(fs.readFileSync(p))) fail('grant-rollback-incomplete');
        if (old) put(p,old.data,{s,data});
        else fs.unlinkSync(p);
      });
    }
  } catch (err) {
    let incomplete = false;
    for (const rollback of undo.reverse()) try { rollback(); } catch { incomplete = true; }
    if (incomplete) fail('grant-rollback-incomplete');
    throw err;
  }
}

export function prepareGrant(ws, paths, authorize) {
  const selected = scopes(paths);
  const root = path.resolve(ws), identity = stat(root);
  const check = () => {
    const current = stat(root);
    checkPath(root,current,true);
    if (root === path.parse(root).root || !same(identity,current)) fail('grant-root-changed');
    try { authorize(selected.map(x => path.join(root,x.rel))); }
    catch { fail('grant-revoked'); }
  };
  check();
  const original = snapshot(root,selected);
  const temp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'quest-grant-'));
  const cwd = path.join(temp,'edit'), tmp = path.join(temp,'tmp');
  let closed = false;
  const dispose = () => {
    closed = true;
    fs.rm(temp,{recursive:true,force:true,maxRetries:3},err => {
      if (err) console.warn('Codex temporary edit cleanup failed:',err.code);
    });
  };
  try {
    fs.mkdirSync(cwd);
    fs.mkdirSync(tmp);
    const editRoot = stat(cwd);
    for (const rel of original.dirs.keys()) fs.mkdirSync(path.join(cwd,rel));
    for (const [rel,{data}] of original.files) fs.writeFileSync(path.join(cwd,rel),data,{flag:'wx',mode:0o600});
    return {
      cwd, tmp, paths: selected.map(x => x.name), dispose,
      stamp() {
        if (closed || !same(editRoot,stat(cwd))) fail('grant-unsafe-path');
        return fingerprint(snapshot(cwd));
      },
      commit(edits = [], expectedStamp) {
        if (closed) fail('grant-expired');
        closed = true;
        if (!same(editRoot,stat(cwd))) fail('grant-unsafe-path');
        const next = snapshot(cwd);
        if (expectedStamp && fingerprint(next) !== expectedStamp) fail('worker-check-stale');
        if (edits.length) {
          if (next.dirs.size !== original.dirs.size || next.files.size !== original.files.size ||
              [...next.files].some(([p,f]) => !original.files.get(p)?.data.equals(f.data))) fail('grant-mixed-edits');
          patch(next,edits);
        }
        const allowed = rel => selected.some(x => x.dir ? under(rel,x.rel) : rel === x.rel);
        for (const rel of original.dirs.keys()) if (!next.dirs.has(rel)) fail('grant-deletion');
        for (const rel of original.files.keys()) if (!next.files.has(rel)) fail('grant-deletion');
        for (const rel of next.dirs.keys()) if (!original.dirs.has(rel) && !allowed(rel)) fail('grant-out-of-scope');
        const changed = [];
        for (const [rel,{data}] of next.files) {
          if (!allowed(rel)) fail('grant-out-of-scope');
          if (original.files.get(rel)?.data.length && !data.length) fail('grant-truncation');
          if (!original.files.get(rel)?.data.equals(data)) changed.push(rel);
        }
        if (!changed.length) fail('grant-no-changes');
        check();
        checkUnchanged(original,snapshot(root,selected));
        check();
        apply(root,identity,original,next,changed);
        return changed;
      },
    };
  } catch (err) { dispose(); throw err; }
}
