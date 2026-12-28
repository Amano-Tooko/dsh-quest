// Real DSH Web and Quest. Only the model and its tool choices are scripted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ROOT, startSandbox, ledgerOf, waitFor } from '../tests/lib.mjs';

const cli = path.resolve(process.env.DSH_CLI);
const baseline = process.argv.includes('--legacy-preset');
const oldServer = process.argv.includes('--before');
const tgz=process.env.QUEST_FIXER_TGZ && path.resolve(process.env.QUEST_FIXER_TGZ);
const withBundle=!baseline && !tgz;
const lab = fs.mkdtempSync(path.join(os.tmpdir(),'fx-'));
const home = path.join(lab,'.dsh');
const profile = path.join(home,'profiles/web');
fs.mkdirSync(profile,{recursive:true});
fs.writeFileSync(path.join(profile,'package.json'),JSON.stringify({private:true,name:'dsh-profile-web',
  dependencies:withBundle?{'quest-fixer-preset-local':'*'}:{},dsh:{profile:{bundles:[
    '@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app',...(withBundle?['quest-fixer-preset-local']:[])]}}}));
fs.writeFileSync(path.join(profile,'cordis.yml'),'[]\n');
if (!tgz || baseline) fs.cpSync(path.join(ROOT,'presets/quest-fixer'),baseline?path.join(home,'.agent-presets/quest-fixer'):
  path.join(profile,'node_modules/quest-fixer-preset-local'),{recursive:true,filter:f=>!baseline||!/(cordis.patch.yml|package.json)$/.test(f)});
const on = async server => {
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  return server.address().port;
};
async function freePort() {
  const sock = http.createServer();
  const port = await on(sock);
  await new Promise(resolve=>sock.close(resolve));
  return port;
}
const cases = ['repair','budget','giveup','ambiguous','flat','progress','zero','unmarked'];
let sandbox, turnCount = 0;
const seen = new Map();
const model = http.createServer(async(req,res)=>{
  if (!req.url.includes('/messages')) return res.writeHead(404).end();
  let body='';
  for await (const b of req) body+=b;
  const input=JSON.parse(body);
  const prompt=JSON.stringify(input.messages);
  const name=/【自动修复任务】节点 (\w+)/.exec(prompt)?.[1];
  let text='Synthetic task', tool;
  if (cases.includes(name) && input.tools?.length) {
    const answered=input.messages.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(c=>c.type==='tool_result');
    const n=(seen.get(name)||0)+(answered.length?0:1);
    seen.set(name,n);
    text='FIX_OK';
    if (name==='unmarked') text='Not ready to say FIX_OK yet';
    if (name==='giveup') text='Human decision\nFIX_GIVEUP';
    if (name==='ambiguous') text='Cannot say FIX_OK\nFIX_GIVEUP';
    if (name==='repair'||name==='progress') {
      const file=n===1?'settings.txt':'precision.txt';
      const old=n===1?'batch=128':'precision=low', value=n===1?'batch=64':'precision=high';
      const backup=file+'.bak-2026010'+n;
      const edit=['edit',{file_path:file,old_string:old,new_string:value}];
      tool=[['read',{file_path:file}],['write',{file_path:backup,content:old}],edit][answered.length];
      if (answered.some(t=>t.is_error)) {
        // Win32 ReplaceFileW can report 1175. Only this synthetic fixture can
        // independently prove the exact contents of both small, private files.
        // Never issue another edit when either side is uncertain.
        const failed=answered.filter(t=>t.is_error);
        const checked=f=>{
          try { return fs.readFileSync(path.join(sandbox.ws[name],f),'utf8').trim(); }
          catch { return null; }
        };
        const actual=checked(file);
        const intact=checked(backup)===old;
        const replaceError=answered[2]?.is_error && failed.every(f=>JSON.stringify(f).includes('Win32 1175'));
        console.log('edit error',replaceError?'Win32 1175':'other','readback',
          actual===old?'original':actual===value?'changed':'unknown','backup matches',intact);
        tool=null;
        if (replaceError && intact && actual===value) text='Confirmed edit by readback\nFIX_OK';
        else if (replaceError && intact && actual===old && answered.length===3) {
          await new Promise(r=>setTimeout(r,800));
          if (checked(file)===old && checked(backup)===old) tool=edit;
          else text='FIX_GIVEUP';
        } else text='FIX_GIVEUP';
      } else text='Adjusted '+file+'\nFIX_OK';
      console.log(name,'turn',n,tool?.[0]||'done');
    }
  }
  const msg={id:'msg_'+(++turnCount),role:'assistant',type:'message',model:input.model,
    content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:8,output_tokens:1}};
  if (!input.stream) return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({
    ...msg,content:[{type:'text',text}],stop_reason:'end_turn'}));
  res.writeHead(200,{'content-type':'text/event-stream'});
  const emit=(type,data)=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...data})+'\n\n');
  emit('message_start',{message:msg});
  if (tool) {
    emit('content_block_start',{index:0,content_block:{type:'tool_use',id:'tool_'+turnCount,name:tool[0],input:{}}});
    emit('content_block_delta',{index:0,delta:{type:'input_json_delta',partial_json:JSON.stringify(tool[1])}});
  } else {
    emit('content_block_start',{index:0,content_block:{type:'text',text:''}});
    emit('content_block_delta',{index:0,delta:{type:'text_delta',text}});
  }
  emit('content_block_stop',{index:0});
  emit('message_delta',{delta:{stop_reason:tool?'tool_use':'end_turn',stop_sequence:null},usage:{output_tokens:4}});
  emit('message_stop',{});
  res.end();
});
const modelPort=await on(model), webPort=await freePort(), port=await freePort();
const guard=path.join(lab,'loopback.mjs');
fs.writeFileSync(guard,[
  "import net from 'node:net';import fs from 'node:fs';",
  'const connect=net.Socket.prototype.connect;',
  'net.Socket.prototype.connect=function(...args){',
  'const x=Array.isArray(args[0])?args[0][0]:args[0];',
  "if(!x?.path && !(x?.host==='127.0.0.1' && ["+[webPort,modelPort,port]+"].includes(Number(x.port))))throw Error('offline');",
  'return connect.apply(this,args)};',
  'const original=globalThis.fetch;',
  'globalThis.fetch=async (...args)=>{const r=await original(...args);',
  "if(String(args[0]).endsWith('/api/workspace/archiveSession') && r.ok && (await r.clone().json()).result.ok)",
  "fs.appendFileSync(process.env.QA_ARCHIVE,'X'); return r;};",
].join('\n'));
const archive=path.join(lab,'archive');
for (const key of Object.keys(process.env))
  if (!/^(path|systemroot|windir|comspec|pathext|systemdrive|programfiles|programfiles\(x86\))$/i.test(key)) delete process.env[key];
