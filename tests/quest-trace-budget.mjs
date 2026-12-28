import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import '../plugins/quest-verifier/test/trace.mjs';
import { createBudget, openBudget } from '../lib/task-budget.mjs';
const budgetUrl = new URL('../lib/task-budget.mjs',import.meta.url).href;

function lab(t){
  const root=fs.mkdtempSync(path.join(tmpdir(),'q-trace-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));
  const workspace=path.join(root,'work'), stateDir=path.join(root,'state');
  fs.mkdirSync(workspace);
  fs.mkdirSync(stateDir);
  return {workspace,stateDir,task:'private-task'};
}
const call=(id,extra={})=>({run:'private-run',call:'private-'+id,kind:'tool',op:'private-build',...extra});
const bill=(request,costMicros)=>({call:request.call,run:request.run,costMicros});

test('trusted host stops BEFORE the next tool and counts a retry in another run',t=>{
  const opts=lab(t);
  const b=createBudget(opts,{steps:3,retries:1,costMicros:10});
  let invoked=0;
  function invoke(request,cost){
    const permit=b.reserve(request);
    if (!permit.allowed) return permit.code;
    invoked++;
    assert(b.settle(bill(request,cost)).accepted);
    return permit.retry;
  }
  const first=call(1,{upperMicros:6});
  assert.equal(invoke(first,2),false);
  assert.equal(invoke(first,2),'DUPLICATE_CALL');
  assert.equal(invoke(call(2,{run:'second',upperMicros:8}),5),true);
  assert.equal(invoke(call(3,{upperMicros:1})), 'RETRY_LIMIT');
  assert.equal(invoke(call(4,{op:'another',upperMicros:4})), 'COST_LIMIT');
  assert.equal(invoke(call(5,{op:'another',upperMicros:3}),3),false);
  assert.equal(invoke(call(6,{op:'more',upperMicros:0})), 'STEP_LIMIT');
  assert.equal(invoked,3);
  assert.deepEqual(openBudget(opts).status(),{steps:3,retries:1,spentMicros:10,heldMicros:0,
    limits:{steps:3,retries:1,costMicros:10},unsettled:0,overrun:false});
  for (const f of fs.readdirSync(opts.stateDir)) {
    assert(!f.includes('private-'));
    assert(!fs.readFileSync(path.join(opts.stateDir,f)).includes('private-'));
  }
});
test('missing or unsafe bounds are denied; missing bills, wrong run and conflicts do not release credit',t=>{
  const opts=lab(t), b=createBudget(opts,{costMicros:7});
  for (const upperMicros of [undefined,null,'0',false,-1,1.5,NaN,Infinity,2**53]){
    assert.equal(b.reserve(call(1,{upperMicros})).code,'BOUND_REQUIRED');
  }
  assert.equal(b.reserve(call(2)).code,'BOUND_REQUIRED');
  assert.equal(b.reserve(call(3,{args:'private-sample'})).code,'INVALID_CALL');
  assert.equal(b.status().steps,0);
  const req=call(4,{upperMicros:7});
  assert(b.reserve(req).allowed);
  assert.equal(b.settle(bill(req)).code,'BILL_REQUIRED');
  assert.equal(b.settle({...bill(req,0),run:'other'}).code,'UNKNOWN_CALL');
  assert.equal(b.status().heldMicros,7);
  assert.equal(b.status().unsettled,1);
  assert.equal(openBudget(opts).reserve(call(5,{upperMicros:1})).code,'COST_LIMIT');
  assert(b.settle(bill(req,3)).accepted);
  assert(openBudget(opts).settle(bill(req,3)).replayed);
  assert.equal(b.settle(bill(req,0)).code,'BILL_CONFLICT');
  assert.equal(b.status().spentMicros,3);
  assert(b.reserve(call(6,{upperMicros:4})).allowed);
});
test('a broken price guarantee is recorded and stops all later permits',t=>{
  const b=createBudget(lab(t),{costMicros:50}), req=call(1,{upperMicros:4});
  assert(b.reserve(req).allowed);
  assert.equal(b.settle(bill(req,5)).code,'BOUND_BREACH');
  assert.equal(b.status().spentMicros,5);
  assert.equal(b.reserve(call(2,{upperMicros:0})).code,'BOUND_BREACH');
});
test('optional limits, zero budgets, isolation and persistent policy',t=>{
  const opts=lab(t);
  for(const invalid of [{},{steps:-1},{retries:0.2},{costMicros:null},{cost:1},{steps:undefined}])
    assert.throws(()=>createBudget(opts,invalid),/INVALID_LIMITS/);
  const a=createBudget(opts,{steps:0});
  assert.equal(a.reserve(call(1)).code,'STEP_LIMIT');
  assert.throws(()=>createBudget(opts,{steps:9}));
  const b=createBudget({...opts,task:'another'},{retries:0});
  assert.equal(b.status().spentMicros,null);
  assert(b.reserve(call(1,{kind:'read'})).allowed);
  assert(b.reserve(call(2,{kind:'write'})).allowed);
  assert.equal(b.reserve(call(3,{kind:'write'})).code,'RETRY_LIMIT');
  const c=createBudget({...opts,task:'free'},{costMicros:0});
  assert.equal(c.reserve(call(1)).code,'BOUND_REQUIRED');
  assert(c.reserve(call(1,{upperMicros:0})).allowed);
  assert.equal(c.reserve(call(2,{upperMicros:1})).code,'COST_LIMIT');
  const workspace=path.join(opts.workspace,'second');
  fs.mkdirSync(workspace);
  assert.throws(()=>openBudget({...opts,workspace}));
  assert.throws(()=>createBudget({...opts,stateDir:workspace},{steps:9}));
});
test('missing or corrupt state blocks reopening and cannot silently reset an existing handle',t=>{
  const opts=lab(t), b=createBudget(opts,{steps:1});
  const file=path.join(opts.stateDir,fs.readdirSync(opts.stateDir)[0]);
  fs.writeFileSync(file,'bad');
  assert.equal(b.reserve(call(1)).code,'BUDGET_UNAVAILABLE');
  assert.throws(()=>openBudget(opts));
  fs.unlinkSync(file);
  assert.equal(b.reserve(call(2)).code,'BUDGET_UNAVAILABLE');
  assert(!fs.existsSync(file));
});

async function race(opts,requests) {
  const childSrc=[
    'import fs from "node:fs";',
    'import {openBudget} from '+JSON.stringify(budgetUrl)+';',
    'const b=openBudget(JSON.parse(process.argv[1]));',
    'const result=b.reserve(JSON.parse(process.argv[2]));',
    'if(result.allowed)fs.appendFileSync("executed","x");',
    'process.stdout.write(JSON.stringify(result));',
    // Exit without settlement, like a host disappearing after a dispatch.
  ].join('\n');
  return Promise.all(requests.map(req=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--input-type=module','-e',childSrc,JSON.stringify(opts),JSON.stringify(req)],
      {cwd:opts.workspace,windowsHide:true,stdio:['ignore','pipe','ignore']});
    let out='';
    child.stdout.on('data',buf=>out+=buf);
    child.once('error',reject);
    child.once('close',code=>code?reject(Error('worker failed')):resolve(JSON.parse(out)));
  })));
}
test('12 processes contend for the last charge. Reopening retains the winning reservation',async t=>{
  const opts=lab(t), b=createBudget(opts,{costMicros:10});
  const calls=Array.from({length:12},(_,i)=>call(i,{upperMicros:10}));
  const results=await race(opts,calls);
  assert.equal(results.filter(x=>x.allowed).length,1);
  assert.equal(results.filter(x=>x.code==='COST_LIMIT').length,11);
  assert.equal(fs.readFileSync(path.join(opts.workspace,'executed'),'utf8'),'x');
  assert.equal(openBudget(opts).status().heldMicros,10);
  const winner=calls[results.findIndex(x=>x.allowed)];
  assert.equal(b.reserve(winner).code,'DUPLICATE_CALL');
  assert(b.settle(bill(winner,4)).accepted);
  assert(openBudget(opts).reserve(call(15,{upperMicros:6})).allowed);
});
test('concurrent duplicate attempt IDs, retry limit and step limit',async t=>{
  const opts=lab(t), b=createBudget(opts,{steps:3,retries:1});
  const duplicates=await race(opts,Array(6).fill(call(1)));
  assert.equal(duplicates.filter(x=>x.code==='DUPLICATE_CALL').length,5);
  const retries=await race(opts,[2,3,4,5].map(n=>call(n)));
  assert.equal(retries.filter(x=>x.code==='RETRY_LIMIT').length,3);
  const steps=await race(opts,[6,7,8,9].map(n=>call(n,{op:'extra'+n})));
  assert.equal(steps.filter(x=>x.code==='STEP_LIMIT').length,3);
  assert.equal(b.status().retries,1);
  assert.equal(fs.readFileSync(path.join(opts.workspace,'executed'),'utf8'),'xxx');
});
