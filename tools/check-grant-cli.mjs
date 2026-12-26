// Optional offline check. Exercise the installed Codex executable with a local
// Responses fixture, including the actual worker arguments, schema and JSONL.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { runCodexWorker } from '../lib/codex-worker.mjs';

const home = fs.mkdtempSync(path.join(os.tmpdir(),'quest-offline-cli-'));
const ws = path.join(home,'workspace');
fs.mkdirSync(ws);
fs.mkdirSync(path.join(home,'logs'));
const output = path.join(ws,'example.txt');
fs.writeFileSync(output,'before');
let calls = 0, sawSchema = false;
const api = http.createServer(async(req,res)=>{
  let body = '';
  for await (const chunk of req) body += chunk;
  if (!req.url.endsWith('/responses')) return res.writeHead(404).end();
  const id = 'resp_'+(++calls);
  sawSchema = JSON.parse(body).text?.format?.schema?.required?.includes('edits');
  const report = {outcome:'completed',summary:'Text replacement prepared',evidence:['Exact anchor supplied'],
    remaining:[],edits:[{path:'example.txt',before:'before',after:'verified'}]};
  const item = {type:'message',id:'msg_1',role:'assistant',content:[{type:'output_text',text:JSON.stringify(report)}]};
  res.writeHead(200,{'content-type':'text/event-stream'});
  const send = ev=>res.write('data: '+JSON.stringify(ev)+'\n\n');
  send({type:'response.created',response:{id}});
  send({type:'response.output_item.done',output_index:0,item});
  send({type:'response.completed',response:{id,status:'completed',output:[item],
    usage:{input_tokens:1,output_tokens:1,total_tokens:2}}});
  res.end();
});
api.listen(0,'127.0.0.1');
await once(api,'listening');
const events = [], activeJobs = new Map(), original = process.cwd();
try {
  // Do not use any personal login or real provider. Only this test process changes.
  for (const k of Object.keys(process.env)) if (!/^(path|systemroot|comspec|pathext|windir|tmp|temp|tmpdir)$/i.test(k)) delete process.env[k];
  Object.assign(process.env,{CODEX_HOME:home,USERPROFILE:home,HOME:home,NO_PROXY:'localhost,127.0.0.1',
    HTTPS_PROXY:'http://127.0.0.1:1',HTTP_PROXY:'http://127.0.0.1:1'});
  process.chdir(home);
  const command = ['codex','-c','model_provider="fixture"','-c','model_providers.fixture.name="fixture"',
    '-c','model_providers.fixture.wire_api="responses"','-c','model_providers.fixture.base_url="http://127.0.0.1:'+api.address().port+'/v1"'];
  const body = {title:'Local fixture',handoff:'Replace before with verified in example.txt using edits',
    sandbox:'scoped-write',verification:'parent',writePaths:['example.txt'],requestId:randomUUID(),dispatchedBy:'codex:'+randomUUID(),deadlineMinutes:1};
  const submitted = runCodexWorker({ws,wsKey:'test',dir:home,body,config:{allowScopedWrite:true,command},
    append:(_,e)=>events.push(e),activeJobs,kill:job=>job.child.kill(),
    authorize:paths=>assert.deepEqual(paths,[output]),reply:(code,result)=>({code,result})});
  assert.equal(submitted.code,200,JSON.stringify(submitted));
  const child = [...activeJobs.values()][0].child;
  await once(child,'close');
  assert.equal(calls,1,JSON.stringify(events.map(e=>e.detail || e.t)));
  assert.equal(sawSchema,true);
  assert.equal(events.at(-1)?.t,'node.completed',JSON.stringify(events.map(e=>e.detail || e.t)));
  assert.equal(events.find(e=>e.t==='codex.applied')?.method,'patch');
  assert.equal(events.at(-1).verdict,'delivered');
  assert.equal(events.at(-1).verificationState,'pending-parent');
  assert.equal(fs.readFileSync(output,'utf8'),'verified');
  console.log('PASS installed CLI + loopback fixture + actual scoped patch delivery (no live model or shell)');
} finally {
  api.close();
  process.chdir(original);
  fs.rmSync(home,{recursive:true,force:true,maxRetries:3});
}
