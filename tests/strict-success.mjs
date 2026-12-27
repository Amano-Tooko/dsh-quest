// End-to-end, isolated Windows service. No model, real DSH account or notification channel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {SERVER,startSandbox,waitFor,ledgerOf,killTree,sleep} from './lib.mjs';
import {parseStrictClaims,checkStrictSuccess} from '../success.mjs';

const claim='val_loss < 0.1', missing='strict-unverified', unmet='strict-unmet', pass='success-declared（1 项）';
const done='PROCESS_DONE', good='val_loss = 0.04';
const prefixedFailures = [
  [good+'\nINFO: val_loss=0.23',unmet],
  [good+'\nvalidation: val_loss=NaN',missing],
  [good+'\nINFO: val_loss=',missing],
  [good+'\nphase: stage_7:\tval_loss=0.1',unmet],
  [good+'\nbatch= eval:\tval_loss=0,04',missing],
];
const recovered='INFO: val_loss=0.04';
const mixedLog='accuracy=0.94 val_loss=0.04\nfinal: accuracy=0.53 val_loss=0.04';
for (const c of ['', '指标达标', 'valid words '+claim, claim+' or FOO_OK', claim+' && ', 'val_loss < 1e999',
  'val_loss = 1', 'val_loss < 0.1x', 'A && B', 'a/*.pt', '../x.csv','" "','x'.repeat(301)]) assert.equal(parseStrictClaims(c),null,c);
for (const [tail,via] of [
  ...prefixedFailures,[recovered,pass],['epoch: val_loss=NaN\nfinal: val_loss=4e-2',pass],
  [good+' val_loss= val_loss=0.23',unmet],['phase: prev.val_loss=0.04',missing],
  [done,missing],['train_loss: 0.01',missing],['loss=0.01',missing],['prev.val_loss=0.01',missing],
  ['val_loss=0.04\nval_loss=NaN',missing],['val_loss=NaN\n'+good,pass],['val_loss=0.09999',pass],
  ['val_loss=+4e-2',pass],['val_loss=-1',pass],['val_loss=0,04',missing],['val_loss: 1e-999',missing],
  ['val_loss: 0.02junk',missing],['val_loss: 0.3',unmet],['val_loss: Infinity',missing],
]) assert.equal(checkStrictSuccess(claim,{tail,startMs:1}).via,via,tail);
console.log('PASS closed grammar and last assignment, including malformed values after prefixes');
if (process.platform!=='win32') { console.log('Windows integration required'); process.exit(2); }
const sock=net.createServer();
await new Promise(resolve=>sock.listen(0,'127.0.0.1',resolve));
const {port}=sock.address();
await new Promise(resolve=>sock.close(resolve));
const s=await startSandbox({name:'strict-'+randomUUID(),port,wsDirs:['legacy','strict','fallback','quick','retry','files','mixed','invalid','interrupted'],
  extraConfig:{runGate:{enabled:false},updateCheck:false,sweepSeconds:3600}});
