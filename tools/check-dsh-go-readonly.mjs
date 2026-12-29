// Offline failure injection against the *installed* package. No production home or sockets.
import assert from 'node:assert/strict';
// Test sessions are bound to the temporary sandbox only.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const out=path.resolve(import.meta.dirname,'../qa/go-q3');
const dir=path.join(out,JSON.parse(fs.readFileSync(path.join(out,'package-check.json'))).installed);
const lab=fs.mkdtempSync(path.join(out,'bindings-'));
process.env.HOME=process.env.USERPROFILE=lab;
const {apply}=await import(pathToFileURL(path.join(dir,'index.js')));
const id='session-alpha', scope={sessionId:id};
const A=path.join(lab,'private A'),B=path.join(lab,'private B');
const exec=(cwd,agent=id)=>({agent:{id:agent,session:{id,header:{id,cwd}}}});
const definitions={}, close=[], tools=[], seen=[];
const register=(key,d)=>{definitions[key]=d};
fs.mkdirSync(A);fs.mkdirSync(B);
const host={sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.header.cwd})},tools:{register:t=>tools.push(t)},inject:(_,cb)=>cb({
  dshGo:{panel:register,strip:register,dock:register},on:(_,f)=>close.push(f),
})};
let mode,hold,late;
const calls=[];
globalThis.fetch=async (raw,init)=>{
  const u=new URL(raw), ws=u.searchParams.get('ws');
  calls.push({url:u,init});
  if (mode==='offline') throw Error('PRIVATE_DIAGNOSTIC');
  if (mode==='denied') return Response.json({},{status:403});
  if (u.pathname==='/api/ping') return Response.json({capabilities:{peek:mode!=='old'}});
  if (u.pathname==='/api/workbench/hub') {
    if (mode==='oldHub') return Response.json({},{status:404});
    return Response.json({v:1,main:true,registered:3,active:1,pending:2});
  }
  if (u.pathname==='/api/workbench')
    return Response.json({version:'1',go:1,active:2,waiting:1,errors:0});
  if (mode==='delayed') {
    await new Promise(resolve=>{late=resolve;hold=init.signal});
  }
  const n={id:'solve',status:'failed',inPlan:true,after:[],verdict:'suspect',exitCode:0,
    via:'success-claim-failed',judgeDetail:'未找到 PRIVATE_DIAGNOSTIC'};
  return Response.json({plan:{workspace:mode==='wrong'?B:ws,nodes:ws===A?[n]:[]}});
};
apply(host);
assert.deepEqual(tools.map(t=>t.name).sort(),['quest_go_verify','quest_verdicts']);
const tool=tools.find(t=>t.name==='quest_verdicts');
function watch(name) {
  let last;
  close.push(definitions[name].data(scope,x=>{seen.push(x);last=x}));
  return ()=>last;
}
const panel=watch('workflow'), members=watch('members');
const query=async (cwd=A,agent=id)=>{
  const v=await tool.execute({ws:B},exec(cwd,agent));
  seen.push(v);
  return v;
};
try {
  assert.match((await query()).notice,/未接入 Quest.*独立验收/);
  assert.equal(calls.length,0);
  fs.mkdirSync(path.join(lab,'.dsh/quests'),{recursive:true});
  fs.writeFileSync(path.join(lab,'.dsh/quests/.token'),'TEST_FIXTURE');
  mode='denied';
  assert.match((await query()).notice,/无权/);
  assert.equal(calls.pop().url.pathname,'/api/ping');
  mode='old';
  assert.match((await query()).notice,/不支持/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url.pathname,'/api/ping');
  mode='ok';
  assert.match((await query()).flow.rows[0].subtitle,/未找到约定产物/);
  assert.equal(calls.at(-1).url.searchParams.get('ws'),A);
  mode='oldHub';
  await definitions.members.actions.refresh(scope);
  assert.match(members().notice,/未接入/);
  assert.equal(members().registered,'—');
  mode='ok';
  await definitions.members.actions.refresh(scope);
  assert.equal(members().registered,'3');
  mode='offline';
  await definitions.workflow.actions.refresh(scope);
  assert.equal(panel().rows.length,0);
  assert.match(panel().caption,/连接中断/);
  mode='denied';
  await definitions.members.actions.refresh(scope);
  assert.equal(members().registered,'—');
  assert.match(members().notice,/无权/);
  mode='wrong';
  const mismatch=await query();
  assert.equal(mismatch.summary,undefined);
  assert.match(mismatch.notice,/无法核对/);
  mode='delayed';
  const prior=query();
  for(let i=0;i<100 && !late;i++)await sleep(10);
  assert.ok(late);
  mode='ok';
  assert.equal((await query(B)).summary.errors,0);
  assert.ok(hold.aborted);
  late();
  assert.match((await prior).notice,/失效/);
  assert.deepEqual(panel().rows,[]);
  await query();
  assert.equal(panel().rows.length,1);
  assert.match((await query(A,'session-other')).notice,/未绑定/);
  assert.equal(panel().rows.length,0);
  await query();
  assert.equal(panel().rows.length,1);
  mode='offline';
  let strip;
  close.push(definitions.progress(scope,x=>strip=x.text));
  for(let i=0;i<100 && !strip?.includes('中断');i++) await sleep(10);
  assert.match(strip,/中断/);
  assert.equal(panel().rows.length,0);
  const other=[];
  apply({sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.header.cwd})},tools:{register:t=>other.push(t)}},{baseUrl:'https://example.invalid'});
  const before=calls.length;
  assert.match((await other.find(t=>t.name==='quest_verdicts').execute({},exec(A))).notice,/无权/);
  assert.equal(before,calls.length);
  for (const {url,init} of calls) {
    assert.equal(url.origin,'http://127.0.0.1:3110');
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    if (url.pathname==='/api/status') assert.equal(url.searchParams.get('peek'),'1');
    assert.equal(init.headers['x-quest-hub-session'],url.pathname.endsWith('/hub')?id:undefined);
  }
  assert.doesNotMatch(JSON.stringify(seen),/private [AB]|PRIVATE_DIAGNOSTIC|TEST_FIXTURE/);
  console.log('PASS injected old/no peek, offline, forbidden, Hub missing, late workspace result, mismatch, unbinding, redaction and GET-only loopback');
} finally {for (const dispose of close) dispose()}
