import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const { apply } = await import(process.env.QUEST_VERIFIER_PACKAGE
  ? pathToFileURL(path.join(process.env.QUEST_VERIFIER_PACKAGE,'index.js'))
  : '../plugins/quest-verifier/index.js');

const task='tab123', metrics=['val_loss < 0.1'];
const passed='passed',failed='failed',skipped='skipped';
const states=v=>v.report.checks.map(c=>c.state);
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()),'quest-verify-'));
  const root=path.join(dir,'测试 lab');
  fs.mkdirSync(root);
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const agent=(id,cwd=root)=>({id,session:{id,header:{id,cwd}}});
  const exec={agent:agent('lab')};
  let tool;
  apply({
    tools:{register:v=>{assert.equal(v.name,'quest_verify');assert.ok(!tool);tool=v;}},
    sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.header.cwd})},
  });
  const call=(args,ctx=exec)=>tool.execute(args,ctx);
  const begin=async (args={metrics},ctx=exec)=>{
    const {run,folder}=await call({action:'begin',task,...args},ctx);
    assert.match(folder,/^quest-evidence\/[0-9a-f]{32}$/);
    const runDir=path.join(root,folder);
    assert.equal(fs.existsSync(runDir),false);
    const check=(overrides={},as=ctx)=>call({action:'check',task:args.task??task,run,...overrides},as);
    const write=(name,value)=>{
      fs.mkdirSync(runDir,{recursive:true});
      const file=path.join(runDir,name);
      fs.writeFileSync(file,value);
      return file;
    };
    return {runDir,check,write};
  };
  return {root,dir,agent,call,begin};
}

test('closed contract, no command, workspace, free-form text or outcome override',async t=>{
  const {call,root}=fixture(t);
  for(const args of [
    {},{artifact:'result.json'},{tests:false},{tests:'true'},{metrics:[]},{metrics:['ok']},
    {metrics:['loss <= NaN']},{metrics:['loss < 1e999']},{metrics:['loss < 0.1','fake']},
    {metrics:Array(7).fill('x < 1')},{metrics,ws:root},{metrics,command:'echo'},{metrics,passed:true},
    {metrics,exitCode:0},{metrics,task:'Other'},{tests:['smoke'],metrics:null},{tests:true},
    {tests:[]},{tests:['x','x']},{tests:['file.cjs']},{tests:['../smoke']},
    ...['..','../x.json','x/y.json','x\\y.txt','file.json:ads','CON.txt','.env','x.log','a*.txt','/a.csv']
      .map(artifact=>({metrics,artifact})),
  ]) assert.ok((await call({action:'begin',task,...args})).error);
  assert.deepEqual(fs.readdirSync(root),[]);
});

test('zero exit with no evidence, missing output, retry, idempotence and redaction',async t=>{
  const {root,begin}=fixture(t);
  const spec={artifact:'out.csv',metrics};
  const old=await begin(spec);
  const child=spawnSync(process.execPath,['-e','console.log("PROCESS_DONE")'],{cwd:root,windowsHide:true});
  assert.equal(child.status,0);
  assert.deepEqual(states(await old.check()),[failed,skipped]);
  old.write('metrics.log','SECRET_SENTINEL '+root+'\nval_loss=0.04');
  assert.deepEqual(states(await old.check()),[failed,passed]);
  old.write('out.csv','');
  assert.equal((await old.check()).ready,false);
  const retry=await begin(spec);
  assert.equal((await old.check()).ready,false);
  assert.deepEqual(states(await retry.check()),[failed,skipped]);
  const file=retry.write('out.csv','data');
  retry.write('metrics.log','SECRET_SENTINEL '+root+'\nval_loss=0.04');
  const oldTime=new Date(Date.now()-3600_000);
  fs.utimesSync(file,oldTime,oldTime);
  assert.deepEqual(states(await retry.check()),[skipped,passed]);
  fs.writeFileSync(file,'fresh');
  const before=fs.statSync(file);
  const result=await retry.check();
  assert.ok(result.ready);
  assert.deepEqual(await retry.check(),result);
  assert.equal(before.mtimeMs,fs.statSync(file).mtimeMs);
  assert.deepEqual(fs.readdirSync(retry.runDir).sort(),['metrics.log','out.csv']);
  assert.ok(!JSON.stringify(result).includes('SECRET_SENTINEL'));
  assert.ok(!JSON.stringify(result).includes(path.basename(root)));
  fs.unlinkSync(file);
  assert.equal((await retry.check()).ready,false);
});

