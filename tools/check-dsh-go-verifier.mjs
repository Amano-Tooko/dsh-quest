// Installed-bundle boundary tests. Only synthetic identities and files.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const out=path.resolve(import.meta.dirname,'../qa/go-q3');
const dir=path.join(out,JSON.parse(fs.readFileSync(path.join(out,'package-check.json'))).installed);
const lab=fs.mkdtempSync(path.join(out,'isolated-'));
process.env.HOME=process.env.USERPROFILE=lab;
delete process.env.QUEST_GO_ALLOW_TEN_TESTS;
const {apply}=await import(pathToFileURL(path.join(dir,'index.js')));
const a=path.join(lab,'样本 A'), b=path.join(lab,'样本 B');
for(const d of [a,b])fs.mkdirSync(d);
let requests=0;
globalThis.fetch=async()=>{requests++;throw Error('unexpected');};
const agent=(id='session-A',cwd=a)=>({agent:{id,session:{id,header:{id,cwd}}}});
function host(config={}) {
  const tools={},panels={},dispose=[];
  apply({
    sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.policy??s.header.cwd})},
    tools:{register:t=>{tools[t.name]=t;}},
    inject:(_,fn)=>fn({dshGo:{panel:(id,p)=>panels[id]=p},on:(_,f)=>dispose.push(f)}),
    on:(_,f)=>dispose.push(f),
  },config);
  const tool=tools.quest_go_verify;
  const call=async (args,exec=agent())=>{
    const r=await tool.execute(args,exec);
    const card=JSON.stringify(tool.output.presentationMeta(args,r));
    assert(Buffer.byteLength(card)<=8192);
    assert.doesNotMatch(card,/quest-evidence|[a-f0-9]{32}|PRIVATE|secret|[A-Z]:[\\/]/i);
    assert.doesNotMatch(JSON.stringify(r),/PRIVATE|secret|[A-Z]:[\\/]/i);
    assert.equal(r.ready,r.status==='passed');
    return r;
  };
  const listen=sessionId=>{
    let v;
    dispose.push(panels.verification.data({sessionId},x=>v=x));
    return ()=>v;
  };
  return {call,listen,tools,close:()=>dispose.forEach(f=>f())};
}
const start={action:'begin',task:'test',metrics:['loss < 0.1']};
const check=v=>({action:'check',task:'test',run:v.run});
const file=(v,f)=>path.join(a,v.folder,f);
function make(v,f='metrics.log',text='PRIVATE loss=0.04') {
  fs.mkdirSync(path.join(a,v.folder),{recursive:true});
  fs.writeFileSync(file(v,f),text);
}
function tap(n,fail=false) {
  const test=path.join(lab,'test.cjs');
  fs.writeFileSync(test,Array.from({length:n},(_,i)=>"require('node:test')('item"+i+"',()=>{"+
    (fail&&!i?"throw Error('secret')":"")+"})").join('\n'));
  try{return execFileSync(process.execPath,['--test','--test-reporter=tap',test],{encoding:'utf8',stdio:'pipe'});}
  catch(e){if(fail&&e.status===1)return e.stdout;throw e;}
}
const h=host(), r=host({allowTenTests:true});
const {call}=h;
const seen=h.listen('session-A'), other=h.listen('session-B');
for(const bad of [{rule:'ten-tests',tests:['item0']},{url:'https://example.invalid'},
    {file:'x'},{workspace:b},{artifact:'../other.csv'},{artifact:'file/other.csv'},
    {artifact:'NUL.txt'},{baseline:'a'.repeat(64)},{module:'pkg'},{rule:'a.js'},
    {command:'bad'},{ready:true},{run:'a'.repeat(32)},{tests:['../test']},{metrics:['x < Infinity']},
    {schemaVersion:1},{metrics:[]},{stateDir:b}]) {
  assert.equal((await call({...start,...bad})).status,'unverified');
}
assert.equal((await r.call({...start,rule:'ten-tests'})).status,'unverified');
assert.equal((await r.call({...start,rule:'module',tests:['x']})).status,'unverified');
console.log('PASS closed registration, path, script, URL, baseline, forgery and SDK policy');
const old=await call(start);
make(old);
const first=await call(check(old));
assert(first.ready);
assert.equal(seen().title,'通过');
assert.deepEqual(other().rows,[]);
assert.deepEqual(first,await call(check(old)));
for(const key of ['module','ready','metrics','artifact','url','path','schemaVersion'])
  assert(!(await call({...check(old),[key]:'forged'})).ready);
