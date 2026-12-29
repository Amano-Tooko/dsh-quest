// Real local Quest processes, synthetic workspaces, no accounts or model.
// node tools/check-dsh-flow.mjs [path/to/server.mjs] [path/to/upstream/dsh-Go] [path/to/dsh/lib/bin.js]
// Test sessions are bound to the temporary sandbox only.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {ROOT, SERVER, startSandbox, sleep} from '../tests/lib.mjs';
const mobile=process.env.QUEST_GO_TEST_PACKAGE;
const dir=mobile || path.join(ROOT,'dsh-plugin');
const {apply}=await import(pathToFileURL(path.join(dir,'index.js')));
const pkg=mobile?'dsh-go-quest':'dsh-quest';
import {createWorkflow, project, projection} from '../dsh-plugin/flow.js';
import {statusInbox} from '../lib/status-inbox.mjs';

const {validateJsonSchemaValue}=createRequire(process.env.DSH_TEST_CLI || new URL('../dsh-plugin/index.js',import.meta.url))('@deepseek-ai/dsh-tools');
const server=process.argv[2]?path.resolve(process.argv[2]):SERVER;
const upstream=process.argv[3] && path.resolve(process.argv[3]);
const version=JSON.parse(fs.readFileSync(path.join(path.dirname(server),'package.json'))).version;
assert.match(version,/^\d+\.\d+\.\d+$/);
const out=path.join(ROOT,'qa',mobile?'go-q3':'go-q2',server===SERVER?'candidate':version);
fs.mkdirSync(out,{recursive:true});
const sessionId='session-q2';
const scope={sessionId};
const exec=cwd=>({agent:{id:sessionId,session:{id:sessionId,header:{id:sessionId,cwd}}}});
const fixture=net.createServer();
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const {port}=fixture.address();
await new Promise(resolve=>fixture.close(resolve));
const s=await startSandbox({server,name:'flow-'+randomUUID(),port,wsDirs:['中文 demo','empty'],
  extraConfig:{updateCheck:false,sweepSeconds:3600},seed({home,ws}){
    statusInbox(home).push({wsKey:ws['中文 demo'].replaceAll(':','').replaceAll('/','-'),node:'private',summary:'do-not-echo',verdict:'ok'});
  }});
