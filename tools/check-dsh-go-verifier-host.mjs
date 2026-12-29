// Local opt-in smoke. No account, API key, active profile, or model calls.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { spawn,spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import net from 'node:net';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../',import.meta.url));
const cli = path.resolve(process.env.DSH_CLI);
const tgz = path.resolve(process.argv[2]);
const pkg = 'dsh-go-quest';
const qa = path.join(root,'qa');
fs.mkdirSync(qa,{recursive:true});
const lab = fs.mkdtempSync(path.join(qa,'mobile-host-'));
const ws = path.join(lab,'sample 工程');
const home = path.join(lab,'.dsh'),profile = path.join(home,'profiles/web');
const mods = path.join(profile,'node_modules');
const write = (file,val) => {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,typeof val==='string'?val:JSON.stringify(val));
};
const read = file => JSON.parse(fs.readFileSync(file));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|systemroot|windir|comspec|pathext|systemdrive|programfiles|programfiles\(x86\))$/i.test(key)));
Object.assign(env,{DSH_HOME:home,HOME:lab,USERPROFILE:lab,APPDATA:path.join(lab,'roaming'),
  LOCALAPPDATA:path.join(lab,'local'),TEMP:lab,TMP:lab,TMPDIR:lab,DO_NOT_TRACK:'1',NO_COLOR:'1',
  npm_config_offline:'true',npm_config_ignore_scripts:'true',npm_config_update_notifier:'false',
  npm_config_cache:path.join(lab,'cache'),PNPM_HOME:path.join(lab,'pnpm')});
