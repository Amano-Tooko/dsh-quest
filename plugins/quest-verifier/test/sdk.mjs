import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const url=process.env.QUEST_VERIFIER_PACKAGE
  ? pathToFileURL(path.join(process.env.QUEST_VERIFIER_PACKAGE,'sdk.js'))
  : new URL('../sdk.js',import.meta.url);
const {createRuleHost,defineRule,sdkVersion}=await import(url);
const task={schemaVersion:1,task:'batch_1'};
const ok={status:'passed',code:'OK'};
const rule=(extra={})=>({
  sdkVersion:1,id:'demo.count',version:'1.0.0',criterion:'Positive count',refs:['count'],
  outcomes:{OK:{status:'passed',reason:'Count is positive'},
    LOW:{status:'failed',reason:'Nonpositive count'},
    UNKNOWN:{status:'unverified',reason:'Missing count'}},
  evaluate:({evidence:{count}})=>typeof count!=='number'?{status:'unverified',code:'UNKNOWN'}:
    count>0?ok:{status:'failed',code:'LOW'},...extra
});
function start(host,evidence={count:1}) {
  const ref={...task,run:host.begin(task).run};
  assert.equal(host.capture({...ref,evidence}).status,'captured');
  return ref;
}

test('explicit bounded host policy only, atomic registration, no dynamic loaders',()=>{
  assert.equal(sdkVersion,1);
  const h=createRuleHost();
  assert.equal(h.begin(task).code,'SDK_POLICY');
  for (const bad of ['pkg','https://example.invalid','./x.js',null,rule({id:'x'}),
    rule({version:'latest'}),rule({sdkVersion:2}),rule({refs:[]}),rule({refs:['__proto__']}),
    rule({evaluate:'run'}),rule({outcomes:{}}),rule({measurements:['a','a']}),
    rule({script:'spawn'}),rule({outcomes:{SDK_OK:{status:'passed',reason:'claimed'}}})])
    assert.throws(()=>h.register(bad),TypeError);
  for (const invalid of [{timeoutMs:0},{timeoutMs:Infinity},{timeoutMs:30001},{allow:'*'}])
    assert.throws(()=>createRuleHost(invalid),TypeError);
  assert.throws(()=>h.load([rule(),rule({version:'2.0.0'})]));
  assert.throws(()=>h.load([]));
  assert.throws(()=>h.load(Array(33).fill(rule())));
  const r=rule();
  h.register(defineRule(r));
  assert.throws(()=>h.register(rule()));
  for(const key of ['ready','rules','script','package','url','policySha256','run'])
    assert.equal(h.begin({...task,[key]:'anything'}).code,'SDK_POLICY');
  assert.equal(h.begin({...task,task:'private/subdir'}).ready,false);
  assert.equal(h.begin(task).status,'begun');
  assert.throws(()=>h.register(rule({id:'demo.next'})));
});

test('reject malformed evidence, data cannot select rules or attest success',async()=>{
  const h=createRuleHost().register(rule());
  const ref={...task,run:h.begin(task).run};
  let reads=0;
  const cyclic={}; cyclic.self=cyclic;
  for(const evidence of [null,[],{ready:true},{count:1,script:'test.js'},{count:Infinity},{count:NaN},
    {count:[,1]},{count:cyclic},{count:1n},{count:undefined},{count:'x'.repeat(1048577)},
    {count:new Date()},{count:{get value(){reads++;return 1;}}},JSON.parse('{"count":{"__proto__":1}}')]) {
    assert.equal(h.capture({...ref,evidence}).code,'SDK_INPUT');
    assert.equal((await h.verify(ref)).code,'SDK_NO_CAPTURE');
  }
  assert.equal(reads,0);
  assert.equal(h.capture({...ref,evidence:{count:{ready:true,status:'passed'}}}).status,'captured');
  assert.equal((await h.verify(ref)).status,'unverified');
});

test('immutable snapshot, least evidence, stable digests and fixed safe reasons',async()=>{
  const h=createRuleHost();
  const custom=rule({refs:['input'],measurements:['value'],evaluate:({evidence})=>{
    assert.deepEqual(Object.keys(evidence),['input']);
    assert.throws(()=>{evidence.input.x[0]=42;});
    return {...ok,measurements:{value:evidence.input.x[0]}};
  }});
  h.load([custom,rule({id:'demo.other'})]);
  custom.outcomes.OK.reason='PRIVATE';
  custom.refs.push('count');
  const input={x:[9],y:'PRIVATE'};
  const ref=start(h,{input,count:1});
  input.x[0]=0;
  const a=await h.verify(ref);
  assert.equal(a.checks[0].measurements.value,9);
  assert.equal(a.checks[0].criterion,'Positive count');
  assert.equal(a.checks[0].version,'1.0.0');
  assert.equal(a.checks[0].id,'demo.count');
  assert.equal(a.task,ref.task);
  assert.equal(a.run,ref.run);
  assert.equal(a.checks[0].evidence[0].ref,'input');
  assert.equal(a.status,'passed');
  assert.doesNotMatch(JSON.stringify(a),/PRIVATE/);
  assert.throws(()=>{a.checks[0].evidence[0].ref='other';});
  const b=await h.verify(start(h,{count:1,input:{y:'PRIVATE',x:[9]}}));
  for(const key of ['inputSha256','policySha256']) {
    assert.match(a[key],/^[0-9a-f]{64}$/);
    assert.equal(a[key],b[key]);
  }
  assert.deepEqual(a.checks,b.checks);
  const c=await h.verify(start(h,{count:0,input:{y:'PRIVATE',x:[9]}}));
  assert.notEqual(b.inputSha256,c.inputSha256);
  assert.deepEqual(b.checks[0],c.checks[0]);
  assert.notDeepEqual(b.checks[1],c.checks[1]);
  assert.notEqual(c.policySha256,createRuleHost().register(rule()).begin(task).policySha256);
});

