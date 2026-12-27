// npm ci --prefix dsh-plugin first. No DSH account, device or production home.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {statusInbox} from '../lib/status-inbox.mjs';
import {apply} from '../dsh-plugin/index.js';
import {destination,installGo,summarize} from '../dsh-plugin/go.js';
import {startSandbox} from '../tests/lib.mjs';

function host() {
  return {
    list:{}, tools:{register(t){this[t.name]=t}},
    inject(names,fn){assert.deepEqual(names,['dshGo']); fn({dshGo:{
      panel:(_,p)=>this.panel=p, strip:(_,s)=>this.strip=s,
    }})},
  };
}
const id='session-'+randomUUID(), scope={sessionId:id};
const exec=cwd=>({agent:{id,session:{header:{id,cwd}}}});
async function identity() {
  const h=host(), requests=[], data=[], other=[];
  const bind=installGo(h,(url,signal)=>new Promise(resolve=>requests.push({url,signal,resolve})));
  const off=h.panel.data(scope,v=>data.push(v));
  const close=h.panel.data({sessionId:'C'},v=>other.push(v));
  const a=exec(path.resolve('one'));
  bind({agent:{id:'C',session:{header:{id:'C',cwd:path.resolve('c')}}}});
  bind(a);
  const answer=i=>requests[i].resolve({go:1,version:'v',active:4,waiting:0,errors:0});
  answer(0);answer(1);await sleep(1);
  assert.equal(data.at(-1).active,'4');
  const mismatch=exec(path.resolve('two'));
  mismatch.agent.id='B';
  assert.equal(bind(mismatch),undefined);
  assert.deepEqual([data.at(-1).active,requests[1].signal.aborted],['—',true]);
  bind(a);
  bind({agent:{id}});
  answer(2);await sleep(1);
  assert.ok(requests[2].signal.aborted);
  assert.equal(data.at(-1).active,'—');
  bind(a);
  bind({agent:{session:a.agent.session}});
  assert.ok(requests[3].signal.aborted);
  bind(a);
  bind({agent:{id,session:{header:{id}}}});
  assert.ok(requests[4].signal.aborted);
  bind(exec(path.resolve('two')));
  answer(5);await sleep(1);
  assert.equal(data.at(-1).active,'4');
  assert.equal(other.at(-1).active,'4');
  assert.ok(!requests[0].signal.aborted);
  off();close();
  console.log('PASS identity mismatch, missing ids/cwd, late response, recovery, other session retained');
}
if(process.argv.includes('--identity')) { await identity(); process.exit(0); }
const port=32189;
const s=await startSandbox({name:'go-'+randomUUID(),port,wsDirs:['中文 demo','b'],seed({home,ws}){
  const inbox=statusInbox(home);
  for (const dir of Object.values(ws)) inbox.push({node:'solve',verdict:'suspect',wsKey:dir.replaceAll(':','').replaceAll('/','-')});
},extraConfig:{updateCheck:false,sweepSeconds:3600}});
try {
  process.env.USERPROFILE=process.env.HOME=s.home;
  const ws=s.ws['中文 demo'], key=ws.replaceAll(':','').replaceAll('/','-');
  const dir=path.join(s.home,key);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'plan.md'),'workspace: '+ws+'\n---node: solve---\ncommand: echo private\nmanual: true\n---node: next---\ncommand: echo private\nmanual: true\n');
  const ledger=path.join(dir,'ledger.jsonl');
  const add=(t,extra={})=>fs.appendFileSync(ledger,JSON.stringify({node:'solve',jobId:'j1',t,at:new Date().toISOString(),...extra})+'\n');
  add('node.dispatched',{logTs:'sample'});
  add('node.exited',{code:0,runSec:2});
  add('node.judged',{verdict:'suspect',detail:'private '+ws});
  add('node.failed',{verdict:'suspect'});
  const h=host();
  const config={token:s.token,baseUrl:'http://127.0.0.1:'+port,goWorkbenchUrl:'https://example.org/workbench/'};
  apply(h,config);
  apply({tools:{register(){}}},config);
  const {quest_status:status,quest_verdicts:peek}=h.tools;
  assert.deepEqual(await peek.execute({},{}),{});
  const query='/api/status?ui=1&peek=1&ws='+encodeURIComponent(ws);
  const before=(await s.api('GET',query)).json.unread;
  assert.equal(before.length,1);
  const result=await peek.execute({},exec(ws));
  assert.deepEqual(result.summary,{active:0,waiting:1,errors:1,result:'最近验收 · 未通过 · 验收条件未满足'});
  const data=[], strips=[];
  const off=h.strip(scope,d=>strips.push(d)), close=h.panel.data(scope,d=>data.push(d));
  for(let i=0;i<100 && data.at(-1)?.errors!=='1';i++) await sleep(20);
  assert.equal(data.at(-1).result,result.summary.result);
  assert.ok(strips.every(v=>v.text.length<=24));
  assert.deepEqual(h.panel.actions.open(),{link:config.goWorkbenchUrl});
  assert.deepEqual((await s.api('GET',query)).json.unread,before);
  const raw=await status.execute({},exec(ws));
  assert.deepEqual(raw.unread,before);
  assert.equal((await s.api('GET',query)).json.unread.length,0);
  assert.equal((await s.api('GET','/api/status?ui=1&peek=1&ws='+encodeURIComponent(s.ws.b))).json.unread.length,1);
  const card=status.output.presentationMeta({},raw);
  assert.ok(card['dsh-go/view']);
  assert.deepEqual(card,peek.output.presentationMeta({},result));
  assert.ok(status.output.render({ws},raw)[0].text.includes('solve'));
  assert.deepEqual(status.output.presentationMeta({},await status.execute({ws},exec(s.ws.b))),{});
  assert.equal(data.at(-1).errors,'—');
  off();close();
  add('node.rejudged',{from:'suspect',to:'ok'});
  add('node.judged',{verdict:'ok'});
  add('node.completed');
  assert.equal((await peek.execute({},exec(ws))).summary.result,'最近验收 · 完成 · 未核实判据');
  const compact=(await s.api('GET','/api/workbench?tray=1&go=1&ws='+encodeURIComponent(ws))).json;
  assert.equal(compact.lastJudgment,'unverified');
  assert.deepEqual(Object.keys(compact).sort(),['active','errors','go','lastJudgment','version','waiting']);
  const end=Date.now()+5000;
  async function expectBoth(expected, label, errors) {
    const summary=(await peek.execute({},exec(ws))).summary;
    const snap=(await s.api('GET','/api/workbench?tray=1&go=1&ws='+encodeURIComponent(ws))).json;
    assert.equal(summary.result,'最近验收 · '+label);
    const statusCard=status.output.presentationMeta({},await status.execute({},exec(ws)));
    assert.equal(statusCard['dsh-go/view'].children.at(-1).text,summary.result);
    assert.equal(summary.errors,errors);
    assert.equal(snap.errors,errors);
    assert.equal(snap.lastJudgment,expected);
  }
  const next=(t,extra)=>add('node.'+t,{node:'next',jobId:undefined,at:end,...extra});
  next('preflight-failed');
  await expectBoth('preflight-failed','失败 · 前置检查',1);
  next('dispatched',{jobId:'j2'});
  await expectBoth('unverified','完成 · 未核实判据',0);
  next('exited',{jobId:'j2',code:0});
  next('judged',{jobId:'j2',verdict:'ok',via:'success-declared（1 项）'});
  next('completed',{jobId:'j2'});
  await expectBoth('verified','通过',0);
  next('dispatched',{jobId:'j3',at:end+1});
  next('judged',{jobId:'j3',at:end+2,verdict:'suspect'});
  next('failed',{jobId:'j3',at:end+3});
  next('judged',{jobId:'j2',at:end+4,verdict:'ok'});
  next('completed',{jobId:'j2',at:end+5});
  await expectBoth('suspect','未通过 · 验收条件未满足',1);
  next('preflight-failed',{at:undefined});
  await expectBoth(undefined,'暂无可确认结论',1);
  add('node.rejudged',{at:end+8,to:'ok'});
  add('node.judged',{at:end+8,verdict:'ok'});
  add('node.completed',{at:end+8});
  next('preflight-failed',{at:end+8});
  await expectBoth(undefined,'暂无可确认结论',1);
  next('preflight-failed',{at:end+9});
  for(let i=0;i<201;i++) add('worker.reported',{at:end+10});
  await expectBoth('preflight-failed','失败 · 前置检查',1);
  console.log('PASS parity: preflight, retry, rejudge, late job, missing/tied timestamps, event eviction');
  const other=ws.replace('中文 demo','中文 demo-other');
  const collision=path.join(s.home,other.replaceAll(':','').replaceAll('/','-'));
  fs.mkdirSync(collision);
  fs.writeFileSync(path.join(collision,'plan.md'),'workspace: '+ws+'\n');
  assert.equal((await s.api('GET','/api/workbench?go=1&tray=1&ws='+encodeURIComponent(other))).status,404);
  const out=path.resolve('qa/go-preview');
  fs.mkdirSync(out,{recursive:true});
  for(const [name,obj] of Object.entries({card,sheet:h.panel.view(scope,{}),data:data.find(x=>x.errors==='1'),strip:strips.find(x=>x.text.includes('败'))})){
    const json=JSON.stringify(obj,null,2);
    for(const forbidden of [s.token,ws,'private','solve',s.home]) assert.ok(!json.includes(forbidden));
    fs.writeFileSync(path.join(out,name+'.json'),json+'\n');
  }
  console.log('PASS isolated HTTP, status + verdicts, native previews, text, workspace mismatch, redaction');
} finally {s.stop()}

