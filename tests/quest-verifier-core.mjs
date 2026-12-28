import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { pathToFileURL,fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const dir = process.env.QUEST_VERIFIER_PACKAGE || fileURLToPath(new URL('../plugins/quest-verifier',import.meta.url));
const cli = path.join(dir,'cli.js');
const {createVerifier,schemaVersion} = await import(pathToFileURL(path.join(dir,'core.js')));
const schema = JSON.parse(fs.readFileSync(path.join(dir,'schema.json')));
const valid = new Ajv({strict:false}).compile(schema.definitions.result);
const key = {schemaVersion:1,task:'build-42'};
const start = {...key,artifact:'result.json',metrics:['val_loss < 0.1']};
const codes = {passed:0,begun:0,failed:1,unverified:2,error:3};

function expect(value,status) {
  assert.ok(valid(value),JSON.stringify(valid.errors));
  assert.equal(value.status,status);
  assert.equal(value.ready,status==='passed');
  assert.doesNotMatch(JSON.stringify(value),/NO_ECHO|workspace-|private-|metrics\.log|\.json\b|[a-z]:\\/i);
  return value;
}

function setup(t) {
  const lab=fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()),'verifier-v1-'));
  t.after(()=>fs.rmSync(lab,{recursive:true,force:true}));
  const workspace=path.join(lab,'workspace-新 项目');
  const stateDir=path.join(lab,'private-control');
  for(const d of [workspace,stateDir]) fs.mkdirSync(d);
  const options={workspace,stateDir};
  function invoke(op,input,status,cwd=workspace) {
    const raw=typeof input==='string'||Buffer.isBuffer(input);
    const r=spawnSync(process.execPath,[cli,op,'--state-dir',stateDir],
      {cwd,input:raw?input:JSON.stringify(input),encoding:'utf8',timeout:8000,windowsHide:true});
    assert.equal(r.stderr,'');
    assert.equal(r.status,codes[status],r.stdout);
    return expect(JSON.parse(r.stdout),status);
  }
  function emit(begin,filename,value) {
    const d=path.join(workspace,begin.folder);
    fs.mkdirSync(d,{recursive:true});
    const file=path.join(d,filename);
    fs.writeFileSync(file,value);
    return file;
  }
  return {options,workspace,stateDir,lab,invoke,emit,api:createVerifier(options)};
}

test('v1 import, offline CLI across processes, zero exit, retry and freshness',async t=>{
  assert.equal(schemaVersion,1);
  const {workspace,options,api,emit,invoke}=setup(t);
  const first=invoke('begin',start,'begun');
  const previous={...key,run:first.run};
  assert.equal(spawnSync(process.execPath,['-e','process.exit(0)'],{cwd:workspace,windowsHide:true}).status,0);
  emit(first,'metrics.log','val_loss=.04');
  const miss=invoke('verify',previous,'failed');
  assert.deepEqual(miss.checks.map(c=>c.state),['failed','passed']);
  const second=expect(await api.begin(start),'begun');
  assert.notEqual(first.run,second.run);
  const now={...key,run:second.run};
  invoke('verify',previous,'error');
  const f=emit(second,'result.json','{}');
  const old=new Date(Date.now()-60000);
  fs.utimesSync(f,old,old);
  emit(second,'metrics.log','NO_ECHO\nINFO: val_loss=.04');
  invoke('verify',now,'unverified');
  fs.writeFileSync(f,'{}');
  const ok=invoke('verify',now,'passed');
  assert.deepEqual(await createVerifier(options).verify(now),ok);
  assert.deepEqual(invoke('verify',now,'passed'),ok);
  fs.unlinkSync(f);
  invoke('verify',now,'failed');
});

test('missing, invalid, latest, equality and failed measurements are distinct',async t=>{
  const {api,emit}=setup(t);
  const v=expect(await api.begin({...key,metrics:start.metrics}),'begun');
  const run={...key,run:v.run};
  expect(await api.verify(run),'unverified');
  for (const [tail,status] of [
    ['no metric','unverified'],['val_loss=0.1','failed'],['val_loss=0.23','failed'],
    ['val_loss=.04\nINFO: val_loss=0.23','failed'],
    ['val_loss=.04\nvalidation: val_loss=NaN','unverified'],
    ['val_loss=1e999','unverified'],['val_loss=0.04','passed'],
  ]) {
    emit(v,'metrics.log',tail);
    expect(await api.verify(run),status);
  }
});

test('real failing TAP and incomplete expected suite',async t=>{
  const {api,emit,workspace}=setup(t);
  const b=await api.begin({...key,tests:['required']});
  const env={...process.env};
  delete env.NODE_TEST_CONTEXT;
  for(const [body,status] of [
    ["test('required',()=>{throw Error('NO_ECHO')})",'failed'],
    ["test('other',()=>{})",'unverified'],["test('required',()=>{})",'passed'],
  ]) {
    fs.writeFileSync(path.join(workspace,'sample.cjs'),"const test=require('node:test');"+body);
    const child=spawnSync(process.execPath,['--test','--test-reporter=tap','sample.cjs'],
      {cwd:workspace,env,windowsHide:true});
    assert.equal(child.status,status==='failed'?1:0);
    emit(b,'tests.tap',child.stdout);
    expect(await api.verify({...key,run:b.run}),status);
  }
});

