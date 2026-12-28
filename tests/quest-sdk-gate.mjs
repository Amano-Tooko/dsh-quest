// Model-free integration. A trusted adapter is the only writer of the metric.
// Only the test harness can change this throwaway plan, adapter or evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {startSandbox,waitFor,ledgerOf,sleep} from './lib.mjs';

const installed=process.env.QUEST_SDK_ROOT;
const source=(pkg,relative)=>installed
  ? pathToFileURL(path.join(installed,'node_modules',pkg)).href
  : new URL(relative,import.meta.url).href;
const sdk=source('dsh-quest-verifier/sdk.js','../plugins/quest-verifier/sdk.js');
const rain=source('quest-example-daily-rainfall/index.js','../verifiers/daily-rainfall/index.js');
const sock=net.createServer();
await new Promise(resolve=>sock.listen(0,'127.0.0.1',resolve));
const {port}=sock.address();
await new Promise(resolve=>sock.close(resolve));
const s=await startSandbox({name:'sdk-'+randomUUID(),port,
  extraConfig:{runGate:{enabled:false},updateCheck:false,sweepSeconds:3600}});
try {
  const workspace=s.ws.ws;
  const post=async(route,body)=>{
    const r=await s.api('POST','/api/'+route+'?ws='+encodeURIComponent(workspace),body);
    assert.equal(r.status,200);
    return r.json;
  };
  const row=async id=>(await s.status(workspace)).find(r=>r.id===id);
  const jobs=()=>ledgerOf(s.home,workspace).filter(e=>e.t==='node.dispatched' && e.node==='report').length;
  const out=path.join(workspace,'delivered.txt');
  fs.writeFileSync(path.join(workspace,'report.cjs'),"require('fs').appendFileSync('delivered.txt','x'); console.log('REPORT_OK')");
  fs.writeFileSync(path.join(workspace,'gate.mjs'),`
    import fs from 'node:fs';
    import {createRuleHost} from ${JSON.stringify(sdk)};
    import {rules} from ${JSON.stringify(rain)};
    const host=createRuleHost().load(rules);
    const task={schemaVersion:1,task:'daily-rain'};
    const ref={...task,run:host.begin(task).run};
    const evidence=JSON.parse(fs.readFileSync('synthetic.json','utf8'));
    if(host.capture({...ref,evidence}).status!=='captured') throw Error('capture');
    const first=await host.verify(ref);
    const report=await host.verify(ref);
    if(JSON.stringify(first)!==JSON.stringify(report) || host.canSubmit(first)) throw Error('recheck');
    fs.writeFileSync('receipt.json',JSON.stringify(report));
    if(host.canSubmit(report)) console.log('quality=1');
    else if(report.status==='failed') console.log('quality=0');
    else console.log('NEEDS_REVIEW');
  `);
  await post('strict/plan',{markdown:['workspace: '+workspace,'---node: check---','command: node gate.mjs',
    'expect_minutes: 1','strict_success: true','success: quality >= 1',
    '---node: report---','after: check','command: node report.cjs','success: REPORT_OK','expect_minutes: 1'].join('\n')});
  const runs=new Set(), jobIds=new Set();
  const days=Array.from({length:1826},(_,i)=>[new Date(Date.UTC(2021,0,i+1)).toISOString().slice(0,10),1]);
  for(const [missing,unit,status] of [[92,'mm','failed'],[0,null,'unverified'],[0,'cm','failed'],
      [92,null,'failed'],[91,'mm','passed']]){
    fs.writeFileSync(path.join(workspace,'synthetic.json'),JSON.stringify({rows:days.slice(missing),metadata:unit?{unit}:{}}));
    const {jobId}=await post('dispatch',{node:'check'});
    assert(jobId && !jobIds.has(jobId));
    jobIds.add(jobId);
    assert(await waitFor(async()=>{
      const r=await row('check');
      return r?.jobId===jobId && ['completed','failed'].includes(r.status);
    },12000,100));
    const check=await row('check'), pass=status==='passed';
    assert.equal(check.exitCode,0);
    assert.equal(check.status,pass?'completed':'failed');
    const receipt=JSON.parse(fs.readFileSync(path.join(workspace,'receipt.json'),'utf8'));
    assert.equal(receipt.status,status);
    assert.equal(receipt.ready,pass);
    assert(!runs.has(receipt.run));
    runs.add(receipt.run);
    if(!pass) assert(check.via.startsWith(status==='failed'?'strict-unmet':'strict-unverified'),check.via);
    assert(await waitFor(async()=>(await row('report'))?.status===(pass?'completed':'frozen'),12000,100));
    await sleep(200);
    assert.equal(jobs(),Number(pass));
    if(!pass){
      assert.equal((await row('report')).jobId,undefined);
      assert(!fs.existsSync(out));
    } else assert.equal(fs.readFileSync(out,'utf8'),'x');
    console.log({missing,unit,status,exit:check.exitCode,via:check.via,reportJobs:jobs()});
  }
  assert.equal(jobIds.size,5);
  console.log('PASS Quest SDK gate, five runs, two checks each, one downstream dispatch');
} finally {s.stop();}