Object.assign(process.env,{DSH_HOME:home,HOME:lab,USERPROFILE:lab,TEMP:lab,TMP:lab,TMPDIR:lab,
  APPDATA:path.join(lab,'roaming'),LOCALAPPDATA:path.join(lab,'local'),NO_COLOR:'1',DO_NOT_TRACK:'1',
  NODE_OPTIONS:'--import='+pathToFileURL(guard).href,QA_ARCHIVE:archive});
if (tgz && !baseline) {
  const rel=path.relative(lab,tgz);
  const result=spawnSync(process.execPath,[cli,'plugin','--profile','web','add','--offline',path.isAbsolute(rel)?tgz:rel],{
    cwd:lab,windowsHide:true,timeout:45000,env:{...process.env,npm_config_offline:'true',npm_config_ignore_scripts:'true',
      npm_config_cache:path.join(lab,'cache'),PNPM_HOME:path.join(lab,'pnpm'),npm_config_update_notifier:'false'},
  });
  assert.equal(result.status,0,'offline preset install');
  const bundles=JSON.parse(fs.readFileSync(path.join(profile,'package.json'))).dsh.profile.bundles;
  assert.equal(bundles.filter(k=>k==='quest-fixer-preset-local').length,1);
  console.log('PASS installed packed preset in disposable Web profile');
}
const web=spawn(process.execPath,[cli,'web','--host','127.0.0.1','--port',String(webPort),'--no-open'],{
  windowsHide:true,cwd:lab,stdio:['ignore','pipe','pipe'],env:{...process.env,
    DEEPSEEK_BASE_URL:'http://127.0.0.1:'+modelPort,DEEPSEEK_API_KEY:'sample-only'}});