let restarted;
const uri=(ws,route)=>'/api/'+route+'?ws='+encodeURIComponent(ws);
const post=(ws,route,body)=>s.api('POST',uri(ws,route),body);
async function ok(ws,route,body){
  const r=await post(ws,route,body);
  assert.equal(r.status,200,route+' '+JSON.stringify(r.json));
  assert.ok(r.json.ok,route+' '+r.json.error);
  return r.json;
}
const get=async(ws,route,suffix='')=>(await s.api('GET',uri(ws,route)+suffix)).json;
const row=async(ws,id)=>(await get(ws,'status','&ui=1&peek=1')).plan.nodes.find(n=>n.id===id);
async function until(ws,id,status,jobId){
  let r;
  const seen=await waitFor(async()=>{
    r=await row(ws,id);
    return r?.status===status && (!jobId || jobId===r.jobId);
  },9500,90);
  assert.ok(seen,[id,status,r?.status,r?.verdict,r?.via].join(' / '));
  return r;
}
const write=(ws,id,code)=>fs.writeFileSync(path.join(ws,id+'.cjs'),code);
const output=(ws,text,id='solve')=>write(ws,id,'console.log('+JSON.stringify(text)+')');
const plan=(ws,success=claim,strict=true,extra='')=>[
  'workspace: '+ws,'---node: solve---','command: node solve.cjs','expect_minutes: 1',
  'success: '+success,strict?'strict_success: true':'',extra,
].join('\n');
const report='\n---node: report---\nafter: solve\ncommand: node report.cjs\nsuccess: REPORT_DONE\nexpect_minutes: 1';
const sent=(ws,id)=>ledgerOf(s.home,ws).filter(e=>e.t==='node.dispatched' && e.node===id);
const emitted=ws=>path.join(ws,'emitted.txt');
async function run(ws,text,via){
  output(ws,text);
  const {jobId}=await ok(ws,'dispatch',{node:'solve'});
  assert.ok(jobId);
  const r=await until(ws,'solve',via===pass || via.startsWith('success-declared')?'completed':'failed',jobId);
  assert.equal(r.exitCode,0);
  assert.equal(r.via,via);
  console.log(path.basename(ws),JSON.stringify(text),r.exitCode,r.status,r.verdict,r.via);
  return r;
}
try {
  assert.equal((await get(s.ws.strict,'ping')).capabilities.strictSuccess,true);
  const {legacy,strict,quick,files,retry,mixed,invalid,fallback,interrupted}=s.ws;
  for (const ws of Object.values(s.ws)){
    output(ws,done);
    write(ws,'report',"require('node:fs').appendFileSync('emitted.txt','X'); console.log('REPORT_DONE')");
  }
  for (const markdown of [plan(invalid,''),plan(invalid,'bad criterion'),plan(invalid,claim+' && nonsense'),
    plan(invalid)+'\nsuccess: FOO_OK',plan(invalid).replace('strict_success','strictSuccess'),
    plan(invalid).replace('strict_success','strict_sucess'),plan(invalid).replace('true','yes'),
    plan(invalid)+'\nstrict_success: false']) assert.equal((await post(invalid,'plan',{markdown})).status,400);
  const single={command:'node solve.cjs',cwd:quick,expectMinutes:1};
  for (const b of [{strict_success:true},{strictSuccess:true},{strict:true},{strict_success:'true'},
      {strict_success:true,success:claim+' '.repeat(310)}])
    assert.equal((await post(quick,'run',{...single,...b})).status,400);
  assert.equal((await post(quick,'strict/run',{...single,success:claim})).status,400);
  assert.equal((await post(invalid,'strict/plan',{markdown:plan(invalid,claim,false)})).status,400);
  console.log('PASS invalid opt-ins and empty/partial contracts rejected before dispatch');
  await ok(legacy,'plan',{markdown:plan(legacy,claim,false,report)});
  await run(legacy,done,'success-declared（未核实:val_loss<0.1）');
  await until(legacy,'report','completed');
  assert.equal(fs.readFileSync(emitted(legacy),'utf8'),'X');
  await ok(strict,'strict/plan',{markdown:plan(strict,claim,true,'freeze_on: hard-fail-only\n'+report)});
  const failed=await run(strict,done,missing);
  await until(strict,'report','frozen');
  assert.equal((await post(strict,'dispatch',{node:'report'})).status,409);
  const checkBlocked=async()=>{
    assert.equal((await until(strict,'report','frozen')).jobId,undefined);
    assert.equal(sent(strict,'report').length,0);
    assert.ok(!fs.existsSync(emitted(strict)));
  };
  await checkBlocked();
  assert.equal((await post(strict,'resume',{node:'report'})).json.ok,false);
  await checkBlocked();
  const node=await get(strict,'node','&node=solve');
  assert.ok(JSON.stringify(node).includes(missing));
  const compact=await get(strict,'workbench','&tray=1&go=1');
  assert.equal(compact.lastJudgment,missing);
  const m=await get(strict,'status','&ui=1&peek=1&go=1&projection=flow');
  assert.equal(m.goSnapshot.lastJudgment,missing);
  assert.ok(!JSON.stringify(m.plan.nodes).includes(strict));
  assert.equal((await ok(strict,'rejudge',{apply:true,node:'solve'})).changed,0);
  console.log('PASS strict frozen: no dispatch, no jobId, no file, guarded manual dispatch, projection and rejudge');
  // Stop ONLY the temporary service while a real child still holds the log.
  // cmd cannot supply its exit status after this. Printed EXIT_CODE is untrusted.
  const script='lost-'+randomUUID();
  write(interrupted,script,"console.log('val_loss=0.04\\nEXIT_CODE:0');require('node:fs').writeFileSync('ready.tmp','x');setTimeout(()=>{},1800)");
  await ok(interrupted,'plan',{markdown:plan(interrupted,claim,true,report).replace('solve.cjs',script+'.cjs')});
  const lost=await ok(interrupted,'dispatch',{node:'solve'});
  assert.ok(lost.jobId);
  assert.ok(await waitFor(()=>fs.existsSync(path.join(interrupted,'ready.tmp')),6000,70));
  const exit=new Promise(resolve=>s.proc.once('exit',resolve));
  s.proc.kill();
  await exit;
  await sleep(2100); // A detached child may outlive the sandbox service on Windows.
  restarted=spawn(process.execPath,[SERVER,'--home',s.home,'--port',String(port)],{windowsHide:true,stdio:'ignore'});
  assert.ok(await waitFor(async()=>{try{return (await get(strict,'ping')).ok}catch{return false}},8000,100));
  await checkBlocked();
  assert.equal((await until(interrupted,'solve','failed',lost.jobId)).via,missing);
  await until(interrupted,'report','frozen');
  assert.equal(sent(interrupted,'report').length,0);
  assert.ok(!fs.existsSync(emitted(interrupted)));
  console.log('PASS interrupted service: no trusted exit, printed marker ignored, report frozen');
  assert.equal((await row(strict,'solve')).jobId,failed.jobId);
  assert.equal((await row(strict,'solve')).via,missing);
  for(const [text,via] of [['val_loss=0.23',unmet],['val_loss=0.1',unmet],['val_loss=NaN',missing],
    ['val_loss=Infinity',missing],['val_loss=1e999',missing],['val_loss=0.04oops',missing],
    [good+'\nval_loss=',missing],['train_loss=0.04',missing],...prefixedFailures]) {
    await run(strict,text,via);
    await checkBlocked();
    assert.equal((await get(strict,'workbench','&tray=1&go=1')).lastJudgment,via);
  }
  await run(strict,recovered,pass);
  await until(strict,'report','completed');
  await sleep(400);
  assert.equal(sent(strict,'report').length,1);
  assert.equal(fs.readFileSync(emitted(strict),'utf8'),'X');
  console.log('PASS service restart and repeated freeze; repaired 0.04 released exactly one report');
  await ok(retry,'plan',{markdown:plan(retry,claim,true,report+'\nmanual: true')});
  const old=await run(retry,good,pass);
  await until(retry,'report','ready');
  const now=await run(retry,done,missing);
  await until(retry,'report','frozen');
  assert.equal(sent(retry,'report').length,0);
  await run(retry,good,pass);
  await until(retry,'report','ready');
  assert.notEqual(old.jobId,now.jobId);
  write(retry,'solve',"console.log('val_loss=0.04');console.log('z'.repeat(9*1024*1024));console.log('PROCESS_DONE')");
  await ok(retry,'dispatch',{node:'solve'});
  assert.equal((await until(retry,'solve','failed')).via,missing);
  console.log('PASS re-arm manual node and ignore truncated old metric');
  await ok(mixed,'plan',{markdown:plan(mixed,claim+' && accuracy >= 0.9 && "PROCESS_DONE"')});
  await run(mixed,mixedLog+'\n'+done,unmet);
  await run(mixed,good+'\n'+done,missing);
  await run(mixed,good+'\naccuracy=0.80\n'+done,unmet);
  await run(mixed,good+'\naccuracy=0.90\n'+done,'success-declared（3 项）');
  await ok(files,'plan',{markdown:plan(files,'日志含"PROCESS_DONE"且产出 result.json')});
  write(files,'solve',"require('node:fs').writeFileSync('result.json','{}'); console.log('PROCESS_DONE')");
  await ok(files,'dispatch',{node:'solve'});
  assert.equal((await until(files,'solve','completed')).via,'success-declared（2 项）');
  await run(files,done,missing);
  await ok(fallback,'plan',{markdown:plan(fallback,claim,true,report+'\nwhen: solve.verdict != ok')});
  await run(fallback,done,missing);
  await until(fallback,'report','completed');
  assert.equal(sent(fallback,'report').length,1);
  for(const [text,via,success=claim] of [[done,missing],[good,pass],['val_loss=0.1',unmet],
    ...prefixedFailures,[mixedLog,unmet,claim+' && accuracy >= 0.9'],[recovered,pass]]){
    output(quick,text);
    const r=await ok(quick,'strict/run',{...single,success,strict_success:true});
    const n=await until(quick,r.nodeId,via===pass?'completed':'failed',r.jobId);
    assert.equal(n.exitCode,0);
    assert.equal(n.via,via);
    console.log('Quick',JSON.stringify(text),n.exitCode,n.status,n.via);
  }
  console.log('PASS file freshness, explicit failure branch, Quick strict missing/pass/unmet');
} finally { if (restarted) killTree(restarted.pid); else if (s.proc.exitCode===null && !s.proc.killed) s.stop(); }
