// Isolated read-model fixtures only. No dispatch, role application or real session.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {startSandbox,ROOT,sleep} from '../tests/lib.mjs';
import {createHub} from '../lib/agent-hub.mjs';
import {createCodexReceipts} from '../lib/codex-receipts.mjs';
import {governance} from '../lib/codex-governance.mjs';
import {workspaceIndex} from '../lib/workbench.mjs';
const out=path.join(ROOT,'qa',process.env.QUEST_GO_TEST_PACKAGE?'go-q3/hub':'hub');
fs.mkdirSync(out,{recursive:true});
Object.assign(process.env,{TEMP:out,TMP:out,TMPDIR:out});
const keyOf=ws=>ws.replaceAll(':','').replaceAll('\\','-').replaceAll('/','-');
const socket=net.createServer();
await new Promise(r=>socket.listen(0,'127.0.0.1',r));
const {port}=socket.address();
await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port;
const s=await startSandbox({name:randomUUID().slice(0,7),port,wsDirs:['alpha/声场分析','beta/声场分析','基准回归','未登记','数据清洗','新工作区','路径/重名','路径-重名','临时/过期根'],
  extraConfig:{updateCheck:false,sweepSeconds:3600,codexReceipts:{enabled:true}}});
const [alpha,beta,large,hidden,empty,fresh,nested,dashed,removed]=Object.values(s.ws);
const secret=randomBytes(32).toString('hex');
const [main,reviewer,dev,fix,analyst]=Array.from({length:5},()=>randomUUID());
const sid='session-'+randomUUID(),sub='session-'+randomUUID(),spawnId='session-'+randomUUID();
const keyFile=path.join(s.home,'codex-governance.json'),dshFile=path.join(s.home,'converge-state.json');
const code=ws=>({
  displayPath:ws,main,enabled:true,epoch:2,roles:{[reviewer]:'reviewer',[dev]:'worker',[fix]:'fixer',[analyst]:'researcher'},
  gates:[],dashboardHash:createHash('sha256').update(secret).digest('hex'),
  teams:[{id:'t1',name:'建模组',members:{[dev]:{role:'worker',persona:'DO_NOT_EXPOSE'},[analyst]:{}}},
    {id:'t2',name:'独立审核',members:{[reviewer]:{},[analyst]:{}}},
    {id:'t3',name:'DO_NOT_EXPOSE',archivedAt:1,members:{}}]});
const canonical=w=>process.platform==='win32'?fs.realpathSync.native(w).toLowerCase():fs.realpathSync.native(w);
const db={version:1,spaces:{[canonical(alpha)]:code(alpha),
  [canonical(beta)]:{...code(beta),main:null,roles:{[dev]:'worker'},teams:[],dashboardHash:null},
  [canonical(large)]:{...code(large),roles:{},teams:[]}}};
