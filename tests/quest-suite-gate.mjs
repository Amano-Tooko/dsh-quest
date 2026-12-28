// Trusted synthetic adapter. Only its own fixed verifier writes the gate metric.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {startSandbox,waitFor,ledgerOf,sleep} from './lib.mjs';
import {key,prepare,capture,modes} from '../plugins/quest-verifier/test/fixture.mjs';
import {pathToFileURL} from 'node:url';
const url=process.env.QUEST_VERIFIER_PACKAGE ?
  pathToFileURL(path.join(process.env.QUEST_VERIFIER_PACKAGE,'core.js')) : new URL('../plugins/quest-verifier/core.js',import.meta.url);
const {createVerifier}=await import(url);
const {registerSuite,recordSuite}=await import(new URL('suite.js',url));
const sock=net.createServer();
await new Promise(resolve=>sock.listen(0,'127.0.0.1',resolve));
const {port}=sock.address();
await new Promise(resolve=>sock.close(resolve));
const s=await startSandbox({name:'suite-'+randomUUID(),port,extraConfig:{runGate:{enabled:false},updateCheck:false,sweepSeconds:3600}});
try {
  const workspace=s.ws.ws, stateDir=path.join(s.home,'trusted');
  fs.mkdirSync(stateDir);
  const opts={workspace,stateDir};
  const post=async(route,body)=>{
    const r=await s.api('POST','/api/'+route+'?ws='+encodeURIComponent(workspace),body);
    assert.equal(r.status,200);
    return r.json;
  };
  const row=async id=>(await s.status(workspace)).find(r=>r.id===id);
  const jobs=()=>ledgerOf(s.home,workspace).filter(e=>e.t==='node.dispatched' && e.node==='report').length;
  const out=path.join(workspace,'delivered.txt');
  prepare(workspace,'original');
  const registration=registerSuite(opts,{...key,suite:'tests',...capture(workspace)});
  assert.equal(registration.failed,3);
  const {baseline}=registration;
  fs.writeFileSync(path.join(workspace,'report.cjs'),"require('fs').appendFileSync('delivered.txt','x'); console.log('REPORT_OK')");
  await post('strict/plan',{markdown:['workspace: '+workspace,'---node: check---','command: node gate.mjs',
    'expect_minutes: 1','strict_success: true','success: suite_verified >= 1',
    '---node: report---','after: check','command: node report.cjs','success: REPORT_OK','expect_minutes: 1'].join('\n')});
  for(const mode of modes){
    prepare(workspace,mode);
    const b=await createVerifier(opts).begin({...key,baseline});
    const req={...key,run:b.run};
    const record=recordSuite(opts,{...req,baseline,...capture(workspace)});
    assert.equal(record.status,'recorded');
    // Fixed wrapper in this disposable lab. No output from the producer is relayed.
    fs.writeFileSync(path.join(workspace,'gate.mjs'),[
      'import {createVerifier} from '+JSON.stringify(url.href),
      'const value=await createVerifier('+JSON.stringify(opts)+').verify('+JSON.stringify(req)+')',
      'if(value.status==="passed" && value.ready===true) console.log("suite_verified=1")',
      'else if(value.status==="failed") console.log("suite_verified=0")',
      'else console.log("NEEDS_REVIEW")'
    ].join('\n'));
    const {jobId}=await post('dispatch',{node:'check'});
    assert(jobId);
    assert(await waitFor(async()=>{
      const r=await row('check');
      return r?.jobId===jobId && ['completed','failed'].includes(r.status);
    },12000,100));
    const check=await row('check'), pass=mode==='fixed';
    assert.equal(check.exitCode,0);
    assert.equal(check.status,pass?'completed':'failed');
    assert(await waitFor(async()=>(await row('report'))?.status===(pass?'completed':'frozen'),12000,100));
    await sleep(120);
    assert.equal(jobs(),Number(pass));
    if(!pass){
      assert.equal((await row('report')).jobId,undefined);
      assert(!fs.existsSync(out));
    } else assert.equal(fs.readFileSync(out,'utf8'),'x');
    console.log(mode,check.via,'reportJobs='+jobs());
  }
} finally {s.stop();}