test('known failure dominates unknown, missing evidence never invokes its rule',async()=>{
  let calls=0;
  const h=createRuleHost().load([rule(),rule({id:'demo.other',refs:['other'],evaluate(){calls++;return ok;}})]);
  for(const [count,status] of [[0,'failed'],[1,'unverified']]) {
    const report=await h.verify(start(h,{count}));
    assert.equal(report.status,status);
    assert.equal(report.checks[1].code,'SDK_MISSING');
    assert.equal(report.checks[1].evidence[0].sha256,null);
    assert.equal(h.canSubmit(report),false);
  }
  assert.equal((await h.verify(start(h,{count:1,other:null}))).ready,false);
  assert.equal(calls,0);
  assert.equal((await h.verify(start(h,{count:1,other:2}))).ready,true);
  assert.equal(calls,1);
});

test('exceptions, malformed status, unsupported output and non-finite readings fail closed',async()=>{
  for(const val of [true,null,{},'passed',{...ok,code:'LOW'},{...ok,code:'EXTRA'},{code:'OK'},
    {...ok,reason:'PRIVATE'},{...ok,measurements:{undeclared:1}},{...ok,measurements:{n:Infinity}},
    {...ok,measurements:{n:'PRIVATE'}},new Error('PRIVATE')]) {
    const h=createRuleHost().register(rule({measurements:['n'],evaluate:async()=>{
      if(val instanceof Error) throw val;
      return val;
    }}));
    const report=await h.verify(start(h));
    assert.equal(report.status,'unverified');
    assert.equal(report.checks[0].code,val instanceof Error?'SDK_ERROR':'SDK_INVALID');
    assert.doesNotMatch(JSON.stringify(report),/PRIVATE/);
    assert(!h.canSubmit(report));
  }
});

test('deadlines reject asynchronous and late synchronous pass, no late overwrite',async()=>{
  let signal,finish;
  const h=createRuleHost({timeoutMs:10}).register(rule({evaluate:args=>{
    signal=args.signal;
    return new Promise(resolve=>{finish=resolve;});
  }}));
  const a=await h.verify(start(h));
  assert.equal(a.checks[0].code,'SDK_TIMEOUT');
  assert(signal.aborted);
  finish(ok);
  await sleep(1);
  assert(!h.canSubmit(a));
  const blocked=createRuleHost({timeoutMs:5}).register(rule({evaluate(){
    const end=performance.now()+14;
    while(performance.now()<end) {}
    return ok;
  }}));
  assert.equal((await blocked.verify(start(blocked))).checks[0].code,'SDK_TIMEOUT');
});

test('task/run binding, sealed capture, read-only rechecks and receipt identity',async()=>{
  const h=createRuleHost().register(rule());
  const old=start(h);
  const report=await h.verify(old);
  assert(h.canSubmit(report));
  assert(!h.canSubmit(structuredClone(report)));
  assert(!h.canSubmit({...report,status:'passed',ready:true}));
  assert.equal(h.capture({...old,evidence:{count:0}}).code,'SDK_ALREADY_CAPTURED');
  const replay=await h.verify(old);
  assert.deepEqual(replay,report);
  assert(!h.canSubmit(report));
  const now=start(h,{count:0});
  assert(!h.canSubmit(replay));
  for(const bad of [old,{...now,task:'x'},{...now,ready:true},{...now,schemaVersion:2}]){
    assert.equal(h.capture({...bad,evidence:{count:1}}).code,'SDK_SCOPE');
    assert.equal((await h.verify(bad)).code,'SDK_SCOPE');
  }
  assert.equal((await h.verify(now)).status,'failed');
  assert(h.canSubmit(await h.verify(start(h,{count:2}))));
  assert.equal((await createRuleHost().register(rule()).verify(now)).code,'SDK_SCOPE');
});

test('new round or newer recheck supersedes pending results',async()=>{
  const h=createRuleHost().register(rule({evaluate:async args=>{
    if(args.evidence.count===1) await sleep(20);
    return args.evidence.count===0?{status:'failed',code:'LOW'}:ok;
  }}));
  const ref=start(h);
  const first=h.verify(ref);
  const second=h.verify(ref);
  assert.equal((await first).code,'SDK_SUPERSEDED');
  assert(h.canSubmit(await second));
  const pending=h.verify(ref);
  const latest=await h.verify(start(h,{count:0}));
  assert.equal((await pending).code,'SDK_SUPERSEDED');
  assert(!h.canSubmit(latest));
});