const dshReg={mainSessionId:sid,roles:{reviewer:{holder:sub},ignored:{holder:'zcode:DO_NOT_EXPOSE'}}};
const dsh={[keyOf(alpha)]:dshReg,[keyOf(empty)]:{mainSessionId:sid}};
const file=(ws,name)=>path.join(s.home,keyOf(ws),name);
const event=(t,node,jobId,rest={})=>({t,at:Date.now()-50000,node,jobId,...rest});
function put(ws,ids,list){
  fs.mkdirSync(path.dirname(file(ws,'plan.md')),{recursive:true});
  fs.writeFileSync(file(ws,'plan.md'),'workspace: '+ws+'\n'+ids.map(id=>'---node: '+id+'---\ncommand: echo DO_NOT_EXPOSE\n').join(''));
  fs.writeFileSync(file(ws,'ledger.jsonl'),list.map(x=>JSON.stringify(x)+'\n').join(''));
}
function dispatch(node,by,jobId=node,extra={}) {
  return event('node.dispatched',node,jobId,{dispatchedBy:by,title:'DO_NOT_EXPOSE',...extra});
}
const dispatches='codex:'+main;
const log=ws=>file(ws,'ledger.jsonl');
const writeDb=()=>fs.writeFileSync(keyFile,JSON.stringify(db));
const check=async(q='',headers={},code=200)=>{
  const response=await fetch(origin+'/api/workbench/hub'+q,{headers:{'x-quest-token':s.token,...headers}});
  if(response.status!==code)console.log('denial', (await response.clone().json()).error);
  assert.equal(response.status,code,'HTTP '+response.status+' expected '+code);
  const body=await response.text();
  for(const v of ['DO_NOT_EXPOSE',s.token,secret,main,reviewer,dev,sid,sub,spawnId,alpha,keyOf(alpha),'session-','dashboardHash','command','x-quest-token','C:/','C:\\\\'])
    assert.ok(!body.includes(v),'unexpected private field');
  return JSON.parse(body);
};
function fingerprint(){
  const paths=[keyFile,dshFile,...[alpha,beta,large,empty].flatMap(w=>[file(w,'plan.md'),log(w)])];
  return paths.map(p=>[fs.statSync(p).mtimeMs,createHash('sha256').update(fs.readFileSync(p)).digest('hex')]);
}
async function browser(payload){
  const proc=spawn('python',[path.join(ROOT,'tools/check-hub-ui.py')],{stdio:['pipe','inherit','inherit'],windowsHide:true});
  proc.stdin.end(JSON.stringify(payload));
  const status=await new Promise(resolve=>proc.on('exit',resolve));
  assert.equal(status,0,'browser interactions');
}
try {
  await sleep(340);
  const jobs=[
    dispatch('频响计算',dispatches),
    dispatch('模态校核','codex:'+dev),
    dispatch('输入检查','codex:'+reviewer),
    event('node.exited','输入检查','输入检查',{code:0,runSec:2}),
    event('node.judged','输入检查','输入检查',{verdict:'suspect',detail:'DO_NOT_EXPOSE'}),
    event('node.failed','输入检查','输入检查'),
    dispatch('codex-1',dispatches,'once1',{codexWorker:true,role:'reviewer'}),
    event('codex.started','codex-1','once1',{workerThreadId:randomUUID()}),
    event('node.judged','codex-1','once1',{verdict:'ok',via:'codex-turn',verification:{state:'report-only'}}),
    event('node.completed','codex-1','once1'),
    dispatch('codex-2',dispatches,'once2',{codexWorker:true,role:'worker'}),
    event('node.judged','codex-2','once2',{verdict:'delivered',verification:{state:'pending-parent'}}),
    event('node.completed','codex-2','once2'),
    dispatch('指标复算',sub),
    dispatch('DSH结果',sid),
    event('node.judged','DSH结果','DSH结果',{verdict:'ok',via:'success-declared（1 项）'}),
    event('node.completed','DSH结果','DSH结果'),
    {t:'spawn.created',spawnId:'single',by:sid,sessionId:spawnId,title:'DO_NOT_EXPOSE',at:Date.now()-4000},
    {t:'spawn.reported',spawnId:'single',at:Date.now()-1200},
    dispatch('DO_NOT_EXPOSE','zcode:other')
  ];
  put(alpha,['频响计算','模态校核','输入检查','指标复算','DSH结果','DO_NOT_EXPOSE'],jobs);
  put(beta,['网格复核','后处理'],[dispatch('网格复核','codex:'+dev),
    event('node.frozen','后处理',undefined,{dispatchedBy:'codex:'+dev})]);
  put(empty,[],[]);put(hidden,['DO_NOT_EXPOSE'],[dispatch('DO_NOT_EXPOSE','zcode:other')]);
  const events=[];
  for(let i=0;i<10000;i++){
    const id='quick-'+i;
    events.push(dispatch(id,dispatches),event('node.judged',id,id,{verdict:'ok',via:'success-declared（1 项）'}),event('node.completed',id,id));
  }
  put(large,[],events);
  fs.writeFileSync(dshFile,JSON.stringify(dsh));writeDb();
  const before=fingerprint(),t0=performance.now();
  const index=await check(),cold=performance.now()-t0;
  const list=index.spaces;
  assert.equal(list.length,5);
  const find=(env,name,n)=>list.find(w=>w.env===env&&w.name===name&&w.members===n);
  const a=find('codex','声场分析',5),b=find('codex','声场分析',1),d=find('dsh','声场分析',2),big=find('codex','基准回归',1);
  assert.deepEqual([a.active,a.pending,b.active,b.pending,d.active,d.pending],[2,2,1,1,1,0]);
  const q=x=>'?env='+x.env+'&space='+x.id;
  const locked=await check(q(a));
  assert.equal(locked.detail.locked,true);
  assert.ok(!JSON.stringify(locked).includes('建模组'));
  const auth={'x-quest-dashboard-key':secret,origin};
  assert.equal(governance(s.home).dashboard(alpha,secret).teams.length,2);
  const detail=(await check(q(a),auth)).detail;
  assert.equal(detail.groups.filter(g=>g.kind==='team').length,2);
  assert.equal(detail.groups.find(g=>g.kind==='other').total,1);
  const once=detail.groups.find(g=>g.kind==='once');
  assert.deepEqual(once.rows.map(r=>r.status).sort(),['delivered','report']);
  const failure=detail.groups.find(g=>g.kind==='jobs').rows.find(r=>r.state==='failed');
  assert.deepEqual([failure.status,failure.exit],['unmet',0]);
  assert.ok(!JSON.stringify(detail).includes('DSH结果'));
  const dshDetail=(await check(q(d))).detail;
  assert.equal(dshDetail.groups.find(g=>g.kind==='once').rows[0].status,'report');
  assert.ok(!JSON.stringify(dshDetail).includes('频响计算'));
  const betaDetail=(await check(q(b))).detail;
  assert.equal(betaDetail.main,null);
  assert.equal(betaDetail.groups.find(g=>g.kind==='jobs').rows.find(r=>r.name==='后处理').state,'blocked');
  assert.equal((await check(q(find('dsh','数据清洗',1)))).detail.groups.find(g=>g.kind==='once').total,0);
  console.log('PASS same-name roots x2, shared root, role/team boundary, multi-team, ungrouped, no main, empty tasks, one-shots and redaction');
  await check('',{'x-quest-token':'wrong'},401);
  await check(q(a),{'x-quest-codex-thread':main},403);
  await check(q(a),{...auth,origin:'https://example.org'},403);
  await check(q(a),{...auth,'x-quest-dashboard-key':'invalid'},403);
  await check(q(a).replace('codex','dsh'),{},404);
  await check(q(d),auth,403);
  await check(q(b),auth,403);
  const go='?go=1&ws='+encodeURIComponent(alpha);
  await check(go,{},403);
  await check(go,{'x-quest-hub-session':spawnId},403);
  assert.deepEqual(await check(go,{'x-quest-hub-session':sid}),{v:1,registered:2,main:true,active:1,pending:0});
  console.log('PASS 401, cross-site, wrong key, actor, wrong scope denied; DSH-only Go counts');
  const times=[];
  const page=await check(q(big));
  assert.equal(page.detail.groups.find(g=>g.kind==='jobs').total,10000);
  assert.equal(page.detail.groups.find(g=>g.kind==='jobs').rows.length,120);
  const small=q(big)+'&since='+page.version;
  for(let i=0;i<40;i++){
    const start=performance.now();
    assert.equal((await check(small)).unchanged,true);
    times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  const perf={node:process.version,os:process.platform,spaces:list.length,tasks:10000,events:30000,
    indexColdMs:+cold.toFixed(2),refreshes:times.length,medianMs:+times[19].toFixed(2),p95Ms:+times[37].toFixed(2),
    responseBytes:Buffer.byteLength(JSON.stringify(page)),unchangedBytes:Buffer.byteLength(JSON.stringify(await check(small)))};
  console.log('PERF',JSON.stringify(perf));
  fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(perf,null,2));
  const presence={at:Date.now(),items:[{cwd:alpha,sessionId:sub,running:true},{cwd:beta,sessionId:sid,running:true},
      {cwd:alpha,sessionId:spawnId,running:true},{cwd:alpha,sessionId:sid,running:false}]};
  const rc=createCodexReceipts({append:()=>assert.fail('unexpected receipt write'),deliver:()=>assert.fail('unexpected wake')});
  const rep=[dispatch('verify',dispatches,'original',{codexReceipt:'queue'}),event('node.completed','verify','original')];
  for(const e of rep)rc.observe(keyOf(alpha),e,true);
  const receipt=rc.delivery(keyOf(alpha),'original');
  assert.equal(receipt.status,'pending');
  const project=createHub({home:s.home,headers:workspaceIndex(s.home),policy:governance(s.home),sessions:()=>presence,
    view:k=>({workspace:Object.values(s.ws).find(w=>keyOf(w)===k),nodes:k===keyOf(alpha)?
      [{id:'verify',attempt:0,job:'original',status:'completed',plan:true}]:[]}),
    ledger:k=>k===keyOf(alpha)?[...rep,...jobs]:[],wsKeyOf:keyOf,normalizeWs:x=>x,delivery:rc.delivery});
  const projected=(await project(new URLSearchParams())).spaces;
  const ds=projected.find(x=>x.env==='dsh'&&x.members===2);
  assert.equal(ds.online,1); // one-shot session is not a second resident
  const receiptPage=await project(new URLSearchParams(q(projected.find(x=>x.env==='codex'&&x.members===5))));
  assert.equal(receiptPage.detail.groups.find(g=>g.kind==='jobs').rows[0].receipt,'pending');
  assert.deepEqual(rc.delivery(keyOf(alpha),'original'),receipt);
  assert.ok(!JSON.stringify(receiptPage).includes(receipt.receiptId));
  console.log('PASS replay-only real receipt model, no fetch or wake; frozen with no job; transient session deduplication');
  const live=async()=> (await project(new URLSearchParams(q(ds)))).detail;
  assert.equal((await live()).main.presence,'unknown');
  assert.equal((await live()).groups.find(g=>g.kind==='other').rows[0].presence,'online');
  presence.at-=121000;
  assert.equal((await live()).main.presence,'expired');
  console.log('PASS injected host cache: fresh, absent and expired');
  // An enabled Codex directory must not depend on the existence of the first plan.
  // A DSH session with the same lossy key is not evidence for a DSH root.
  assert.deepEqual(fingerprint(),before);
  db.spaces[canonical(fresh)]=code(fresh);
  writeDb();
  fs.writeFileSync(dshFile,JSON.stringify({...dsh,[keyOf(fresh)]:dshReg}));
  const registration=fingerprint();
  const spaces=(await check()).spaces;
  const added=spaces.filter(x=>!list.some(y=>x.id===y.id));
  assert.equal(added.length,1,'missing planless Codex workspace or leaked DSH entry');
  const [roster]=added;
  assert.deepEqual([roster.env,roster.members,roster.active,roster.pending,roster.noPlan],['codex',5,0,0,true]);
  const newPage=await check(q(roster));
  assert.equal(newPage.detail.main.role,'main');
  assert.equal(newPage.detail.main.presence,'unknown');
  assert.equal(newPage.detail.main.activity,undefined);
  assert.equal(newPage.detail.locked,true);
  assert.ok(!JSON.stringify(newPage).includes('建模组'));
  assert.equal(newPage.detail.groups.find(g=>g.kind==='locked').total,4);
  await check(q(roster),{...auth,'x-quest-dashboard-key':'invalid'},403);
  await check(q(roster).replace('codex','dsh'),{},404);
  await check('?go=1&ws='+encodeURIComponent(fresh),{'x-quest-hub-session':sid},404);
  const unlocked=(await check(q(roster),auth)).detail;
  assert.deepEqual(unlocked.groups.filter(g=>g.kind==='team').map(g=>g.total),[2,2]);
  assert.equal(unlocked.groups.find(g=>g.kind==='other').total,1);
  assert.equal(unlocked.groups.find(g=>g.kind==='once').total,0);
  assert.ok(!unlocked.groups.some(g=>g.kind==='jobs'));
  assert.equal((await check(q(roster)+'&since='+newPage.version)).unchanged,true);
  if(process.argv.includes('--browser'))await browser({origin,token:s.token,secret,alpha:a.id,beta:b.id,dsh:d.id,roster:roster.id,out});
  assert.deepEqual(fingerprint(),registration);
  assert.equal(fs.existsSync(path.dirname(log(fresh))),false);
  console.log('PASS planless main, 4 roles, locked/unlocked teams, unknown presence, no DSH/Go alias or files created');
  if(process.argv.includes('--go')) {
    const {probeHub}=await import('./check-hub-go.mjs');
    await probeHub({origin,token:s.token,sid,ws:alpha,home:s.home,out});
  }
  assert.deepEqual(fingerprint(),registration);
  assert.ok(!fs.existsSync(file(alpha,'progress.md')));
  assert.ok(!fs.existsSync(file(alpha,'logs')));
  const appendStart=performance.now();
  fs.appendFileSync(log(large),JSON.stringify(dispatch('quick-0',dispatches,'changed'))+'\n');
  const delta=await check(small);
  assert.equal(delta.spaces.find(x=>x.id===big.id).active,1);
  console.log('PASS append and invalidate',Math.round(performance.now()-appendStart),'ms; unchanged governance and ledger, no progress or log creation');
  // Even when the header index is still cached, the same selection must take
  // up the first matching plan without a duplicate or a borrowed DSH task.
  fs.writeFileSync(dshFile,JSON.stringify(dsh));
  put(fresh,['首个任务','别的环境'],[dispatch('首个任务',dispatches),dispatch('别的环境',sid)]);
  const changed=await check(q(roster)+'&since='+newPage.version);
  const current=changed.spaces.filter(x=>x.name===roster.name);
  assert.equal(current.length,1);
  assert.equal(current[0].id,roster.id);
  assert.equal(current[0].active,1);
  assert.ok(!current[0].noPlan);
  assert.equal(changed.detail.main.activity.focus.name,'首个任务');
  assert.equal(changed.detail.groups.find(g=>g.kind==='jobs').total,1);
  delete db.spaces[canonical(fresh)];writeDb();
  await check(q(roster),auth,404);
  assert.equal((await check()).spaces.some(x=>x.id===roster.id),false);
  console.log('PASS first plan on same selection, no duplicate or cross-runtime tasks, registration removal');
  db.spaces={};writeDb();fs.writeFileSync(dshFile,'{}');
  assert.deepEqual((await check()).spaces,[]);
  await check(q(a),auth,404);
  console.log('PASS registration removal, empty directory');
  const gone=canonical(removed);
  db.spaces[gone]=code(removed);writeDb();
  const [willRemove]=(await check()).spaces;
  assert.equal(willRemove.members,5);
  db.spaces[gone].enabled=false;writeDb();
  await check(q(willRemove),auth,404);
  db.spaces[gone].enabled=true;writeDb();
  assert.equal((await check(q(willRemove))).detail.main.role,'main');
  fs.rmdirSync(removed); // empty sandbox root, directory cache must not keep it visible
  await check(q(willRemove),auth,404);
  assert.equal(keyOf(nested),keyOf(dashed));
  db.spaces[canonical(nested)]=code(nested);
  db.spaces[canonical(dashed)]=code(dashed);
  db.spaces[canonical(large)]={...code(large),enabled:false};
  db.spaces[canonical(hidden)]={...code(hidden),enabled:'false'};
  db.spaces[canonical(beta)]={...code(beta),displayPath:alpha};
  db.spaces[canonical(keyFile)]=code(keyFile);
  writeDb();
  assert.deepEqual((await check()).spaces,[]);
  delete db.spaces[canonical(dashed)];writeDb();
  const [sole]=(await check()).spaces;
  assert.equal(sole.name,path.basename(nested));
  // Orphaned events must not be read into the roster without a matching plan.
  fs.mkdirSync(path.dirname(log(dashed)),{recursive:true});
  fs.writeFileSync(log(dashed),JSON.stringify(dispatch('其他目录',dispatches))+'\n');
  const orphan=await check(q(sole));
  assert.equal(orphan.spaces[0].active,0);
  assert.equal(orphan.detail.main.activity,undefined);
  const staleIndex=createHub({home:s.home,headers:async()=>[],policy:governance(s.home),sessions:()=>null,
    view:()=>assert.fail('unverified ledger projection'),ledger:()=>assert.fail('unverified ledger read'),
    delivery:()=>assert.fail('unverified receipt'),wsKeyOf:keyOf,normalizeWs:x=>x});
  assert.equal((await staleIndex(new URLSearchParams())).spaces.length,1);
  put(dashed,['其他目录'],[dispatch('其他目录',dispatches)]);
  assert.deepEqual((await staleIndex(new URLSearchParams())).spaces,[]);
  await check(q(sole),auth,404);
  assert.deepEqual((await check()).spaces,[]);
  console.log('PASS vanished/file roots, disabled and mismatched registrations, colliding keys, orphan ledger and foreign plan');
} finally {
  s.stop();
  if(path.dirname(s.home)===out&&path.basename(s.home).startsWith('quest-test-'))
    fs.rmSync(s.home,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