for(const raw of ['http://example.com','https://localhost','https://user:pass@example.com','https://example.org/?token=x','https://example.org/#x','https://example.org/private','https://127.0.0.1:3110']) assert.equal(destination(raw),undefined);
await identity();
const h=host(), requests=[], events=[];
const bind=installGo(h,(url,signal)=>new Promise(resolve=>requests.push({url,signal,resolve})),'http://example.org');
const off=h.strip(scope,v=>events.push(v.text));
assert.equal(requests.length,0);
const close=h.panel.data(scope,()=>{});
bind(exec(path.resolve('a')));
bind(exec(path.resolve('b')));
assert.equal(requests.length,2);
assert.ok(requests[0].signal.aborted);
requests[1].resolve({error:'offline'});
requests[0].resolve({go:1,version:'1',active:999});
await sleep(10);
assert.match(events.at(-1),/不可用/);
assert.ok(!events.join().includes('999'));
assert.deepEqual(h.panel.actions,{});
off();close();
assert.ok(requests[1].signal.aborted);
console.log('PASS no bridge, unbound, shared subscription, late response, offline, cancellation, HTTPS policy');

const legacyWs=path.resolve('legacy');
for(const at of [undefined,42,43]) {
  const nodes=[{status:'completed',verdict:'ok',endedAt:42},
    {status:'failed',verdict:'preflight-failed',endedAt:at}];
  const v=summarize({plan:{workspace:legacyWs,nodes}},legacyWs);
  assert.equal(v.result,'最近验收 · '+(at===43?'失败 · 前置检查':'暂无可确认结论'));
}
const old=host(), oldLabels=[];
const bindOld=installGo(old,async()=>({version:'v1',active:77}));
bindOld(exec(path.resolve('a')));
const detach=old.strip(scope,v=>oldLabels.push(v.text));
await sleep(1);
assert.match(oldLabels.at(-1),/quest_verdicts/);
assert.ok(!oldLabels.join().includes('77'));
detach();

