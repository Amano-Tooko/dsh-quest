import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {governance} from '../lib/codex-governance.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-first-'));
const folder = name => fs.mkdirSync(path.join(tmp, name), {recursive:true}) && path.join(tmp,name);
process.env.CODEX_HOME = folder('codex');
const home = folder('store'), g = governance(home);
const date = new Date(2025, 0, 15, 12);
const hex = date.getTime().toString(16).padStart(12,'0');
const sessions = folder('codex/sessions/2025/01/15');
let seq = 0;
function user(cwd, extra={}) {
  const id = hex.slice(0,8)+'-'+hex.slice(8)+'-7000-8000-'+String(++seq).padStart(12,'0');
  const payload = {id,cwd,source:'vscode',thread_source:'user',...extra};
  fs.writeFileSync(path.join(sessions,'rollout-test-'+id+'.jsonl'),JSON.stringify({type:'session_meta',payload})+'\n');
  return id;
}
try {
  const ws = folder('项目 one'), actor = user(ws);
  assert.equal(g.profile(ws,actor).role,null);
  assert.equal(g.check({ws,actor,op:'status'}),null);
  assert.deepEqual(fs.readdirSync(home),[]);
  const p = g.profile(ws,actor,'main');
  assert.equal(p.autoRegistered,true);
  assert.equal(p.role,'main');
  assert.equal(p.gateId,undefined);
  assert.equal(g.profile(ws,actor,'main').autoRegistered,false);
  const next = user(ws);
  assert.ok(g.profile(ws,next,'main').gateId);
  assert.equal(g.profile(ws,next).main,actor);
  const sub = folder('项目 one/sub');
  assert.ok(g.profile(sub,user(sub),'main').gateId);
  g.owner(ws,'revoke',actor);
  assert.ok(g.profile(ws,actor,'main').gateId);
  for (const extra of [{source:{subagent:{}}},{thread_source:'agent'},{cwd:ws},{parent_thread_id:actor}]) {
    const dir = folder('bad'+seq);
    assert.ok(g.profile(dir,user(dir,extra),'main').gateId);
    assert.ok(g.profile(dir,user(dir),'main').gateId);
  }
  const work = folder('quick'), who = user(work);
  const run = command => g.check({ws:work,actor:who,op:'run',body:{command,cwd:work,requestId:'req',dispatchedBy:'codex:'+who}});
  assert.throws(()=>run('rm file.txt').consume(),/codex-approval-pending/);
  assert.equal(g.profile(work,who).role,'main');
  assert.equal(run('echo hello').role,'main');
  for (const op of ['plan','spawn/codex']) {
    const dir = folder(op), id = user(dir);
    const access = g.check({op, ws:dir, actor:id, body:{dispatchedBy:'codex:'+id,markdown:'# test'},
      state:()=>({nodes:{}}),parsePlan:()=>({meta:{},errors:[],nodes:[{id:'demo',cwd:dir}]})});
    assert.equal(access.role,'main');
    assert.equal(g.profile(dir,id).main,id);
  }
  const off = folder('off');
  g.owner(off,'disable');
  assert.ok(g.profile(off,user(off),'main').gateId);
  console.log('PASS first main, takeover, child, cwd, disable, revoke, deletion');
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
