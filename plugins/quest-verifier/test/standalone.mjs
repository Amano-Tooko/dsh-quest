// Source or extracted tarball. No Quest, DSH, npm dependencies or network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = process.env.QUEST_VERIFIER_PACKAGE || fileURLToPath(new URL('../',import.meta.url));
const load = file => import(pathToFileURL(path.join(dir,file)));
const { checkEffect } = await load('effect.mjs');
const { createVerifier } = await load('core.js');
const expected = Object.freeze({operation:'order-A',round:'run-12',
  nonce:'b1019000-7381-47ae-9123-123412341234',sha256:'a'.repeat(64)});
const receipt = Object.freeze({...expected,outcome:'applied'});

function cli(args,input,status,cwd) {
  const r = spawnSync(process.execPath,[path.join(dir,'cli.js'),...args],{
    cwd,input,encoding:'utf8',windowsHide:true,timeout:8000});
  assert.equal(r.status,status,r.stderr);
  assert.doesNotMatch(r.stdout+r.stderr,/order-A|run-12|b1019000|aaaaaa|private-text/);
  return JSON.parse(r.stdout);
}

test('complete matching effect only, no mutations, no original identifiers',()=>{
  const rows = Object.freeze([receipt]);
  const result = checkEffect(expected,rows);
  assert.deepEqual(result,{schemaVersion:1,status:'passed',ready:true,code:'APPLIED'});
  assert.deepEqual(checkEffect(expected,rows),result);
  assert.equal(checkEffect(expected,[{...receipt,outcome:'not-applied'}]).status,'failed');
  for (const bad of [undefined,null,[],[null],[receipt,receipt],[{...receipt,outcome:'pending'}],
    [{...receipt,detail:'private-text'}],...Object.keys(expected).map(k=>[{...receipt,[k]:'old'}])]) {
    const r = checkEffect(expected,bad);
    assert.equal(r.status,'unverified');
    assert.equal(r.ready,false);
    assert.doesNotMatch(JSON.stringify(r),/order-A|run-12|private-text/);
  }
  for (const bad of [null,{},[],{...expected,nonce:''},{...expected,sha256:'short'},
    {...expected,round:'../run'},{...expected,operation:'bad op'}])
    assert.equal(checkEffect(bad,[{...bad,outcome:'applied'}]).status,'unverified');
});

test('effect CLI honors version, duplicate keys, outcomes and binding',()=>{
  const input = {schemaVersion:1,expected,rows:[receipt]};
  const run = (patch,status) => cli(['effect'],JSON.stringify({...input,...patch}),status);
  assert(run({},0).ready);
  assert.equal(run({rows:[{...receipt,outcome:'not-applied'}]},1).code,'NOT_APPLIED');
  for (const patch of [{schemaVersion:2},{rows:[]},{rows:[receipt,receipt]},
      {expected:{...expected,round:'other'}},{detail:'private-text'}])
    assert.equal(run(patch,2).ready,false);
  cli(['effect'],'{"rows":[],'+JSON.stringify(input).slice(1),2);
});

function lab(t) {
  const root = fs.mkdtempSync(path.join(tmpdir(),'qv-standalone-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));
  const workspace = path.join(root,'work'), stateDir = path.join(root,'state');
  fs.mkdirSync(workspace);
  fs.mkdirSync(stateDir);
  const snapshot = () => fs.readdirSync(root,{recursive:true}).sort().map(name=>{
    const file = path.join(root,name), stat = fs.statSync(file,{bigint:true});
    return [name,stat.mtimeNs,stat.isFile() && fs.readFileSync(file)];
  });
  return {workspace,stateDir,snapshot};
}

test('only persistent begin writes host state, all verify paths leave both trees intact',async t=>{
  const {workspace,stateDir,snapshot} = lab(t);
  const api = createVerifier({workspace,stateDir});
  const task = {schemaVersion:1,task:'fit'};
  const start = await api.begin({...task,metrics:['loss < 0.1'],artifact:'out.txt'});
  assert.equal(start.status,'begun');
  assert.deepEqual(fs.readdirSync(workspace),[]);
  assert.equal(fs.readdirSync(stateDir).length,1);
  const request = {...task,run:start.run};
  const verify = async (status,req=request)=>{
    const before = snapshot();
    const result = await api.verify(req);
    assert.equal(result.status,status);
    assert.equal(result.ready,status==='passed');
    assert.doesNotMatch(JSON.stringify(result),/private-text|qv-standalone/);
    const exit = {passed:0,failed:1,unverified:2,error:3}[status];
    assert.deepEqual(cli(['verify','--state-dir',stateDir],JSON.stringify(req),exit,workspace),result);
    assert.deepEqual(snapshot(),before);
  };
  const folder = path.join(workspace,start.folder);
  fs.mkdirSync(folder,{recursive:true});
  await verify('failed');
  fs.writeFileSync(path.join(folder,'out.txt'),'private-text');
  await verify('unverified');
  for (const [sample,status] of [['0.1','failed'],['0.23','failed'],['NaN','unverified'],
      ['','unverified'],['1e999','unverified'],['0.04','passed']]) {
    fs.writeFileSync(path.join(folder,'metrics.log'),'loss=0.03\nprivate-text:loss='+sample);
    await verify(status);
  }
  await verify('passed');
  await verify('error',{...request,task:'unrelated'});
  await api.begin({...task,metrics:['loss < 0.1']});
  await verify('error');
});

test('in-memory tests require real complete TAP, failures stay red and partial evidence cannot pass',async t=>{
  const { workspace,snapshot } = lab(t);
  const api = createVerifier({workspace});
  const task = {schemaVersion:1,task:'unit'};
  const before = snapshot();
  const start = await api.begin({...task,tests:['smoke']});
  assert.deepEqual(snapshot(),before);
  const req = {...task,run:start.run};
  const folder = path.join(workspace,start.folder);
  fs.mkdirSync(folder,{recursive:true});
  const file = path.join(workspace,'sample.cjs');
  for (const [body,status] of [['throw Error("private-text")','failed'],['','passed']]) {
    fs.writeFileSync(file,"require('node:test')('smoke',()=>{"+body+"})");
    // A child carrying the parent's runner context skips nested test discovery.
    const env = {...process.env};
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath,['--test','--test-reporter=tap',file],
      {cwd:workspace,env,encoding:'utf8',windowsHide:true,timeout:8000});
    assert.equal(r.status,status==='passed'?0:1);
    fs.writeFileSync(path.join(folder,'tests.tap'),r.stdout);
    const state = snapshot();
    assert.equal((await api.verify(req)).status,status);
    assert.deepEqual(snapshot(),state);
  }
  fs.writeFileSync(path.join(folder,'tests.tap'),'TAP version 13\n# pass 1\n');
  assert.equal((await api.verify(req)).status,'unverified');
});
test('conflicting applied and not-applied receipts are unverified in either order',()=>{
  const conflict = {...receipt,outcome:'not-applied'};
  for (const rows of [[receipt,conflict],[conflict,receipt]]) {
    const result = checkEffect(expected,rows);
    assert.equal(result.status,'unverified');
    assert.equal(result.ready,false);
    const cliResult = cli(['effect'],JSON.stringify({schemaVersion:1,expected,rows}),2);
    assert.equal(cliResult.status,'unverified');
    assert.equal(cliResult.ready,false);
  }
});
