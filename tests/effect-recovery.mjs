import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { effectGuard, effectState, prepareEffect, openEffect } from '../lib/effect-recovery.mjs';

const payload='private payload';
const spec={operation:'order1',round:'task1',goal:'Create sample order',payload};
const moduleURL=new URL('../lib/effect-recovery.mjs',import.meta.url).href;
function sample(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'q-effect-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}));
  const ticket=prepareEffect(root,spec);
  const dir=path.join(root,fs.readdirSync(root)[0]);
  const job=openEffect(root,ticket);
  const phase=()=>effectState(root,effectGuard(ticket));
  const code="import fs from 'node:fs';import {openEffect} from '"+moduleURL+"';"+
    "const effect=openEffect(process.cwd(),"+JSON.stringify(ticket)+");"+
    "await effect.attempt('private payload',()=>{fs.appendFileSync('count','x');";
  return {root,ticket,job,dir,phase,code};
}
test('only explicit preparation can establish not-attempted',async t=>{
  const {root,ticket,job,phase}=sample(t);
  assert.equal(phase(),'not-attempted');
  assert.deepEqual(job.handoff().notAttempted,['effect']);
  assert.throws(()=>prepareEffect(root,{...spec,round:'task2'}),/EEXIST/);
  assert.throws(()=>prepareEffect(root,{...spec,operation:'../order'}));
  await assert.rejects(job.attempt('other',()=>{}));
  let touched=0;
  for(const wrong of [{round:'task2'},{goal:'another task'},{operation:'order2'},{nonce:'a'.repeat(36)}]){
    const stale=openEffect(root,{...ticket,...wrong});
    assert.equal((await stale.attempt(payload,()=>touched++)).state,'unknown');
    assert((await stale.reconcile(()=>touched++)).needsHuman);
  }
  assert.equal(touched,0);
  assert.equal(phase(),'not-attempted');
});
test('write ACK or self-report alone cannot verify. Missing, failed, wrong and duplicate results require help',async t=>{
  const {job,phase}=sample(t);
  assert.equal((await job.attempt(payload,()=>true)).state,'unknown');
  for(const response of [
    ()=>null, ()=>[], ()=>{throw Error('secret');}, id=>[{...id,outcome:'failed'}],
    ()=>[{outcome:'applied'}], id=>[id,id].map(v=>({...v,outcome:'applied'})),
    ...['operation','round','nonce','sha256'].map(k=>id=>[{...id,outcome:'applied',[k]:'old'}]),
  ]){
    const h=await job.reconcile(response);
    assert.equal(h.state,'unknown');
    assert(h.needsHuman);
    assert(!h.notAttempted.length);
    assert(!JSON.stringify(h).includes('secret'));
    assert.equal(phase(),'unknown');
  }
  const result=await job.reconcile(id=>[{...id,outcome:'applied'}]);
  assert.equal(result.state,'verified');
  assert.equal(phase(),'verified');
  assert(!result.needsHuman);
});
test('a terminal negative receipt proves non-application. No automatic retry',async t=>{
  const {job,phase,root,ticket}=sample(t);
  await job.attempt(payload,()=>{throw Error('disconnect');});
  const negative=await job.reconcile(id=>[{...id,outcome:'not-applied'}]);
  assert.equal(phase(),'not-applied');
  assert.deepEqual(negative.failed,['initial-response-check','effect']);
  assert(negative.needsHuman);
  assert.deepEqual(negative.unknown,[]);
  let calls=0;
  await openEffect(root,ticket).attempt(payload,()=>calls++);
  await job.reconcile(()=>calls++);
  assert.equal(calls,0);
});
test('process dies in the adapter, restart can only reconcile',async t=>{
  const {root,ticket,phase,code}=sample(t);
  const run=()=>spawnSync(process.execPath,['--input-type=module','-e',code+'process.exit(7)})'],{cwd:root,windowsHide:true}).status;
  assert.equal(run(),7);
  assert.equal(phase(),'unknown');
  assert.equal(run(),0);
  const effect=openEffect(root,ticket);
  await effect.reconcile(id=>[{...id,outcome:'applied'}]);
  assert.equal(run(),0);
  assert.equal(phase(),'verified');
  assert.equal(fs.readFileSync(path.join(root,'count'),'utf8'),'x');
});
test('eight processes race on the same operation, only one invokes the writer',async t=>{
  const {code,root,phase}=sample(t);
  await Promise.all(Array.from({length:8},()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--input-type=module','-e',code+'return true})'],{cwd:root,windowsHide:true});
    child.on('error',reject);
    child.on('exit',n=>n?reject(Error('worker exit '+n)):resolve());
  })));
  assert.equal(phase(),'unknown');
  assert.equal(fs.readFileSync(path.join(root,'count'),'utf8'),'x');
});
test('corrupt, missing, or foreign records cannot re-arm a consumed operation',async t=>{
  const {job,root,dir,phase,ticket}=sample(t);
  await job.attempt(payload,()=>{throw Error('private payload');});
  await job.reconcile(id=>[{...id,outcome:'applied'}]);
  for(const name of fs.readdirSync(dir)) assert(!fs.readFileSync(path.join(dir,name),'utf8').includes(payload));
  let writes=0;
  for(const breakIt of [
    ()=>fs.writeFileSync(path.join(dir,'result'),'applied'),
    ()=>fs.unlinkSync(path.join(dir,'result')),
    ()=>fs.unlinkSync(path.join(dir,'intent')),
    ()=>fs.renameSync(dir,dir+'-lost'),
  ]){
    breakIt();
    assert.equal(phase(),'unknown');
    assert.equal((await openEffect(root,ticket).attempt(payload,()=>writes++)).state,'unknown');
  }
  assert.equal(writes,0);
});
test('the journal directory cannot be redirected through a link',async t=>{
  const {dir,phase,job}=sample(t);
  fs.renameSync(dir,dir+'-real');
  fs.symlinkSync(dir+'-real',dir,process.platform==='win32'?'junction':'dir');
  let writes=0;
  assert.equal(phase(),'unknown');
  await job.attempt(payload,()=>writes++);
  assert.equal(writes,0);
});
