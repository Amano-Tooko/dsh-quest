// Optional local integration test for a preinstalled DSH CLI. Uses the stock
// bridge on loopback; the only fake participant is the session/model caller.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {ROOT,killTree,sleep} from '../tests/lib.mjs';

export async function checkHost({cli,upstream,ws,token,baseUrl,home,expected,hub,session,coexist}) {
  const lab=path.join(home,'host-qa'), homeDir=path.join(lab,'.dsh');
  const profile=path.join(homeDir,'profiles/web'), mods=path.join(profile,'node_modules');
  const write=(dir,name,obj)=>{
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,name),typeof obj==='string'?obj:JSON.stringify(obj));
  };
  const source=process.env.QUEST_GO_TEST_PACKAGE || path.join(ROOT,'dsh-plugin');
  const meta=JSON.parse(fs.readFileSync(path.join(source,'package.json')));
  assert.ok(['dsh-go-quest','dsh-quest'].includes(meta.name));
  const pkg=coexist?'dsh-quest':meta.name;
  const plugins=coexist?[meta.name,pkg]:[pkg];
  if (coexist==='legacy-first') plugins.reverse();
  const deps=['dsh-go-bridge',...plugins,'quest-probe'];
  const bundles=['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app',...deps];
  write(profile,'package.json',{private:true,name:'dsh-profile-web',dependencies:Object.fromEntries(deps.map(d=>[d,'*'])),dsh:{profile:{bundles}}});
  write(profile,'cordis.yml','[]\n');
  fs.cpSync(path.join(upstream,'runtime/bridge/dsh-go-bridge'),path.join(mods,deps[0]),{recursive:true});
  for(const id of plugins) {
    const dir=id===meta.name?source:path.join(ROOT,'dsh-plugin');
    const quest=path.join(mods,id);
    fs.mkdirSync(quest);
    for (const file of ['package.json',...JSON.parse(fs.readFileSync(path.join(dir,'package.json'))).files]) {
      fs.cpSync(path.join(file==='PLAN-TEMPLATE.md'?ROOT:dir,file),path.join(quest,file),{recursive:true});
    }
    // Configure the disposable profile only. Never load an existing DSH home.
    fs.appendFileSync(path.join(quest,'cordis.patch.yml'),'\n      config:\n        baseUrl: '+JSON.stringify(baseUrl)+'\n');
  }
  write(path.join(homeDir,'quests'),'.token',token);
  const probe=path.join(mods,'quest-probe'), id=session||'session-10000000-1000-4000-8000-000000000000';
  write(probe,'package.json',{name:'quest-probe',type:'module',version:'0.0.0',main:'index.js',dsh:{bundle:{patch:'./cordis.patch.yml'}}});
  write(probe,'cordis.patch.yml','- insert:\n    - id: probe\n      name: quest-probe\n');
  write(probe,'index.js',`import fs from 'node:fs';
export const inject=['tools','agents'];
export function apply(ctx){
  setTimeout(async()=>{
    const file=new URL('./probe.json',import.meta.url);
    try {
      const tool=ctx.tools.registered('quest_verdicts');
      if (${JSON.stringify(pkg)}==='dsh-go-quest' && ['quest_plan','quest_cancel','quest_dispatch'].some(k=>ctx.tools.registered(k)))
        throw Error('Unexpected write tool');
      if (${!!coexist} && !ctx.tools.registered('quest_plan')) throw Error('Missing legacy tool');
      if (${JSON.stringify(pkg)}==='dsh-go-quest') {
        const independent=ctx.tools.registered('quest_go_verify');
        const {agent}=await ctx.agents.create({sessionId:'session-'+crypto.randomUUID(),meta:{cwd:process.cwd()}});
        const begun=await independent.execute({action:'begin',task:'local',metrics:['accuracy >= 0.9']},{agent});
        if (!begun.run) throw Error('Independent verification not available');
        const result=await independent.execute({action:'check',task:'local',run:begun.run},{agent});
        if (result.status!=='unverified'||result.ready) throw Error('Independent missing metric');
      }
      const id=${JSON.stringify(id)};
      const exec=${JSON.stringify(pkg)}==='dsh-go-quest'
        ? await ctx.agents.create({sessionId:id,meta:{cwd:process.cwd()}})
        : {agent:{id,session:{header:{id,cwd:process.cwd()}}}};
      const v=await tool.execute({}, {agent:exec.agent});
      fs.writeFileSync(file,JSON.stringify({card:tool.output.presentationMeta({},v),notice:v.notice}));
    }catch(e){fs.writeFileSync(file,JSON.stringify({error:e.name}))}
  },2000)
}`);
  const sock=net.createServer();
  await new Promise(resolve=>sock.listen(0,'127.0.0.1',resolve));
  const {port}=sock.address();
  await new Promise(resolve=>sock.close(resolve));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES|PROGRAMFILES\(X86\)|SYSTEMDRIVE)$/i.test(k)));
  Object.assign(env,{DSH_HOME:homeDir,USERPROFILE:lab,HOME:lab,TEMP:lab,TMP:lab,APPDATA:path.join(lab,'Roaming'),LOCALAPPDATA:path.join(lab,'Local'),DO_NOT_TRACK:'1',NO_COLOR:'1'});
  // Disallow network access from the test host except its two sandbox ports.
  write(lab,'guard.mjs',`import net from 'node:net';
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
  const x=Array.isArray(args[0])?args[0][0]:args[0];
  if(!x?.path && !(x?.host==='127.0.0.1' && [${port},${new URL(baseUrl).port}].includes(Number(x.port))))throw Error('offline');
  return connect.apply(this,args);
};`);
  const proc=spawn(process.execPath,['--import',pathToFileURL(path.join(lab,'guard.mjs')).href,'--no-warnings',cli,'web','--host','127.0.0.1','--port',String(port),'--no-open'],
    {env,cwd:ws,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='';
  for(const stream of [proc.stdout,proc.stderr])stream.on('data',chunk=>log+=chunk);
  try {
    const file=path.join(probe,'probe.json');
    for(let i=0;!fs.existsSync(file) && i<150 && proc.exitCode===null;i++)await sleep(120);
    const url=log.match(new RegExp('http://127[.]0[.]0[.]1:'+port+'/[^\\s\\x1b]+'))?.[0];
    if(!url || !fs.existsSync(file)) {
      // Emit diagnostic categories only. CLI output contains an ephemeral login URL.
      throw Error('DSH startup '+JSON.stringify({login:!!url,probe:fs.existsSync(file),exit:proc.exitCode,
        codes:log.match(/(ERR_[A-Z_]+|EADDRINUSE|ENOENT|offline|[A-Za-z]+Error)/g)?.slice(0,8)}));
    }
    const result=JSON.parse(fs.readFileSync(file));
    assert.ok(result.card?.['dsh-go/view'],result.error||result.notice||'missing host card');
    if (!hub) assert.deepEqual(result.card['dsh-go/view'],expected);
    const origin='http://127.0.0.1:'+port;
    const login=await fetch(url,{redirect:'manual'});
    const cookie=login.headers.getSetCookie().map(h=>h.split(';')[0]).join('; ');
    assert.ok(cookie,'no lab session');
    async function api(route,body) {
      const r=await fetch(origin+'/dsh-go/v1/'+route,{headers:{origin,cookie,'content-type':'application/json'},
        method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,redirect:'error'});
      const data=await r.json();
      assert.equal(r.status,200,route+' '+(data.error?.code||data.code||r.status));
      return data;
    }
    const list=await api('contributions');
    assert.ok(JSON.stringify(list).includes('workflow-dock'));
    const view=(name='workflow',session=id)=>api('views/'+pkg+'/'+name+'?sessionId='+session);
    if(hub)return await hub({api,view,list,pkg});
    if(coexist) {
      const legacy=await view();
      assert.equal(legacy.data.rows.length,3);
      // The bridge inventories installed manifests even with no active handlers.
      // Inactive must mean *none* of our slots, including the strip, are usable.
      const items=id=>Object.values(list.plugins.find(p=>p.pkg===id).contributes).flat();
      assert.equal(items('dsh-quest').filter(x=>x.ready).length,5);
      const dormant=items('dsh-go-quest');
      assert.equal(dormant.length,6);
      assert.ok(dormant.every(x=>!x.ready && !x.live && !x.tappable),JSON.stringify(dormant));
      console.log('PASS real DSH co-install conflict, preserved full dsh-quest only',coexist);
      return;
    }
    if (pkg==='dsh-go-quest') {
      const tap=await api('invoke',{v:1,pkg,surface:'composer.strip',id:'progress',
        scope:{sessionId:id},userGesture:true});
      assert.ok(tap.effects.some(e=>JSON.stringify(e).includes('overview')),JSON.stringify(tap.issues));
    }
    const a=await view(),b=await view('workflow-dock');
    for (const x of [a,b])assert.equal(x.issues?.length||0,0);
    assert.equal(a.data.caption,b.data.caption);
    assert.equal(a.data.rows.length,3);
    assert.equal((await view('workflow','session-other')).data.rows.length,0);
    const open=await api('invoke',{v:1,pkg,surface:'composer.docks',id:'workflow-dock',
      action:'open',scope:{sessionId:id},userGesture:true});
    assert.ok(open.effects.some(e=>JSON.stringify(e).includes('workflow')),JSON.stringify(open.issues));
    const Socket=createRequire(cli)('ws');
    const socket=new Socket('ws://127.0.0.1:'+port+'/dsh-go/v1/stream',{headers:{origin,cookie}});
    const feeds=new Map();
    try {
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('stream timeout '+[...feeds.keys()])),5000);
        timeout.unref();
        socket.on('error',reject);
        socket.on('open',()=>socket.send(JSON.stringify({t:'hello',v:[1],locale:'zh-CN'})));
        socket.on('message',bytes=>{
          const m=JSON.parse(bytes);
          if(m.t==='welcome'){
            for(const key of ['workflow','workflow-dock'])
              socket.send(JSON.stringify({t:'sub',pkg,id:key,sub:key,scope:{sessionId:id}}));
          } else if(m.data||m.merge) {
            feeds.set(m.sub,{...feeds.get(m.sub),...(m.data||m.merge)});
            if(feeds.has('workflow') && feeds.has('workflow-dock')){clearTimeout(timeout);resolve()}
          }
        });
      });
      assert.equal(feeds.get('workflow-dock').caption,a.data.caption);
      assert.equal(feeds.get('workflow').rows[1].trailing,'未满足验收条件');
      const invoke=(action,value)=>api('invoke',{v:1,pkg,surface:'panel',id:'workflow',action,scope:{sessionId:id},value});
      await invoke('detail',a.data.rows[1].action.args);
      await sleep(500);
      assert.match((await view()).data.detail,/退出 0/);
      assert.match(feeds.get('workflow').detail,/退出 0/);
      await invoke('refresh');
      await sleep(500);
      assert.equal((await view()).data.rows[2].trailing,'已冻结');
      console.log('PASS real DSH web + stock bridge HTTP/WS: tool card, contributions, panel, dock open, scoped detail & refresh (synthetic caller)');
    } finally {socket.terminate()}
  } finally {
    if(proc.exitCode===null)killTree(proc.pid);
    // The sandbox owns this entire disposable profile, including its lab login.
    fs.rmSync(lab,{recursive:true,force:true,maxRetries:4,retryDelay:200});
  }
}