fs.mkdirSync(ws);
console.log('DSH',read(path.join(path.dirname(cli),'../package.json')).version,path.basename(lab));
const manage = (...args) => {
  const r = spawnSync(process.execPath,[cli,'plugin','--profile','web',...args],
    {env,cwd:ws,windowsHide:true,encoding:'utf8',timeout:45000});
  if (r.status !== 0) throw Error('Profile operation failed: '+(r.error?.code??r.status));
};
const bundles = () => read(path.join(profile,'package.json')).dsh.profile.bundles;
const install=file=>manage('add','--offline',path.relative(ws,file));
install(tgz);
assert.equal(read(path.join(mods,pkg,'package.json')).version,'0.4.0');
const manifest=path.join(profile,'package.json');
const upstream=path.resolve(process.env.DSH_GO_ROOT);
const bridge='dsh-go-bridge';
const probe=path.join(mods,'quest-probe');
// Only the test producer creates evidence. The tool never launches the producer.
async function probeBody(ctx) {
  let phase='registry';
  const save=data=>fs.writeFileSync('out.json',JSON.stringify(data));
  try {
    const name='quest_go_verify';
    const task='rain';
    const coexist=!!ctx.tools.registered('quest_verify');
    const {agent}=await ctx.agents.create({sessionId:'session-'+randomUUID(),meta:{cwd:process.cwd()}});
    async function call(args,tool=name) {
      phase=tool+' '+(args.action||'read');
      const {results:[{result}]}=await ctx.tools.execute({agent,signal:AbortSignal.timeout(6000),
        calls:[{type:'tool-call',id:'call-'+randomUUID(),name:tool,arguments:JSON.stringify(args)}]});
      if(result.isError) throw Error(result.error.code);
      if(tool===name && (!result.meta?.['dsh-go/view'] || !result.content[0].text.includes('ready'))) throw Error('CARD');
      return result;
    }
    if(coexist){
      const v=await call({action:'begin',task:'tabcde',metrics:['loss < 1']},'quest_verify');
      if(!v.value.folder) throw Error('STANDALONE');
    }
    const options={action:'begin',task,tests:['smoke0'],artifact:'output.csv',metrics:['loss < 0.1']};
    const active=process.env.QUEST_GO_ALLOW_TEN_TESTS==='1';
    const policy=(await call({...options,rule:'ten-tests'})).value;
    if((policy.status==='begun')!==active) throw Error('POLICY');
    const cases={};
    for(const [key,n,loss] of [['failed',9,'0.1'],['unverified',10,'NaN'],['passed',10,'0.04']]) {
      const b=(await call({...options,...(active?{rule:'ten-tests'}:{})})).value;
      if(!/^quest-evidence\/[0-9a-f]{32}$/.test(b.folder)) throw Error('BEGIN');
      const check=()=>call({action:'check',task,run:b.run});
      if((await check()).value.ready)throw Error('MISSING');
      fs.mkdirSync(b.folder,{recursive:true});
      fs.writeFileSync('test.cjs',Array.from({length:n},(_,i)=>"require('node:test')('smoke"+i+"',()=>{})").join('\n'));
      const tap=spawnSync(process.execPath,['--test','--test-reporter=tap','test.cjs'],{windowsHide:true});
      if(tap.status!==0)throw Error('TAP');
      fs.writeFileSync(b.folder+'/tests.tap',tap.stdout);
      fs.writeFileSync(b.folder+'/metrics.log','PRIVATE_DO_NOT_ECHO\nloss=0.01\nINFO: loss='+loss);
      fs.writeFileSync(b.folder+'/output.csv','x\n1\n');
      const result=await check();
      if(result.value.status!==key) throw Error('STATUS_'+key.toUpperCase());
      cases[key]=result.meta;
      const viewer=(await call({},'quest_verdicts')).value;
      if(viewer.summary||!(coexist?/连接中断/:/未接入 Quest/).test(viewer.notice))throw Error('LIVE_DATA');
      if((await check()).value.status!==key) throw Error('REPEAT');
    }
    save({id:agent.id,cases,coexist});
  }catch(e){save({phase,error:e.name,code:/^[A-Z_]+$/.test(e.message)?e.message:undefined});}
}
async function run(coexist) {
  const installed=read(manifest);
  const temp=structuredClone(installed);
  for (const id of [bridge,'quest-probe']) {
    temp.dependencies[id]='*';
    temp.dsh.profile.bundles.push(id);
  }
  fs.cpSync(path.join(upstream,'runtime/bridge',bridge),path.join(mods,bridge),{recursive:true});
  write(path.join(probe,'package.json'),{name:'quest-probe',type:'module',version:'0.0.0',main:'index.js',
    dsh:{bundle:{patch:'./cordis.patch.yml'}}});
  write(path.join(probe,'cordis.patch.yml'),'- insert:\n    - id: probe\n      name: quest-probe\n');
  write(path.join(probe,'index.js'),[
    "import fs from 'node:fs';import {randomUUID} from 'node:crypto';import {spawnSync} from 'node:child_process';",
    "export const inject=['tools','agents'];",
    "export function apply(ctx){setTimeout(()=>void ("+probeBody+")(ctx),1500)}",
  ].join('\n'));
  write(manifest,temp);
  if(coexist) {
    env.QUEST_GO_ALLOW_TEN_TESTS='1';
    // The network guard rejects the simulated unreachability probe before any socket opens.
    write(path.join(home,'quests','.token'),'sandbox-only');
  }
  const sock = net.createServer();
  await new Promise(resolve=>sock.listen(0,'127.0.0.1',resolve));
  const {port} = sock.address();
  await new Promise(resolve=>sock.close(resolve));
  const guard = path.join(lab,'guard.mjs');
  write(guard,`import net from 'node:net';
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
  const x=Array.isArray(args[0])?args[0][0]:args[0];
  if(!x?.path && !(x?.host==='127.0.0.1' && x.port==${port}))throw Error('offline');
  return connect.apply(this,args);
};`);
  const out=path.join(ws,'out.json');
  const proc=spawn(process.execPath,['--import',pathToFileURL(guard).href,cli,'web','--host','127.0.0.1','--port',String(port),'--no-open'],
    {env,cwd:ws,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='';
  for (const stream of [proc.stdout,proc.stderr]) stream.on('data',chunk=>log+=chunk);
  try {
    for(let i=0;!fs.existsSync(out) && i<200 && proc.exitCode===null;i++) await sleep(100);
    if (!fs.existsSync(out)) throw Error('DSH startup '+JSON.stringify({exit:proc.exitCode,
      codes:log.match(/(ERR_[A-Z_]+|EADDRINUSE|ENOENT|offline|[A-Za-z]+Error)/g)?.slice(0,8)}));
    const result=read(out);
    if(result.phase) throw Error('DSH probe '+JSON.stringify(result));
    assert.equal(result.coexist,coexist);
    assert.doesNotMatch(JSON.stringify(result.cases),/PRIVATE_DO_NOT_ECHO|quest-evidence|[a-f0-9]{32}|[a-z]:[\\/]/i);
    const url=log.match(new RegExp('http://127[.]0[.]0[.]1:'+port+'/[^\\s\\x1b]+'))?.[0];
    assert(url,'DSH did not return lab login');
    const origin='http://127.0.0.1:'+port;
    const login=await fetch(url,{redirect:'manual'});
    const cookie=login.headers.getSetCookie().map(h=>h.split(';')[0]).join('; ');
    assert(cookie);
    const view=async id=>{
      const r=await fetch(origin+'/dsh-go/v1/views/dsh-go-quest/verification?sessionId='+id,
        {headers:{origin,cookie},redirect:'error'});
      assert.equal(r.status,200);
      return r.json();
    };
    const panel=await view(result.id);
    assert.equal(panel.data.title,'通过');
    assert.equal(panel.data.rows.length,coexist?4:3);
    assert.deepEqual((await view('session-another')).data.rows,[]);
    assert.equal(panel.data.rows.at(-1).trailing,'通过');
    const sample=path.join(qa,'go-q3','host-views');
    for(const [key,meta] of Object.entries(result.cases))write(path.join(sample,key+'.json'),meta);
    write(path.join(sample,'view.json'),panel.view);
    write(path.join(sample,'data.json'),panel.data);
    const Socket=createRequire(cli)('ws');
    const socket=new Socket('ws://127.0.0.1:'+port+'/dsh-go/v1/stream',{headers:{origin,cookie}});
    const scope={sessionId:result.id}, id='verification', feed={}, hints={};
    try {
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('stream unavailable')),6000);
        timeout.unref();
        socket.on('error',reject);
        socket.on('open',()=>socket.send(JSON.stringify({t:'hello',v:[1],locale:'zh-CN'})));
        socket.on('message',bytes=>{
          const m=JSON.parse(bytes);
          if(m.t==='welcome')socket.send(JSON.stringify({t:'sub',pkg,id,sub:id,scope}));
          if(m.sub===id && (m.data||m.merge)){
            Object.assign(feed,m.data||m.merge);
            clearTimeout(timeout);
            resolve();
          }
        });
      });
      assert.equal(feed.title,'通过');
      for(const action of ['tests','metric','output']){
        const old=feed.hint;
        const r=await fetch(origin+'/dsh-go/v1/invoke',{method:'POST',
          headers:{origin,cookie,'content-type':'application/json'},
          body:JSON.stringify({v:1,pkg,surface:'panel',id,action,scope,userGesture:true})});
        assert.equal(r.status,200);
        for(let i=0;i<60 && old===feed.hint;i++)await sleep(50);
        assert.notEqual(feed.hint,old);
        assert.match(feed.hint,{tests:/TAP/,metric:/metrics.log/,output:/产物/}[action]);
        hints[action]=feed.hint;
      }
      write(path.join(sample,'hints.json'),hints);
      console.log('PASS stock bridge invoke + WebSocket updates for each evidence button');
    } finally {socket.terminate();}
    console.log('PASS actual DSH Web agent/tools.execute, three states, repeated checks, stock HTTP sheet, no Quest service, standalone + SDK:',coexist);
    fs.renameSync(out,path.join(lab,coexist?'coexist.json':'alone.json'));
  } finally {
    if(proc.exitCode===null) {
      const stopped=new Promise(resolve=>proc.once('exit',resolve));
      proc.kill();
      await stopped;
    }
    write(manifest,installed);
  }
}
await run(false);
install(path.join(qa,'dsh-quest-verifier-0.4.0.tgz'));
assert.equal(bundles().filter(k=>k===pkg).length,1);
await run(true);
manage('remove',pkg);
assert(!bundles().includes(pkg));
assert(bundles().includes('dsh-quest-verifier'));
manage('remove','dsh-quest-verifier');
console.log('PASS remove viewer, separate Verifier retained until its own removal');
