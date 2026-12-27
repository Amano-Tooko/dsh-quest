// Local, read-only directory. Never call profile(), loadConvergeState(), the
// session RPC, or receipt list/fetched here: those paths can advance state.
import fs from 'node:fs';
import path from 'node:path';
import {createHmac,randomBytes} from 'node:crypto';
import {bounded,signature,workspaceHeader} from './workbench.mjs';
import {threadIdPattern} from './codex-receipts.mjs';

const dsh = id => typeof id==='string' && /^session-[a-zA-Z0-9_-]{1,120}$/.test(id);
const codex = id => typeof id==='string' && threadIdPattern.test(id);
const fold = s => process.platform==='win32'?s.toLowerCase():s;
const role = r => ['worker','reviewer','main-assistant','fixer','researcher'].includes(r)?r:'member';
const label = (s,alt) => typeof s==='string' && /^[\p{L}\p{N} _.-]{1,28}$/u.test(s) &&
  !/token|secret|password|api.?key|session-|[a-z0-9_-]{21}|\d{7}|^\./i.test(s) ? s : alt;
const tick = a => Number.isFinite(a)?a:(Date.parse(a)||0);
const deny = status => {throw Object.assign(Error('unavailable'),{hubStatus:status})};
const weight = {running:0,human:1,failed:2,blocked:3,queued:4,expired:5,unknown:6,done:7,closed:8};
const order = (a,b)=>weight[a.state]-weight[b.state] || b.time-a.time;
const needs = t => ['failed','human','blocked'].includes(t.state);
const bucket = () => ({tasks:[],by:new Map(),active:0,pending:0});
const receipts = new Set(['pending','queued','failed','sending','uncertain','unavailable','pull','fetched','ready']);
const safeFile = file => {
  const s=fs.lstatSync(file,{throwIfNoEntry:false});
  if(s && !s.isFile()) deny(503);
  return s?[s.ino,s.size,s.mtimeMs,s.ctimeMs].join('/'):'-';
};
function outcome(n){
  if(n.verificationState==='pending-parent'||n.verdict==='delivered')return 'delivered';
  if(n.verificationState==='report-only' || n.status==='completed' && n.via==='codex-turn')return 'report';
  if(n.verdict==='preflight-failed')return 'preflight';
  if(n.verdict==='suspect')return 'unmet';
  if(n.status==='failed'||n.status==='timeout')return 'failed';
  if(n.status==='completed' && n.verdict==='ok'){
    if(n.verificationState==='passed'||/^success-declared（[1-9]\d* 项）$/.test(n.via))return 'passed';
    return 'complete';
  }
  return 'unknown';
}
function stage(n){
  if(n.status==='running')return n.exited?'queued':'running';
  if(n.verdict==='delivered'||n.verificationState==='pending-parent'||
      (n.status==='ready' && n.manual))return 'human';
  if(n.stopped || n.status==='failed'||n.status==='timeout')return 'failed';
  return ({completed:'done',frozen:'blocked',ready:'queued',pending:'queued',skipped:'closed',cancelled:'closed'})[n.status]||'unknown';
}