// Deterministic clock for revision-only probes, exponential backoff and recovery.
const {mock}=await import('node:test');
mock.timers.enable({apis:['setTimeout']});
try {
  const clock=host(), calls=[], labels=[];
  const replies=[
    {go:1,version:'v1',active:1,waiting:2,errors:0,lastJudgment:'ok'},
    {unchanged:true}, {error:'offline'}, {error:'offline'},
    {go:1,version:'v2',active:0,waiting:0,errors:1,lastJudgment:'crashed'},
  ];
  const attach=installGo(clock,async url=>{calls.push(url);return replies.shift()});
  attach(exec(path.resolve('a')));
  const cancel=clock.strip(scope,v=>labels.push(v.text));
  const tick=async ms=>{mock.timers.tick(ms);await new Promise(r=>setImmediate(r))};
  await tick(0);
  await tick(10000);
  assert.match(calls[1],/revision=1&since=v1/);
  assert.equal(labels.length,2);
  await tick(10000);
  await tick(19999);
  assert.equal(calls.length,3);
  await tick(1);
  await tick(39999);
  assert.equal(calls.length,4);
  await tick(1);
  assert.match(labels.at(-1),/败 1/);
  const mismatch=exec(path.resolve('two'));
  mismatch.agent.id='B';
  attach(mismatch);
  assert.match(labels.at(-1),/请先查询/);
  await tick(120000);
  assert.equal(calls.length,5);
  cancel();
  await tick(120000);
  assert.equal(calls.length,5);
  console.log('PASS revision, no unchanged emit, 20/40s retry, recovery and timer disposal');
} finally {mock.timers.reset()}
