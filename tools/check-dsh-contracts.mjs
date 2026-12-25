// Run with npm ci --prefix dsh-plugin. No live host, production inbox or model.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import {apply} from '../dsh-plugin/index.js';
import {startSandbox,waitFor,ledgerOf} from '../tests/lib.mjs';
import {statusInbox} from '../lib/status-inbox.mjs';
const {validateJsonSchemaValue}=createRequire(new URL('../dsh-plugin/index.js',import.meta.url))('@deepseek-ai/dsh-tools');
const port=32267;
const s=await startSandbox({name:'contracts-'+randomUUID(),port,wsDirs:['中文 demo','other'],
  extraConfig:{sweepSeconds:3600,updateCheck:false},
  seed({home,ws}){
    for(const dir of Object.values(ws))statusInbox(home).push({node:'sample',verdict:'ok',ts:Date.now(),wsKey:dir.replaceAll(':','').replaceAll('/','-')});
  }});
try {
  process.env.USERPROFILE=process.env.HOME=s.home;
  const ws=s.ws['中文 demo'],id='session-'+randomUUID(),exec={agent:{id,session:{header:{id,cwd:ws}}}};
  const tools=new Map(), failures=[];
  apply({tools:{register(t){tools.set(t.name,t)}}},{baseUrl:'http://127.0.0.1:'+port,token:s.token});
  assert.equal(tools.size,16);
  async function call(name,args={}){
    const t=tools.get('quest_'+name);
    const v=await t.execute(args,exec);
    for(const error of validateJsonSchemaValue(t.output.schema,v)) failures.push(name+' '+error);
    const text=t.output.render(args,v).map(r=>r.text).join('');
    console.log(name,v.error?'error response':'returned',failures.length+' schema errors so far');
    return {v,text};
  }
  if(process.argv.includes('--probe')){
    const {v}=await call('probe',{command:process.execPath+' -e "console.log(123);setTimeout(()=>{},60000)"',cwd:ws});
    console.log({killed:v.killed,ms:v.ms,secs:v.secs});
    assert.ok(v.ok && v.killed && v.ms>=29500 && v.ms<35000 && v.log.includes('123'));
  } else {
    assert.equal((await s.api('GET','/api/status?peek=1&ui=1&ws='+encodeURIComponent(ws))).json.unread.length,1);
    const first=await call('status');
    assert.equal(first.v.unread.length,1);
    assert.match(first.text,/sample:ok/);
    assert.equal((await call('status',{verbose:true})).v.unread.length,0);
    assert.equal((await s.api('GET','/api/status?peek=1&ws='+encodeURIComponent(s.ws.other))).json.unread.length,1);
    const script=path.join(ws,'demo.mjs');
    fs.writeFileSync(script,'console.log("QA_PASS_OK")');
    const plan=nodes=>'workspace: '+ws+'\n'+nodes.map(n=>'---node: '+n+'---\ncommand: '+process.execPath+' demo.mjs\ncwd: '+ws+'\nmanual: true\n'+(n==='one'?'success: QA_PASS_OK\n':'')).join('');
    fs.writeFileSync(path.join(ws,'broken.mjs'),'const = ;');
    fs.writeFileSync(path.join(ws,'wait.mjs'),'setTimeout(()=>{},10000)');
    const markdown=plan(['one','qa-manual','keep','qa-pending'])+
      '---node: qa-live---\ncommand: '+process.execPath+' wait.mjs\ncwd: '+ws+'\nmanual: true\n'+
      ['broken','missing'].map(n=>'---node: '+n+'---\ncommand: '+process.execPath+' '+n+'.mjs\ncwd: '+ws+'\nmanual: true\n').join('');

    const {v:saved,text:planText}=await call('plan',{markdown});
    assert.match(planText,/Node.js 预检失败/);
    assert.ok(saved.planId && saved.owner===id);
    for(const n of ['broken','missing'])assert.ok(saved.warnings.some(w=>w.startsWith(n+':')));
    assert.ok((await call('plan',{markdown:plan(['one'])})).v.error);
    assert.ok((await call('plan',{markdown,force:true})).v.ok);
    const job=(await call('dispatch',{node:'one'})).v;
    assert.ok(job.ok && job.nodeId==='one' && job.jobId);
    assert.ok(await waitFor(async()=> (await s.status(ws)).some(n=>n.id==='one' && n.status==='completed'),15000));
    assert.equal(ledgerOf(s.home,ws).filter(e=>e.t==='node.dispatched' && e.node==='one').length,1);
    await call('status',{verbose:true});
    for(const node of ['broken','missing']){
      const {v}=await call('dispatch',{node});
      assert.equal(v.kind,'preflight-failed');
      assert.equal(v.nodeId,node);
      assert.equal(ledgerOf(s.home,ws).some(e=>e.node===node && e.t==='node.dispatched'),false);
    }
    await call('status');
    // Replay the ready state seen in the lab. The second matching node has no events.
    const key=ws.replaceAll(':','').replaceAll('/','-');
    fs.appendFileSync(path.join(s.home,key,'ledger.jsonl'),JSON.stringify({t:'node.ready',node:'qa-manual',at:new Date().toISOString()})+'\n');
    assert.equal((await s.status(ws)).find(n=>n.id==='qa-manual').status,'ready');
    const live=(await call('dispatch',{node:'qa-live'})).v;
    assert.ok(live.ok && live.jobId);
    const result=(await call('cancel',{tag:'QA-'})).v;
    const files=await call('files',{mode:'read',path:script});
    const empty=await call('exp_query',{q:'no-such-item'});
    console.log({matched:result.matched,title:!files.text.includes('undefined'),filtered:!empty.text.includes('登记簿为空')});
    assert.deepEqual(failures,[]);
    assert.equal(result.matched,3);
    assert.ok(await waitFor(async()=> (await s.status(ws)).some(n=>n.id==='qa-live' && n.status==='cancelled'),12000));
    const nodes=await s.status(ws);
    assert.equal(nodes.find(n=>n.id==='qa-manual').status,'cancelled');
    assert.equal(nodes.find(n=>n.id==='qa-pending').status,'cancelled');
    assert.equal(nodes.find(n=>n.id==='one').status,'completed');
    assert.notEqual(nodes.find(n=>n.id==='keep').status,'cancelled');
    assert.ok(files.text.includes('demo.mjs') && files.v.text.includes('PASS'));
    assert.match(empty.text,/未匹配|无匹配|没有匹配/);
    const again=(await call('cancel',{tag:'qa-'})).v;
    assert.deepEqual(again.detail,[]);
    assert.match((await call('flip')).v.error,/用户专属|用户确认|用户本人/);
  }
  assert.deepEqual(failures,[]);
  console.log('PASS isolated DSH tool contracts');
} finally { s.stop(); }
