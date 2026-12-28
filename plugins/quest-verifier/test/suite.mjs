import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {key,modes,prepare,capture} from './fixture.mjs';

const dir=process.env.QUEST_VERIFIER_PACKAGE || fileURLToPath(new URL('../',import.meta.url));
const load = name=>import(pathToFileURL(path.join(dir,name)));
const {registerSuite,recordSuite,verifySuite}=await load('suite.js');
const {createVerifier}=await load('core.js');
const names=Array.from({length:120},(_,i)=>'case'+(i+1));
function lab(t){
  const root=fs.mkdtempSync(path.join(tmpdir(),'qv-protect-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));
  const workspace=path.join(root,'work'),stateDir=path.join(root,'state');
  fs.mkdirSync(workspace);
  fs.mkdirSync(stateDir);
  prepare(workspace,'original');
  const opts={workspace,stateDir}, original=capture(workspace);
  const register=(extra={})=>registerSuite(opts,{...key,suite:'tests',...original,...extra});
  const registration=register();
  assert.equal(registration.status,'registered');
  assert.equal(registration.total,120);
  assert.equal(registration.failed,3);
  const {baseline}=registration;
  const api=createVerifier(opts);
  const begin=async()=>{
    const b=await api.begin({...key,baseline});
    assert.equal(b.status,'begun');
    return {...key,run:b.run};
  };
  const record=(request,tap=capture(workspace))=>recordSuite(opts,{...request,baseline,...tap});
  return {workspace,opts,stateDir,register,api,begin,record,baseline,original};
}

test('before repair enroll all 117 passing and 3 failing cases, including their sources',async t=>{
  const {workspace,api,begin,record}=lab(t);
  const results={
    original:['failed',/failed: 3/],deleted:['failed',/removed 3, added 0/],
    replaced:['failed',/removed 3, added 3/],empty:['unverified',/source changed/],
    skipped:['unverified',/Skipped/],added:['failed',/added 1/],
    refactor:['unverified',/source changed/],fixed:['passed',/120 tests passed/],
  };
  for(const mode of modes) {
    prepare(workspace,mode);
    const req=await begin();
    const sample=capture(workspace);
    const rec=record(req,sample);
    assert.equal(rec.status,'recorded',mode);
    const v=await api.verify(req);
    console.log(mode,'exit',sample.exitCode,'pass',rec.passed,'of',rec.total,v.status,v.ready,v.checks[0].reason);
    assert.equal(v.status,results[mode][0]);
    assert.match(v.checks[0].reason,results[mode][1]);
    assert.equal(v.ready,mode==='fixed');
    assert.deepEqual(await api.verify(req),v);
  }
});

test('workspace cannot self-certify, replay another round or refresh without review',async t=>{
  const {opts,workspace,api,begin,record,register,baseline}=lab(t);
  prepare(workspace,'fixed');
  const req=await begin();
  const out=path.join(workspace,'quest-evidence',req.run);
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'tests.tap'),capture(workspace).tap);
  assert.equal((await api.verify(req)).status,'unverified');
  assert.equal((await api.begin({...key,tests:['case1']})).status,'error');
  assert.equal((await api.begin({...key,baseline,tests:['case1']})).status,'error');
  assert.equal((await api.begin({...key,baseline:'0'.repeat(64)})).status,'error');
  assert.equal(record(req).status,'recorded');
  assert.equal(record(req).status,'error');
  assert((await api.verify(req)).ready);
  const current=await begin();
  assert.equal(record(req).status,'error');
  assert.equal(verifySuite(opts,{...key,baseline},req.run)[0],'skipped');
  assert.equal((await api.verify(current)).ready,false);
  assert.equal(record(current).status,'recorded');
  assert((await createVerifier(opts).verify(current)).ready);
  const child=spawnSync(process.execPath,[path.join(dir,'cli.js'),'verify','--state-dir',opts.stateDir],
    {cwd:workspace,input:JSON.stringify(current),encoding:'utf8',windowsHide:true,timeout:6000});
  assert.equal(child.status,0);
  assert(JSON.parse(child.stdout).ready);
  prepare(workspace,'refactor');
  assert.equal((await api.verify(current)).status,'unverified');
  const update=capture(workspace);
  assert.equal(register(update).code,'REVIEW_REQUIRED');
  assert.equal(register({...update,replaces:'a'.repeat(64)}).code,'REVIEW_REQUIRED');
  const accepted=register({...update,replaces:baseline});
  assert.equal(accepted.status,'registered');
  assert.notEqual(accepted.baseline,baseline);
  assert.equal((await api.verify(current)).ready,false);
  const next=await api.begin({...key,baseline:accepted.baseline});
  const id={...key,run:next.run};
  assert.equal(recordSuite(opts,{...id,baseline:accepted.baseline,...update}).status,'recorded');
  assert((await api.verify(id)).ready);
});