let log='';
for(const stream of [web.stdout,web.stderr])stream.on('data',d=>log+=d);
const finished=new Promise(resolve=>web.once('exit',resolve));
try {
  assert(await waitFor(()=>log.includes('?token='),20000,100),'DSH unavailable');
  const dshToken=log.match(/\?token=([a-zA-Z0-9_-]+)/)?.[1];
  assert(dshToken);
  sandbox=await startSandbox({name:'auto-'+randomUUID().slice(0,8),port,wsDirs:cases,
    extraConfig:{dshBaseUrl:'http://127.0.0.1:'+webPort,dshHome:home,dshToken,dshTokenLog:path.join(lab,'empty'),
      fixerBackend:'dsh',updateCheck:false,runGate:{enabled:false},sweepSeconds:3600}});
  console.log('DSH',JSON.parse(fs.readFileSync(path.resolve(cli,'../../package.json'))).version,
    'Quest',(await sandbox.api('GET','/api/ping')).json.questVersion,'isolated web, synthetic model and edit');
  const sessions = new Set();
  for(const name of cases) {
    if(oldServer && ['flat','progress','zero','unmarked'].includes(name))break;
    const ws=sandbox.ws[name];
    const post=async(route,body)=>{
      const r=await sandbox.api('POST','/api/'+route+'?ws='+encodeURIComponent(ws),body);
      assert.equal(r.status,200,route);
      return r.json;
    };
    const events=t=>ledgerOf(sandbox.home,ws).filter(e=>e.t===t);
    const count=id=>events('node.dispatched').filter(e=>e.node===id).length;
    const write=(file,text)=>fs.writeFileSync(path.join(ws,file),text);
    write('settings.txt','batch=128');
    write('precision.txt',name==='progress'?'precision=low':'precision=high');
    write('solve.cjs',"const read=f=>require('fs').readFileSync(f,'utf8').trim();"+
      "console.log('val_loss='+(read('settings.txt')==='batch=128'?0.23:read('precision.txt')==='precision=low'?0.15:0.04))");
    write('prep.cjs',"console.log('SAMPLE_READY')");
    write('report.cjs',"console.log('REPORT_DONE')");
    const tracking=['flat','progress'].includes(name);
    const markdown=['workspace: '+ws,'---node: prep---','command: node prep.cjs','success: SAMPLE_READY',
      '---node: '+name+'---','after: prep','command: node solve.cjs','strict_success: true','success: val_loss < 0.1',
      'auto_fix: true','fix_budget: '+(tracking?4:name==='zero'?0:1),tracking?'fix_no_progress: 2':'',
      '---node: report---','after: '+name,'command: node report.cjs','success: REPORT_DONE'].join('\n');
    await post(tracking?'recovery/plan':'strict/plan',{markdown});
    await post('converge',{action:'off'});
    await post('dispatch',{node:'prep'});
    const complete=await waitFor(()=>events('fix.error').length || events('fix.stopped').length || events('node.completed').some(e=>e.node==='report'),45000,120);
    if (baseline) {
      assert.match(events('fix.error')[0]?.error||'',/agent-preset\/not-found/);
      assert.equal(events('fix.session').length,0);
      console.log('REPRO legacy preset: agent-preset/not-found, sessions=0');
      break;
    }
    assert.equal(events('fix.error').length,0,'unexpected fixer transport error');
    const stop=events('fix.stopped').at(-1);
    console.log(name,'jobs',count('prep'),count(name),count('report'),'sessions',events('fix.session').length,
      'model edits/replies',seen.get(name)||0,'stop',stop?.reason||'-');
    if(!complete) {
      console.log('traces',ledgerOf(sandbox.home,ws).map(e=>e.t).slice(-14),turnCount,
        log.match(/(ERR_[A-Z_]+|EADDRINUSE|ENOENT|offline|[A-Za-z]+Error)/g)?.slice(-5));
      throw Error('fixer not completed');
    }
    for(const e of events('fix.session')) {
      assert(e.sessionId && !sessions.has(e.sessionId));
      sessions.add(e.sessionId);
    }
    assert.equal(count('prep'),1);
    assert.equal(events('fix.attempt').length,seen.get(name)||0);
    assert.equal(events('fix.session').length,seen.get(name)||0);
    assert.equal(events('fix.reported').length,seen.get(name)||0);
    if(tracking) {
      const repeats=events('fix.observed').map(e=>e.repeats);
      assert.deepEqual(repeats,name==='flat'?[1,2]:[1,1]);
    }
    assert(await waitFor(()=>fs.existsSync(archive)&&fs.statSync(archive).size===sessions.size,4000,80),'archive');
    if(name==='repair'||name==='progress'){
      const n=name==='repair'?1:2;
      assert.equal(count(name),n+1);
      assert.equal(count('report'),1);
      assert.equal(fs.readFileSync(path.join(ws,'settings.txt.bak-20260101'),'utf8'),'batch=128');
      assert.match(events('fix.reported')[0].diff,/settings.txt:1: batch=128 → batch=64/);
      assert.equal(fs.readFileSync(path.join(ws,'settings.txt'),'utf8').trim(),'batch=64');
      if (name==='progress') {
        const d=events('fix.reported')[1].diff;
        assert.match(d,/precision.txt:1: precision=low → precision=high/);
        assert.doesNotMatch(d,/settings.txt/);
      }
      console.log('verified changes',events('fix.reported').map(e=>e.diff.split(': ')[0]).join(', '));
      assert.deepEqual(events('node.judged').filter(e=>e.node===name).map(e=>e.verdict),[...Array(n).fill('suspect'),'ok']);
    } else {
      assert.equal(count('report'),0);
      if (name==='ambiguous' && oldServer) {
        assert.equal(count(name),2);
        console.log('REPRO old conflicting reply triggered redispatch');
        continue;
      }
      if (!oldServer) {
        assert.equal(stop.needsHuman,true);
        const inbox=JSON.parse(fs.readFileSync(path.join(sandbox.home,'.status-inbox-v1.json')));
        assert(inbox.some(m=>m.node===name && m.verdict==='needs-human'));
      }
      assert.equal(count(name),['budget','flat'].includes(name)?2:1);
      assert.match(stop.reason,name==='budget'?/预算/:name==='flat'?/无进展/:/人工/);
    }
  }
  if (!baseline) console.log('PASS distinct DSH sessions archived',sessions.size);
} finally {
  sandbox?.stop();
  web.kill();
  await finished;
  model.closeAllConnections();
  model.close();
  fs.rmSync(lab,{recursive:true,force:true,maxRetries:6});
}