const ws=s.ws['中文 demo'];
const baseUrl='http://127.0.0.1:'+port;
const query='/api/status?peek=1&ui=1&go=1&ws='+encodeURIComponent(ws);
const snapshot=async()=> (await s.api('GET',query)).json;
const posts=async(route,body)=>{
  const r=await s.api('POST','/api/'+route+'?ws='+encodeURIComponent(ws),body);
  assert.equal(r.status,200,route+' HTTP '+r.status);
  assert.notEqual(r.json.ok,false);
};
async function wait(id,status) {
  for(let i=0;i<200;i++) {
    const n=(await snapshot()).plan.nodes.find(n=>n.id===id);
    if(n?.status===status) return n;
    await sleep(200);
  }
  throw Error(id+' timeout waiting for '+status);
}
const save=(name,obj)=>{
  const raw=JSON.stringify(obj,null,2);
  for(const secret of [ws,s.home,s.token,'private','do-not-echo','RESULT_OK','artifact.md','.cjs','jobId','127.0.0.1'])
    assert.ok(!raw.includes(secret),'projection leaks sandbox data');
  fs.writeFileSync(path.join(out,name+'.json'),raw+'\n');
};
function host(token) {
  const defs={}, tools={}, clean=[];
  const register=(id,def)=>{defs[id]=def};
  const file=path.join(s.home,'test-profile/.dsh/quests/.token');
  if (mobile) {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,token);
  }
  apply({sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.header.cwd})},tools:{register(t){tools[t.name]=t}},inject:(_,fn)=>fn({
    dshGo:{strip:register,panel:register,dock:register},on:(_,cb)=>clean.push(cb),
  })},{token,baseUrl});
  if (mobile) assert.deepEqual(Object.keys(tools).sort(),['quest_go_verify','quest_verdicts']);
  const watch=(id,sc)=>{
    let last;
    clean.push(defs[id].data(sc,x=>last=x));
    return ()=>last;
  };
  return {defs,tool:tools.quest_verdicts,watch,stop:()=>{
    clean.forEach(fn=>fn());
    if (mobile) fs.writeFileSync(file,s.token);
  }};
}
async function read(tool,dir=ws) {
  const v=await tool.execute({},exec(dir));
  assert.deepEqual(validateJsonSchemaValue(tool.output.schema,v),[]);
  return v;
}
function card(tool,v) {
  const meta=tool.output.presentationMeta({},v);
  assert(Buffer.byteLength(JSON.stringify(meta))<=8192);
  return meta['dsh-go/view'];
}
async function native() {
  const lib=path.join(upstream,'runtime/bridge/dsh-go-bridge/lib/native');
  const load=name=>import(pathToFileURL(path.join(lib,name+'.js')));
  const {NativeCore}=await load('core'),{LIMITS}=await load('limits'),{normalizeScope}=await load('util');
  const entry={options:{name:path.join(dir,'index.js')},parent:{tree:{ctx:{baseUrl:pathToFileURL(dir+'/').href}}}};
  entry.fiber={uid:1,entry,parent:{fiber:null}};
  const core=new NativeCore({get:k=>k==='loader'?{entries:()=>[entry]}:undefined},LIMITS,'test');
  const caller={fiber:{parent:{fiber:entry.fiber}},effect:fn=>fn()};
  const bridge=Object.fromEntries(['strip','panel','dock'].map(k=>[k,(...args)=>core.service[k].call({ctx:caller},...args)]));
  let tool,dispose;
  try {
    apply({sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.header.cwd})},tools:{register(t){if(t.name==='quest_verdicts')tool=t}},
      inject:(_,fn)=>fn({on:(_,cb)=>dispose=cb,dshGo:bridge})},{token:s.token,baseUrl});
    const panel=core.feed(pkg,'workflow','panel',normalizeScope(scope),'zh-CN');
    const other=core.feed(pkg,'workflow','panel',normalizeScope({sessionId:'other'}),'zh-CN');
    const dock=core.feed(pkg,'workflow-dock','dock',normalizeScope(scope),'zh-CN');
    await read(tool);
    await sleep(600);
    assert.equal(panel.data.rows.length,3);
    assert.equal(other.data.rows.length,0);
    assert.equal(dock.data.caption,panel.data.caption);
    assert.equal(panel.data.rows[1].trailing,'未满足验收条件');
    console.log('PASS upstream NativeCore (simulated loader), scoped feed + dock');
  } finally {dispose?.();core.dispose()}
}
try {
  process.env.USERPROFILE=process.env.HOME=mobile?path.join(s.home,'test-profile'):s.home;
  const ids=['prep','solve','report'];
  const node=(id,i)=>[
    '---node: '+id+'---','command: node '+id+'.cjs','cwd: '+ws,
    mobile && id==='solve'?'success: 日志尾含 "RESULT_OK" 且产出 artifact.md':'success: "RESULT_OK"','expect_minutes: 3','auto_fix: false',
    i?'after: '+ids[i-1]:'',
  ].join('\n');
  const script=(id,good)=>fs.writeFileSync(path.join(ws,id+'.cjs'),
    mobile?'setTimeout(()=>{'+(id==='solve' && good?'require("node:fs").writeFileSync("artifact.md","done");':'')+
      'console.log("RESULT_OK")},1400)':'setTimeout(()=>console.log("'+(good?'RESULT_OK':'MISSING')+'"),1400)');
  for (const id of ids) script(id,id!=='solve');
  await posts('plan',{markdown:'title: Flow QA\nworkspace: '+ws+'\n'+ids.map(node).join('\n')});
  const h=host(s.token), panel=h.watch('workflow',scope), dock=h.watch('workflow-dock',scope);
  const other=h.watch('workflow',{sessionId:'other'}), actions=h.defs.workflow.actions;
  assert.equal(other().rows.length,0);
  assert.deepEqual(h.defs['workflow-dock'].actions.open(),{open:'panel:workflow'});
  await posts('dispatch',{node:'prep'});
  await wait('prep','running');
  const live=await read(h.tool);
  assert.equal(live.flow.rows[0].trailing,'执行中');
  save('running',card(h.tool,live));
  const bad=await wait('solve','failed'), frozen=await wait('report','frozen');
  assert.equal(frozen.jobId,undefined);
  assert.equal(bad.exitCode,0);
  assert.equal(bad.verdict,'suspect');
  const before=await snapshot();
  assert.equal(before.questVersion,version);
  assert.ok(before.unread.some(r=>r.summary==='do-not-echo'));
  const dir=path.join(s.home,ws.replaceAll(':','').replaceAll('/','-'));
  const changes=()=>['progress.md','ledger.jsonl'].map(f=>fs.statSync(path.join(dir,f),{throwIfNoEntry:false})?.mtimeMs);
  const mtime=changes();
  const result=await read(h.tool);
  console.log(version,'failed case',JSON.stringify(result));
  assert.deepEqual(result.flow.rows.map(r=>r.trailing),['验收通过','未满足验收条件','已冻结']);
  assert.equal(result.flow.passed,1);
  assert.equal(result.flow.frozen,1);
  assert.equal(result.summary.errors,1);
  assert.match(result.flow.rows[1].subtitle,/退出 0/);
  if (mobile) {
    assert.equal(fs.existsSync(path.join(ws,'artifact.md')),false);
    assert.match(bad.judgeDetail,/^未找到 artifact\.md/);
    assert.match(result.flow.rows[1].subtitle,/未找到约定产物/);
  }
  assert.match(result.flow.rows[2].subtitle,/#02 失败/);
  assert.equal(other().rows.length,0);
  assert.equal(dock().caption,panel().caption);
  save('failed',card(h.tool,result));
  save('tool-meta',h.tool.output.presentationMeta({},result));
  save('snapshot',result);
  save('workflow',h.defs.workflow.view());
  save('dock',h.defs['workflow-dock'].view());
  const selected=panel().rows[1].action.args;
  actions.detail(scope,{value:selected});
  assert.match(panel().detail,/退出 0/);
  save('sheet-data',panel());
  await actions.refresh(scope);
  assert.match(actions.detail(scope,{value:selected}).toast,/变化/);
  assert.equal(panel().rows.length,3);
  if (upstream) await native();
  if (process.argv[4]) {
    const {checkHost}=await import('./check-dsh-flow-host.mjs');
    const options={cli:path.resolve(process.argv[4]),upstream,ws,token:s.token,baseUrl,home:s.home,expected:card(h.tool,result)};
    await checkHost(options);
    if (mobile && server===SERVER) {
      for (const coexist of ['mobile-first','legacy-first']) await checkHost({...options,coexist});
    }
  }
  assert.deepEqual((await snapshot()).unread,before.unread);
  assert.deepEqual(changes(),mtime);
  console.log('PASS failures, exit 0, frozen, session isolation, stale row rejected, inbox & files unchanged');
  const denied=host('invalid-test-only');
  const locked=denied.watch('workflow',scope);
  const no=await read(denied.tool);
  assert.equal(no.summary,undefined);
  assert.match(no.notice,/无权/);
  assert.equal(locked().rows.length,0);
  save('denied',no);
  denied.stop();
  const empty=await read(h.tool,s.ws.empty);
  assert.equal(empty.flow,undefined);
  assert.equal(panel().rows.length,0);
  assert.ok(empty.notice);
  save('empty',empty);
  console.log('PASS wrong token + empty workspace',no.notice,empty.notice);
  script('solve',true);
  await posts('dispatch',{node:'solve'});
  await wait('report','completed');
  const ok=await read(h.tool);
  if (mobile) {
    assert.equal(fs.readFileSync(path.join(ws,'artifact.md'),'utf8'),'done');
    assert.doesNotMatch(ok.flow.rows[1].subtitle,/未找到/);
    assert.ok((await wait('report','completed')).jobId);
  }
  assert.equal(ok.flow.done,3);
  assert.equal(ok.flow.passed,3);
  assert.equal(ok.flow.frozen,0);
  assert.equal(ok.summary.errors,0);
  save('success',card(h.tool,ok));
  save('recovered',ok);
  console.log('PASS recovery',panel().caption);
  h.stop();
  const n={id:'private',inPlan:true,after:[],status:'completed',exitCode:0,verdict:'ok'};
  const rows=project({nodes:['codex-turn','codex-delivery','exit-code-0'].map((via,i)=>({...n,id:'n'+i,via}))});
  assert.equal(rows.passed,0);
  assert.deepEqual(rows.rows.map(r=>r.trailing),['仅报告','待主验收','完成 · 未核实判据']);
  const preflight=project({nodes:[
    {...n,status:'failed',exitCode:undefined,verdict:'preflight-failed'},
    {...n,id:'private_next',status:'pending',exitCode:undefined,verdict:undefined,after:[n.id]},
  ]});
  assert.equal(preflight.rows[0].trailing,'前置检查失败');
  assert.equal(preflight.rows[1].subtitle,'依赖 #01 失败');
  assert.equal(preflight.rows[1].trailing,'等待');
  save('preflight-synthetic',preflight);
  assert.equal(project({nodes:[n,n]}),undefined);
  assert.equal(project({nodes:[{...n,after:[n.id]}]}),undefined);
  assert.equal(projection({plan:{workspace:s.ws.empty,nodes:[n]}},ws)[0],undefined);
  const plan={nodes:Array.from({length:130},(_,i)=>({...n,id:'secret-'+i,after:i?['secret-'+(i-1)]:[]}))};
  const b={controller:new AbortController(),ws};
  const w=createWorkflow(new Map([[sessionId,b]]),()=>assert.fail('no I/O for paging'));
  let def, data;
  w.register({panel:(_,x)=>def=x});
  const off=def.data(scope,x=>data=x);
  const old=w.begin(sessionId,b);
  w.begin(sessionId,b)(project(plan));
  assert.equal(old(),false);
  assert.equal(data.rows.length,6);
  def.actions.next(scope);
  assert.equal(data.rows[0].title,'#07 节点');
  assert.match(data.page,/前 120/);
  assert.equal(JSON.stringify(data).includes('secret'),false);
  off();w.dispose();
  console.log('PASS synthetic preflight dependency, pagination, limits, malformed graph, late response, unmapped names, report-only & pending-parent');
  save('checks',{version,tool:'quest_verdicts',data:'isolated scripts',live:live.flow.rows[0].trailing,
    ...(mobile?{plugin:pkg,outputMarker:true,missingArtifact:true,artifactAfterRetry:true}:{}),
    solve:{exit:bad.exitCode,status:bad.status,verdict:bad.verdict},
    report:{status:frozen.status,dispatched:Boolean(frozen.jobId)},recovered:ok.flow.passed,
    preserved:['unread','progress.md','ledger.jsonl'],stockBridgeCore:Boolean(upstream),
    localDshHttpAndWs:Boolean(process.argv[4]),caller:'synthetic',phone:false});
} finally {s.stop()}