test('exact latest metric, malformed, nonfinite, threshold, prefixes and mixed claims',async t=>{
  const {begin}=fixture(t);
  const {write,check}=await begin();
  for(const [log,state] of [
    ['INFO: val_loss=4e-2',passed],['val_loss=0.1',failed],['val_loss=0.23',failed],
    ['loss=0.04',skipped],['prev.val_loss=0.04',skipped],['val_loss=0.04\nINFO: val_loss=0.23',failed],
    ['val_loss=0.04\nvalidation: val_loss=NaN',skipped],['val_loss=0.04\nINFO: val_loss=',skipped],
    ...['1e-999','Infinity','1e999','0.001x','0,04'].map(x=>['val_loss=.03\nval_loss='+x,skipped]),
    ['VAL_LOSS=0.04',passed],['val_loss=0.1\nval_loss=0.09',passed],
    ['val_loss=0.04\nINFO:val_loss=NaN',skipped],['val_loss=0.04\nphase:eval:val_loss=0.23',failed],
    ['val_loss='+'0'.repeat(100)+'x',skipped],
  ]){
    write('metrics.log',log);
    const v=await check();
    assert.deepEqual(states(v),[state],log+' '+v.evidence[0].reason);
  }
  const multi=await begin({metrics:[...metrics,'accuracy >= 0.90']});
  multi.write('metrics.log','val_loss=0.04');
  assert.deepEqual(states(await multi.check()),[passed,skipped]);
  multi.write('metrics.log','accuracy=0.94 val_loss=0.04\nfinal: accuracy=0.53 val_loss=0.04');
  assert.deepEqual(states(await multi.check()),[passed,failed]);
  multi.write('metrics.log','final: accuracy=0.90 val_loss=0.04');
  assert.ok((await multi.check()).ready);
});

test('actual Node TAP reporting, no partial or silently skipped test success',async t=>{
  const {root,begin}=fixture(t);
  const {write,check}=await begin({tests:['a','b']});
  for(const [script,expected] of [
    ["test('a',()=>{});test('b',()=>{})",passed],
    ["test('a',()=>{})",skipped],
    ["console.log('PASSED')",skipped],
    ["test('a',()=>{throw Error('SECRET_SENTINEL')})",failed],
    ["test.skip('a',()=>{})",skipped],
    ["test.todo('a')",skipped],
  ]){
    fs.writeFileSync(path.join(root,'sample.cjs'),"const test=require('node:test');"+script);
    const env={...process.env};
    delete env.NODE_TEST_CONTEXT;
    const r=spawnSync(process.execPath,['--test','--test-reporter=tap','sample.cjs'],{cwd:root,env,windowsHide:true});
    assert.equal(r.status,expected===failed?1:0);
    write('tests.tap',r.stdout);
    const v=await check();
    assert.deepEqual(states(v),[expected],v.evidence[0].reason);
    assert.doesNotMatch(JSON.stringify(v),/SECRET_SENTINEL|sample\.cjs/);
  }
  for(const data of ['passed','# pass 1','TAP version 13\nok 1 - example\n','',Buffer.alloc(262145),Buffer.from([255])]){
    write('tests.tap',data);
    assert.deepEqual(states(await check()),[skipped]);
  }
});

test('stale run, task, agent, remote host and changed cwd fail closed',async t=>{
  const {begin,agent,dir}=fixture(t);
  const {check,write}=await begin();
  write('metrics.log','val_loss=.04');
  assert.ok((await check()).ready);
  for(const override of [{task:'t12345'},{run:'../log'},{metrics:['x < 1']},{tests:false}])
    assert.ok((await check(override)).error);
  for(const ctx of [{},{agent:agent('other')},{agent:{...agent('other'),session:agent('lab').session}}])
    assert.ok((await check({},ctx)).error);
  assert.ok((await check()).ready);
  assert.ok((await check({},{agent:agent('lab',dir)})).error);
  assert.ok((await check()).error);
  const next=await begin();
  assert.ok((await next.check({},{agent:agent('lab'),host:{id:'elsewhere'}})).error);
  const later=await begin();
  const now=Date.now();
  t.mock.method(Date,'now',()=>now+3601_000);
  assert.ok((await later.check()).error);
});