test('version, duplicate keys, oversized stdin, unknown properties and unsafe filenames fail closed',async t=>{
  const {api,invoke,workspace,stateDir}=setup(t);
  for(const input of [null,{},[],{...start,schemaVersion:2},{...start,task:'../x'},
    {...start,artifact:'..\\escape.json'},{...start,artifact:'/tmp/a.txt'},{...start,artifact:'COM1.txt'},
    {...start,command:'echo'},{...start,tests:true},{...start,metrics:['val_loss < Infinity']},
    {...start,workspace},{...start,stateDir},{...start,start:0},{...start,run:'x'}])
    expect(await api.begin(input),'error');
  for(const s of ['unknown',Buffer.from([255]),'{}\n{}','x'.repeat(20000),
    '{"schemaVersion":1,"task":"a","task":"b","metrics":["x < 1"]}'])
    invoke('begin',s,'error');
  assert.deepEqual(fs.readdirSync(stateDir),[]);
  assert.deepEqual(fs.readdirSync(workspace),[]);
  expect(await createVerifier({workspace,stateDir:workspace}).begin(start),'error');
  fs.mkdirSync(path.join(workspace,'inside'));
  expect(await createVerifier({workspace,stateDir:path.join(workspace,'inside')}).begin(start),'error');
  expect(await createVerifier({workspace:'.'}).begin(start),'error');
});

test('workspace, task, run, contract, expiry and private state isolation',async t=>{
  const {api,emit,options,workspace,stateDir,lab}=setup(t);
  const b=await api.begin(start);
  const r={...key,run:b.run};
  emit(b,'metrics.log','val_loss=0.04');
  emit(b,'result.json','{}');
  expect(await api.verify(r),'passed');
  for(const a of [{...r,task:'x'},{...r,run:'0'.repeat(32)},{...r,metrics:['val_loss < 100']},
    {...r,folder:b.folder},{...r,schemaVersion:0}]) expect(await api.verify(a),'error');
  const other=path.join(lab,'other');
  fs.mkdirSync(other);
  fs.cpSync(path.join(workspace,b.folder),path.join(other,b.folder),{recursive:true});
  expect(await createVerifier({...options,workspace:other}).verify(r),'error');
  const copy=path.join(lab,'copy');
  fs.cpSync(stateDir,copy,{recursive:true});
  expect(await createVerifier({workspace,stateDir:copy}).verify(r),'error');
  const [file]=fs.readdirSync(stateDir);
  const slot=path.join(stateDir,file);
  const text=fs.readFileSync(slot,'utf8');
  fs.writeFileSync(slot,text.replace('0.1','0.9'));
  expect(await api.verify(r),'error');
  fs.writeFileSync(slot,text);
  const future=Date.now()+3601000;
  t.mock.method(Date,'now',()=>future);
  expect(await api.verify(r),'error');
});

test('links, unrelated state files and workspace switches are never followed',async t=>{
  const {api,options,workspace,stateDir,lab}=setup(t);
  const b=await api.begin({...key,metrics:start.metrics});
  const r={...key,run:b.run};
  const other=path.join(lab,'other');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other,'metrics.log'),'val_loss=0.04');
  fs.mkdirSync(path.join(workspace,'quest-evidence'));
  fs.symlinkSync(other,path.join(workspace,b.folder),'junction');
  expect(await api.verify(r),'unverified');
  const alias=path.join(lab,'alias');
  fs.symlinkSync(stateDir,alias,'junction');
  expect(await createVerifier({...options,stateDir:alias}).begin(start),'error');
  const [file]=fs.readdirSync(stateDir);
  const slot=path.join(stateDir,file);
  const saved=path.join(lab,'foreign.json');
  fs.renameSync(slot,saved);
  fs.linkSync(saved,slot);
  expect(await api.verify(r),'error');
  expect(await api.begin(start),'error');
  assert.equal(fs.statSync(saved).nlink,2);
  fs.unlinkSync(slot);
  fs.writeFileSync(slot,'NO_ECHO');
  expect(await api.begin(start),'error');
  assert.equal(fs.readFileSync(slot,'utf8'),'NO_ECHO');
  fs.renameSync(workspace,path.join(lab,'old'));
  fs.mkdirSync(workspace);
  expect(await api.begin({...start,task:'new'}),'error');
});

test('official MCP SDK on stdio rechecks CLI evidence, exposes only read-only verify',async t=>{
  // Close the stdio subprocess before removing its cwd on Windows.
  const client=new Client({name:'verifier-integration',version:'1.0.0'});
  t.after(()=>client.close());
  const {workspace,stateDir,emit,invoke}=setup(t);
  const first=invoke('begin',start,'begun');
  const req={...key,run:first.run};
  const transport=new StdioClientTransport({command:process.execPath,args:[cli,'mcp','--state-dir',stateDir],cwd:workspace});
  await client.connect(transport);
  const {tools}=await client.listTools();
  assert.deepEqual(tools.map(x=>x.name),['quest_verify']);
  assert.equal(tools[0].annotations.readOnlyHint,true);
  const snapshot=()=>fs.readdirSync(stateDir).map(file=>fs.readFileSync(path.join(stateDir,file),'utf8'));
  const original=snapshot();
  async function call(args,status) {
    const result=await client.callTool({name:'quest_verify',arguments:args});
    const value=expect(result.structuredContent,status);
    assert.deepEqual(JSON.parse(result.content[0].text),value);
    assert.equal(result.isError,status==='error');
    return value;
  }
  await call({...req,action:'begin'},'error');
  await call({...req,workspace:'NO_ECHO'},'error');
  await call(req,'failed');
  emit(first,'result.json','{}');
  await call(req,'unverified');
  emit(first,'metrics.log','val_loss=.04');
  assert.deepEqual(await call(req,'passed'),invoke('verify',req,'passed'));
  assert.deepEqual(snapshot(),original);
  invoke('begin',start,'begun');
  await call(req,'error');
});