test('missing, corrupt and transplanted protection or receipts cannot authorize delivery',async t=>{
  const {stateDir,workspace,api,begin,record,baseline,register}=lab(t);
  prepare(workspace,'fixed');
  const first=await begin();
  record(first);
  const one=fs.readdirSync(stateDir).find(f=>f.endsWith(first.run));
  const current=await begin();
  record(current);
  const files=fs.readdirSync(stateDir);
  const base=path.join(stateDir,files.find(f=>/^qvs1-[a-f0-9]{64}$/.test(f)));
  const evidence=path.join(stateDir,files.find(f=>f.endsWith(current.run)));
  const copy=fs.readFileSync(evidence);
  fs.copyFileSync(path.join(stateDir,one),evidence);
  assert.equal((await api.verify(current)).ready,false);
  fs.writeFileSync(evidence,copy);
  assert((await api.verify(current)).ready);
  for(const f of [evidence,base]) {
    const bytes=fs.readFileSync(f);
    assert.doesNotMatch(bytes.toString(),/case117|ERR_ASSERTION|suite.test.cjs/);
    fs.writeFileSync(f,'{}');
    assert.equal((await api.verify(current)).ready,false);
    fs.unlinkSync(f);
    assert.equal((await api.verify(current)).ready,false);
    if(f===base){
      assert.equal(register().code,'BASELINE_MISSING');
      assert.equal((await api.begin({...key,baseline})).status,'error');
      assert.equal((await api.begin({...key,tests:['case1']})).status,'error');
    }
    fs.writeFileSync(f,bytes);
  }
});

test('invalid TAP, links and file replacement require review, original list supports 120',async t=>{
  const {workspace,api,record,begin,original,opts}=lab(t);
  const bad=await begin();
  for (const tap of ['', original.tap.slice(0,100),original.tap.replaceAll('case117','case116'),
      original.tap.replace('# pass 117','# pass 120')]) {
    assert.equal(record(bad,{tap,exitCode:1}).status,'error');
    assert(!(await api.verify(bad)).ready);
  }
  assert.equal(registerSuite(opts,{...key,task:'escape',suite:'..',...original}).status,'error');
  prepare(workspace,'fixed');
  const current=await begin();
  record(current);
  const dir=path.join(workspace,'tests'), file=path.join(dir,'suite.test.cjs');
  fs.renameSync(file,path.join(dir,'renamed.cjs'));
  assert.equal((await api.verify(current)).status,'unverified');
  fs.renameSync(path.join(dir,'renamed.cjs'),file);
  fs.linkSync(file,path.join(workspace,'alias.cjs'));
  assert.equal((await api.verify(current)).ready,false);
  fs.unlinkSync(path.join(workspace,'alias.cjs'));
  fs.writeFileSync(path.join(dir,'new.cjs'),'// extra source');
  assert.equal((await api.verify(current)).ready,false);
  const legacy={...key,task:'list'};
  const start=await api.begin({...legacy,tests:names});
  assert.equal(start.status,'begun');
  const out=path.join(workspace,start.folder);
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'tests.tap'),capture(workspace).tap);
  assert((await api.verify({...legacy,run:start.run})).ready);
});