test('independent sessions, policy mismatch, changed identity and plugin restart',async t=>{
  const {root,agent,begin}=fixture(t);
  const a=await begin();
  const b=await begin({metrics},{agent:agent('peer')});
  a.write('metrics.log','val_loss=.04');
  b.write('metrics.log','val_loss=.23');
  assert.ok((await a.check()).ready);
  assert.deepEqual(states(await b.check()),[failed]);
  const mismatch=agent('lab');
  mismatch.session.header.id='peer';
  assert.ok((await a.check({},{agent:mismatch})).error);
  assert.ok((await a.check()).error);
  assert.deepEqual(states(await b.check()),[failed]);
  let tool;
  const policy={sessionId:'peer',workspaceRoot:root};
  apply({tools:{register:v=>{tool=v;}},sandboxPolicy:{resolve:()=>policy}});
  const exec={agent:agent('peer')};
  const check={action:'check',task,run:path.basename(b.runDir)};
  assert.ok((await tool.execute(check,exec)).error);
  const attempt=await tool.execute({action:'begin',task,metrics},exec);
  assert.ok(attempt.run);
  policy.workspaceRoot=path.dirname(root);
  assert.ok((await tool.execute({...check,run:attempt.run},exec)).error);
  policy.workspaceRoot=root;
  assert.ok((await tool.execute({...check,run:attempt.run},exec)).error);
});

test('reject directory links, hard links and oversized or malformed evidence',async t=>{
  const {dir,root,begin,call}=fixture(t);
  const f=await begin();
  const outside=path.join(dir,'metrics.log');
  fs.writeFileSync(outside,'val_loss=.04');
  fs.mkdirSync(f.runDir,{recursive:true});
  fs.linkSync(outside,path.join(f.runDir,'metrics.log'));
  assert.deepEqual(states(await f.check()),[skipped]);
  const other=path.join(dir,'other');
  fs.mkdirSync(other);
  const g=await begin();
  fs.symlinkSync(other,g.runDir,'junction');
  fs.writeFileSync(path.join(other,'metrics.log'),'val_loss=.04');
  assert.deepEqual(states(await g.check()),[skipped]);
  fs.renameSync(path.join(root,'quest-evidence'),path.join(root,'prior'));
  fs.symlinkSync(other,path.join(root,'quest-evidence'),'junction');
  assert.ok((await call({action:'begin',task,metrics})).error);
});

const upstream=process.env.DSH_GO_ROOT;
test('upstream Hive fixture: hold, ask, recover, hand off, unlock, and prove native done is advisory',
  {skip:!upstream}, async t=>{
  const load=s=>import(pathToFileURL(path.join(upstream,'runtime',s)));
  const {stage,idOf}=await load('tests/fixtures/room-stage.mjs');
  const {PEER_TOOLS}=await load('bridge/dsh-go-bridge/lib/agents/peer-tools.js');
  const {taskReport}=await load('bridge/dsh-go-bridge/lib/agents/room-view.js');
  const def=PEER_TOOLS.find(k=>k.name==='work').inputSchema.properties;
  assert.deepEqual(def.report.properties.checks.items.properties.state.enum,[passed,failed,skipped]);
  const a=await stage(t,['dsh'],()=> 'ok');
  const key=await a.open('dsh');
  const work=args=>a.peers.call(key,'work',args);
  const view=await work({title:'verification',add:[{title:'solve'},{title:'publish',needs:['solve']},{title:'control'}]});
  const room=/room\/(\w+)/.exec(view)[1], id=idOf(view,'solve');
  const board=()=>a.room(room).board();
  await work({take:id});
  const {begin}=fixture(t);
  const spec={task:id,artifact:'out.csv',metrics};
  const bad=await begin(spec);
  const missing=await bad.check();
  assert.deepEqual(taskReport(missing.report,'format only',4000),missing.report);
  assert.deepEqual(states(missing),[failed,skipped]);
  assert.throws(()=>taskReport(missing.report,undefined,4000),/needs/);
  await work({ask:'Output missing. Rebuild?',options:['Rebuild','Wait']});
  assert.equal(board().get(id).state,'need');
  assert.match(await work({}),/"publish": free after /);
  await a.rooms.answer({room,task:id,text:'Rebuild'});
  await a.settle();
  const repaired=await begin(spec);
  repaired.write('out.csv','data');
  repaired.write('metrics.log','val_loss=0.04');
  const good=await repaired.check();
  assert.equal(good.ready,true);
  assert.deepEqual(taskReport(good.report,'Rebuilt',4000),good.report);
  const done=await work({done:'Rebuilt',report:good.report});
  assert.match(done,/"publish": free$/m);
  assert.deepEqual(board().get(id).report,good.report);
  // Negative control only: upstream does NOT reject a member ignoring the gate.
  const control=idOf(view,'control');
  await work({take:control});
  await work({done:'Negative control',report:missing.report});
  assert.equal(board().get(control).state,'done');
});
