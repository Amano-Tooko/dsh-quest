// A CLI turn can end normally even though a required command failed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { runCodexWorker } from '../lib/codex-worker.mjs';

const fixture = String.raw`
const fs = require('node:fs');
const mode = process.argv[1];
const cwd = process.argv[process.argv.indexOf('-C')+1];
process.chdir(cwd);
fs.readFileSync(0,'utf8');
const emit = event=>console.log(JSON.stringify(event));
const item = data=>emit({type:'item.completed',item:data});
const run = (command,exit_code,status=exit_code===0?'completed':'failed')=>
  item({type:'command_execution',command,status,exit_code});
const test='node test.cjs';
const patch = mode.startsWith('patch');
const review = mode.startsWith('review');
emit({type:'thread.started',thread_id:require('node:crypto').randomUUID()});
if (!patch && !review) fs.writeFileSync('a.txt','new');
switch (mode) {
  case 'patch-repro': run(undefined,1); break;
  case 'patch-fail': case 'review-fail': case 'fail': run(test,1); break;
  case 'patch-stale': case 'pass': run(test,0); break;
  case 'fixed': run(test,1); run('node fix.cjs',0); run(test,0); break;
  case 'unrelated': run(test,1); run('node other.cjs',0); break;
  case 'late-fail': run(test,0); run(test,1); break;
  case 'wrong': run('echo node test.cjs',0); break;
  case 'null': run(test,null,'failed'); break;
  case 'no-status': run(test,0,'failed'); break;
  case 'probe': run('rg missing',1); run(test,0); break;
  case 'probe-mismatch': run('rg missing',0); run(test,0); break;
  case 'shell': run('"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -Command "node test.cjs"',0); break;
  case 'win': run('"C:\\\\Program Files\\\\pwsh.exe" -Command "node .\\\\test.cjs"',0); break;
  case 'modified': run(test,0); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,250);
    fs.writeFileSync('a.txt','after tests'); break;
  case 'incomplete': run(test,0); emit({type:'item.started',item:{type:'command_execution',id:'pending',command:test}}); break;
}
const result={outcome:'completed',summary:'test reported complete',remaining:[],
  evidence:mode==='empty'?[]:[mode==='patch-repro'?'test exit 1':'reported success']};
if(!review) result.edits=patch?[{path:'a.txt',before:'old',after:'new'}]:[];
item({type:'agent_message',text:JSON.stringify(result)});
emit({type:'turn.completed'});
`;
const root=fs.mkdtempSync(path.join(os.tmpdir(),'quest-checks-'));
const ws=path.join(root,'workspace'), file=path.join(ws,'a.txt');
fs.mkdirSync(ws);
fs.mkdirSync(path.join(root,'logs'));
const required={checks:[{command:'node test.cjs'}]};
const probe={checks:[...required.checks,{command:'rg missing',expectedExit:1}]};
let count=0;
async function check(mode,verification,expect) {
  fs.writeFileSync(file,'old');
  const events=[],activeJobs=new Map(),review=mode.startsWith('review');
  const body={requestId:randomUUID(),dispatchedBy:'codex:'+randomUUID(),title:'Fixture check',
    handoff:verification==='parent'?'Submit patch only for parent tests':'必测项通过才能交付',
    ...(review?{role:'reviewer'}:{sandbox:'scoped-write',writePaths:['a.txt']}),verification};
  const run=runCodexWorker({ws,wsKey:'ws',dir:root,body,
    config:{allowScopedWrite:true,command:[process.execPath,'-e',fixture,mode,'--']},
    authorize:paths=>assert.deepEqual(paths,[file]),append:(_,e)=>events.push(e),
    activeJobs,kill:job=>job.child.kill(),reply:(code,reply)=>({code,reply})});
  if (run.code===200) await once([...activeJobs.values()][0].child,'close');
  const judged=events.find(e=>e.t==='node.judged');
  const got=run.code!==200?run.reply.error:judged?.verdict==='failed'?judged.detail:judged?.verdict;
  const changed=fs.readFileSync(file,'utf8');
  assert.equal(got,expect,mode+' verdict='+got+', file='+changed);
  const success=['ok','delivered'].includes(expect);
  assert.equal(changed,success&&!review?'new':'old',mode);
  assert.equal(events.filter(e=>e.t==='codex.applied').length,success&&!review?1:0,mode);
  assert.equal(events.some(e=>e.t==='node.completed'),success,mode);
  if (run.code===200) {
    assert.equal(events.at(-1).t,success?'node.completed':'node.failed');
    assert.equal(judged.verification.state,success?(expect==='delivered'?'pending-parent':'passed'):'failed');
    assert.ok(!JSON.stringify(events).includes('node test.cjs'));
  }
  count++;
}
try {
  await check('patch-repro',undefined,'grant-verification-required');
  await check('patch-repro',required,'worker-check-missing');
  await check('patch-repro','parent','worker-command-failed');
  await check('patch-fail',required,'worker-check-failed');
  await check('fail',required,'worker-check-failed');
  await check('review-fail',undefined,'worker-command-failed');
  await check('review-fail',required,'worker-check-failed');
  await check('missing',required,'worker-check-missing');
  await check('wrong',required,'worker-check-missing');
  await check('unrelated',required,'worker-check-failed');
  await check('late-fail',required,'worker-check-failed');
  await check('null',required,'worker-check-failed');
  await check('no-status',required,'worker-check-failed');
  await check('probe-mismatch',probe,'worker-check-failed');
  await check('probe',probe,'ok');
  await check('probe',required,'worker-command-failed');
  await check('pass',required,'ok');
  await check('fixed',required,'ok');
  await check('shell',required,'ok');
  await check('win',{checks:[{command:'node .\\test.cjs'}]},'ok');
  await check('patch-stale',required,'worker-check-before-patch');
  await check('modified',required,'worker-check-stale');
  await check('incomplete',required,'worker-check-incomplete');
  await check('empty',required,'worker-no-evidence');
  await check('patch-parent','parent','delivered');
  await check('pass',{checks:[]},'invalid-worker-verification');
  await check('pass',{checks:[...required.checks,...required.checks]},'invalid-worker-verification');
  await check('pass',{checks:[{command:'node test.cjs',expectedExit:-1}]},'invalid-worker-verification');
  console.log('PASS',count,'worker acceptance cases, failed reports never applied');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