assert(!(await call(check(old),agent('session-B'))).ready);
assert(!(await call({...check(old),task:'other'})).ready);
assert(!(await host().call(check(old))).ready);
const second=await call(start);
assert.notEqual(old.run,second.run);
assert(!(await call(check(old))).ready);
assert(!(await call(check(second))).ready);
assert.equal((await call(check(second),agent('session-A',b))).ready,false);
assert.deepEqual(seen().rows,[]);
assert(!(await call(check(second))).ready);
const mismatch=agent(), denied=agent(), moved=agent();
mismatch.agent.id='session-X';
denied.agent.session.policy=b;
moved.agent.session.cwd=b;
for(const bad of [mismatch,denied,moved,{...agent(),host:'remote'}]){
  const reg=await call(start);
  make(reg);assert((await call(check(reg))).ready);
  assert(!(await call(check(reg),bad)).ready);
  assert.deepEqual(seen().rows,[]);
  assert(!(await call(check(reg))).ready);
}
const slower=call(start),newer=call(start);
assert.equal((await slower).status,'unverified');
assert.equal((await newer).status,'begun');
console.log('PASS latest begin wins, recheck, wrong task/run, agent, policy, workspace, remote, restart');
const target=path.join(lab,'outside');
fs.mkdirSync(target);
for(const mode of ['stale','hardlink','junction','oversize','invalid','later','boundary']) {
  const v=await call(start);
  if(mode==='junction'){
    fs.writeFileSync(path.join(target,'metrics.log'),'loss=0.01');
    fs.symlinkSync(target,path.join(a,v.folder),process.platform==='win32'?'junction':'dir');
  } else {
    const text={oversize:'x'.repeat(270000)+' loss=0.02',invalid:'loss=0.03\nINFO: loss=NaN',
      later:'loss=0.01\nINFO: loss=0.12',boundary:'loss=0.1'}[mode];
    make(v,'metrics.log',text);
    if(mode==='stale')fs.utimesSync(file(v,'metrics.log'),1,1);
    if(mode==='hardlink')fs.linkSync(file(v,'metrics.log'),path.join(target,'copy'));
  }
  assert.equal((await call(check(v))).status,['later','boundary'].includes(mode)?'failed':'unverified',mode);
}
const mix=await call({...start,artifact:'file.csv'});
const result=await call(check(mix));
assert.equal(result.status,'failed');
assert.deepEqual(result.checks.map(x=>x.state),['failed','unverified']);
assert.match(seen().title,/待确认 1/);
console.log('PASS fresh-only, junction, hardlink, size, last assignment, equality and mixed evidence');
const sdk={action:'begin',task:'test',tests:['item0'],rule:'ten-tests'};
const fingerprint=folder=>fs.readdirSync(folder).map(name=>{
  const f=path.join(folder,name);
  return [name,fs.statSync(f).mtimeMs,createHash('sha256').update(fs.readFileSync(f)).digest('hex')];
});
for(const [input,status] of [[tap(9),'failed'],[tap(10,true),'failed'],['10 tests passed','unverified'],
    [tap(10).replace('ok 2 - item1','ok 2 - item1 # SKIP'),'unverified'],[tap(10),'passed']]){
  const v=await r.call(sdk);
  make(v,'tests.tap',input);
  const before=fingerprint(path.join(a,v.folder));
  const result=await r.call(check(v));
  assert.equal(result.status,status);
  assert.equal(result.checks[1].name,'SDK · 测试数');
  assert.deepEqual(await r.call(check(v)),result);
  assert.deepEqual(fingerprint(path.join(a,v.folder)),before);
}
assert.equal(requests,0);
console.log('PASS Node TAP, failures, forged summary, skip, SDK n=9/10, repeat without writing or fetching');
h.close();r.close();