export function createHub({home,headers,policy,sessions,view,ledger,delivery,normalizeWs,wsKeyOf,now=Date.now}) {
  const salt=randomBytes(32);
  const tag=(...parts)=>createHmac('sha256',salt).update(JSON.stringify(parts)).digest('hex').slice(0,16);
  const canonical=p=>fold(path.resolve(normalizeWs(p)));
  const aggregates=new Map();
  const dshFile=path.join(home,'converge-state.json'),codexFile=path.join(home,'codex-governance.json');
  let directory;
  function registered(){
    const stamp=safeFile(dshFile)+'|'+safeFile(codexFile);
    if(directory?.stamp===stamp)return directory;
    const state=fs.existsSync(dshFile)?JSON.parse(fs.readFileSync(dshFile,'utf8')):{};
    const windows=new Map(),spaces=new Map(),conflicts=new Set();
    function put(map,key,row){
      const k=fold(key);
      if(map.has(k))conflicts.add(k);
      map.set(k,row);
    }
    for(const [key,row] of Object.entries(state))put(windows,key,row);
    for(const s of policy.hubDirectory()){
      if(typeof s.display!=='string'||!path.isAbsolute(s.display)||!path.isAbsolute(s.root)||
          canonical(s.root)!==canonical(s.display)||fold(wsKeyOf(s.root))!==fold(wsKeyOf(s.display)))continue;
      put(spaces,wsKeyOf(s.display),s);
    }
    return directory={stamp,windows,spaces,conflicts};
  }

  // Governance stores the native real path as its key. Recheck the actual
  // directory on each request, even when the registration file hasn't changed.
  function trustedRoot(ws){
    if(process.platform==='win32' && !/^[a-z]:[\\/]/i.test(ws))return false;
    try {
      return fs.lstatSync(ws).isDirectory() && fold(fs.realpathSync.native(ws))===ws;
    } catch { return false; }
  }

  // Reuse the workbench's current-attempt projection, including retry,
  // archival and late-event filtering. The ledger array is already parsed.
  function aggregate(key,ws) {
    const dir=path.join(home,key);
    const stat=fs.lstatSync(dir,{throwIfNoEntry:false});
    if(stat && !stat.isDirectory())return;
    const plan=path.join(dir,'plan.md');
    const planStamp=stat?safeFile(plan):'-';
    if(planStamp==='-'){
      // No plan means no authenticated ledger mapping. Don't touch orphaned
      // events or synthesize a DSH workspace from a Codex registration.
      return {codex:{...bucket(),noPlan:true}};
    }
    const prior=aggregates.get(key);
    // A newly created or replaced plan can precede the cached index. Check
    // its own header before touching the ledger, including on key collisions.
    if(prior?.planStamp!==planStamp || prior.ws!==ws){
      const buf=Buffer.alloc(4096),fd=fs.openSync(plan,'r');
      try {
        const {workspace}=workspaceHeader(buf.subarray(0,fs.readSync(fd,buf)).toString());
        if(!workspace || !path.isAbsolute(normalizeWs(workspace)) ||
            canonical(workspace)!==ws || fold(wsKeyOf(workspace))!==fold(key))return;
      } finally { fs.closeSync(fd); }
    }
    safeFile(path.join(dir,'ledger.jsonl'));
    const rev=signature(dir);
    if(prior?.planStamp===planStamp && prior.rev===rev && prior.ws===ws && !(prior.next<=now()))return prior;
    const data=view(key);
    if(!data.workspace || canonical(data.workspace)!==ws || fold(wsKeyOf(data.workspace))!==fold(key))return;
    const lines=ledger(key), spawn=new Map(), exits=new Map(), staged=new Map();
    for(const e of lines){
      if(!e)continue;
      if(e.t==='node.exited' && e.jobId && Number.isSafeInteger(e.code))
        exits.set(JSON.stringify([e.node,e.jobId]),e.code);
      if(e.t==='plan.archived'||e.t==='plan.reloaded'||(e.t==='plan.created'&&!e.quick))staged.clear();
      if(e.t==='node.frozen'||e.t==='node.ready')staged.set(e.node,e);
      if(e.t==='node.unfrozen'||e.t==='node.dispatched')staged.delete(e.node);
    }
    const result={ws,rev,planStamp,codex:bucket(),dsh:bucket()};
    function add(env,actor,job,task){
      const group=result[env];
      const id=tag(env,ws,task.kind,job);
      const row={...task,id,ref:id.slice(0,5).toUpperCase()};
      group.tasks.push(row);
      if(row.state==='running')group.active++;
      if(needs(row))group.pending++;
      if(!actor)return;
      const m=group.by.get(actor)||{total:0,done:0};
      m.total++;
      if(row.state==='done')m.done++;
      if(!m.focus||order(row,m.focus)<0)m.focus=row;
      group.by.set(actor,m);
    }
    for(const n of data.nodes){
      const e=lines[n.attempt] || (n.plan && ['frozen','ready'].includes(n.status) && staged.get(n.id));
      if(!e || e.node!==n.id || (n.job && n.job!==e.jobId))continue;
      const source=e.dispatchedBy;
      const owner=typeof source==='string'&&source.startsWith('codex:')?source.slice(6):'';
      const env=e.codexWorker||codex(owner)?'codex':dsh(source)?'dsh':null;
      if(!env)continue; // no owner inference from cwd, name, timestamps or a stale previous job
      const receipt=n.job && env==='codex'?delivery(key,n.job):null;
      const kind=e.codexWorker?'worker':n.plan?'plan':'quick';
      add(env,env==='codex'?owner:source,[n.id,n.job,n.attempt],{
        kind,role:kind==='worker'?role(n.role):'job',status:outcome(n),state:stage(n),
        name:kind==='plan'?label(n.id,'计划节点'):kind==='worker'?'一次性工人':'单发任务',
        time:tick(n.judgmentAt||n.started||e.at),exit:n.job?exits.get(JSON.stringify([n.id,n.job])):undefined,
        retries:n.retries||0,receipt:receipt?.fetchedAt?'fetched':receipts.has(receipt?.status)?receipt.status:undefined,
      });
    }
    result.dsh.transient=new Set();
    for(const e of lines){
      if(!e?.spawnId)continue;
      if(e.t==='spawn.created' && dsh(e.sessionId))result.dsh.transient.add(e.sessionId);
      if(e.t==='spawn.created')spawn.set(e.spawnId,{from:e.by,at:tick(e.at),state:'running',deadline:e.deadlineAt});
      const row=spawn.get(e.spawnId);
      if(!row)continue;
      if(e.t==='spawn.reported')row.state='done';
      if(e.t==='spawn.overdue'&&row.state==='running')row.state='expired';
      if(e.t==='spawn.closed')row.state='closed';
      row.at=tick(e.at)||row.at;
    }
    for(const [id,r] of spawn){
      if(r.state==='running' && r.deadline){
        if(r.deadline<=now())r.state='expired';
        else result.next=Math.min(result.next||Infinity,r.deadline);
      }
      if(r.from && !dsh(r.from))continue;
      add('dsh',dsh(r.from)?r.from:null,id,{kind:'spawn',role:'member',name:'一次性子任务',
        time:r.at,state:r.state,status:r.state==='done'?'report':'unknown'});
    }
    for(const b of [result.codex,result.dsh])b.tasks.sort(order);
    return bounded(aggregates,key,result,128);
  }

  function roster(env,reg){
    const valid=env==='codex'?codex:dsh;
    const main=env==='codex'?reg?.main:reg?.mainSessionId;
    const roles=new Map();
    for(const [key,value] of Object.entries(reg?.roles||{})){
      const actor=env==='codex'?key:value?.holder;
      if(valid(actor) && actor!==main)roles.set(actor,role(env==='codex'?value:key));
    }
    return {main:valid(main)?main:null,roles};
  }
  function details(info,unlock){
    const {env,id,reg,r,b,online,stale,ws}=info;
    const teams=env==='codex' && unlock?policy.dashboard(ws,unlock).teams:null;
    const person=(actor,job)=>{
      const identifier=tag(id,actor);
      const actions=b.by.get(actor);
      const presence=env==='codex'?'unknown':stale?'expired':
        online.has(actor)?'online':'unknown';
      return {id:identifier,ref:identifier.slice(0,5).toUpperCase(),role:job,kind:'session',presence,
        registered:job!=='external',state:presence==='online'?'online':presence==='expired'?'expired':'unknown',
        activity:actions};
    };
    const people=new Map([...r.roles].map(([a,j])=>[a,person(a,j)]));
    const groups=[],assigned=new Set();
    const group=(kind,title,rows,total=rows.length,uid=kind)=>{
      groups.push({kind,id:tag(id,uid),title,rows:rows.slice(0,120),total});
    };
    for(const t of teams||[]){
      const rows=[];
      for(const a of Object.keys(t.members||{})){
        if(people.has(a)){rows.push(people.get(a));assigned.add(a)}
      }
      group('team',label(t.name,'工作组'),rows,rows.length,t.id);
    }
    const locked=env==='codex' && !teams;
    const members=[...people].filter(([a])=>!assigned.has(a)).map(([,row])=>row);
    group(locked?'locked':'other',locked?'已登记 · 分组未解锁':'未分组',members);
    if(env==='dsh'){
      const outer=[...online].filter(a=>a!==r.main&&!people.has(a)).map(a=>person(a,'external'));
      if(outer.length)group('external','未登记 · 仅活动快照',outer);
    }
    const once=[],jobs=[];
    for(const task of b.tasks) (task.kind==='spawn'||task.kind==='worker'?once:jobs).push(task);
    group('once','一次性任务',once);
    if(jobs.length)group('jobs','后台任务',jobs);
    return {id,env,locked,keyConfigured:!!reg?.configured,
      main:r.main?person(r.main,'main'):null,groups,stale:env==='dsh'&&stale};
  }

  return async function query(params,key,sid) {
    const go=params.get('go')==='1', selected=params.get('space'), env=params.get('env');
    const target=params.get('ws');
    if(go && (key || !dsh(sid) || !target || !path.isAbsolute(normalizeWs(target))))deny(403);
    if(!go && (sid || (key && (!selected||env!=='codex'))))deny(403);
    const all=await headers(), {windows,spaces,conflicts}=registered();
    const fresh=sessions(),online=new Map();
    const stale=!!fresh?.at && now()-fresh.at>120000;
    if(!stale && Array.isArray(fresh?.items)){
      for(const item of fresh.items){
        if(item?.running!==true || item.archived || !dsh(item.sessionId) || !path.isAbsolute(normalizeWs(item.cwd)))continue;
        const w=canonical(item.cwd);
        if(!online.has(w))online.set(w,new Set());
        online.get(w).add(item.sessionId);
      }
    }
    const spacesOut=[];
    let match;
    // Prefer real plan headers. Also consider enabled Codex roots that have
    // never created a plan or appeared since the five-second index snapshot.
    // Only a plan header may associate a lossy DSH key with a filesystem root.
    const candidates=go?all:all.concat([...spaces.values()].map(s=>({
      workspace:s.display,wsKey:wsKeyOf(s.display),codexOnly:true
    })));
    const visited=new Set();
    for(const row of candidates){
      if(!row.workspace || !path.isAbsolute(normalizeWs(row.workspace)) || row.junk)continue;
      const k=fold(row.wsKey),ws=canonical(row.workspace);
      if(!k || conflicts.has(k) || fold(wsKeyOf(row.workspace))!==k || visited.has(k))continue;
      visited.add(k);
      if(go && ws!==canonical(target))continue;
      const registeredRoot=spaces.get(k)?.root;
      if(registeredRoot && registeredRoot!==ws)continue;
      let projection;
      for(const runtime of go?['dsh']:row.codexOnly?['codex']:['codex','dsh']){
        const reg=runtime==='codex'?spaces.get(k):windows.get(k);
        if(runtime==='codex' && !reg)continue;
        const r=roster(runtime,reg),live=online.get(ws)||new Set();
        if(runtime==='dsh'&&!r.main&&!r.roles.size&&!live.size)continue;
        if(go && r.main!==sid&&!r.roles.has(sid))deny(403);
        if(!projection){
          if(!trustedRoot(ws))break;
          projection=aggregate(row.wsKey,ws);
          if(!projection)break;
        }
        const b=projection[runtime];
        if(!b)continue;
        if(runtime==='dsh'){
          for(const actor of b.transient)if(actor!==r.main&&!r.roles.has(actor))live.delete(actor);
          if(!r.main&&!r.roles.size&&!live.size)continue;
        }
        const gates=runtime==='codex'?reg.gates.filter(t=>t>now()).length:0;
        const pending=gates+b.pending;
        if(go)return {v:1,registered:r.roles.size+Number(!!r.main),main:!!r.main,active:b.active,pending};
        const id=tag(runtime,ws);
        spacesOut.push({id,env:runtime,name:label(path.basename(ws),'工作区'),ref:id.slice(0,4).toUpperCase(),
          members:r.roles.size+Number(!!r.main),active:b.active,pending,gates,noPlan:b.noPlan,online:runtime==='dsh'?live.size:undefined});
        if(id===selected && runtime===env)match={id,env,reg,r,b,online:live,stale,ws};
      }
    }
    if(go || (selected&&!match))deny(404);
    const detail=match?details(match,key):null;
    const version=tag(spacesOut,detail);
    if(params.get('since')===version)return {version,unchanged:true};
    return {v:1,version,spaces:spacesOut,detail};
  };
}
