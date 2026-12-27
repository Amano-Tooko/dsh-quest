import path from 'node:path';

// A projection of /api/status. No raw IDs, commands, logs, workspace names,
// artifact paths, tool text or user-supplied action arguments reach the view.
const states = new Map(Object.entries({
  running:'执行中', pending:'等待', ready:'待派发', draft:'草稿', frozen:'冻结',
  completed:'完成', failed:'失败', cancelled:'取消', timeout:'超时', skipped:'跳过',
}));
const failureReasons=new Map(Object.entries({
  'strict-unverified':'证据未核实', 'strict-unmet':'实测不达标',
  suspect:'未满足验收条件', 'preflight-failed':'前置检查失败',
  crashed:'进程异常', 'startup-failed':'启动失败',
}));
const names = new Map(Object.entries({
  prep:'准备', model:'建模', mesh:'网格', solve:'求解', check:'检查',
  verify:'验收', report:'报告', post:'后处理', export:'导出', render:'绘图',
}));
const num = i => String(i+1).padStart(2,'0');
const pageSize = 6;
const limit = 120;
export function judgment(n) {
  if (n.status==='failed' && n.verdict==='suspect' && failureReasons.has(n.via) && n.via.startsWith('strict-')) return n.via;
  const state=n.codexWorker?.verification?.state ?? n.verificationState;
  if (n.status==='completed') {
    if (state==='failed') return 'suspect';
    if (state==='pending-parent'||n.verdict==='delivered'||n.via==='codex-delivery') return 'delivered';
    if (state==='report-only'||n.via==='codex-turn') return 'report-only';
    if (n.verdict==='ok') {
      if (n.via==='exit-code-0') return 'exit-only';
      // Match only complete positive evidence from this execution. In particular
      // success-declared（未核实:...） is lifecycle success, not a checked metric.
      const checked=/^success-declared（[1-9]\d* 项）$/.test(n.via) ||
        (n.via==='codex-checks' && state==='passed');
      return checked && n.exitCode===0 ? 'verified' : 'unverified';
    }
  }
  if (n.verdict==='verified' || n.verdict==='ok') return;
  return n.verdict;
}
function describe(n) {
  const v=judgment(n), status=states.get(n.status) || '未知';
  if (n.status==='frozen') return ['已冻结','warn'];
  if (n.status==='timeout') return ['执行超时','bad'];
  if (n.status==='failed') return [failureReasons.get(v)||'执行失败','bad'];
  if (n.status==='completed') {
    if (v==='report-only') return ['仅报告','warn'];
    if (v==='delivered') return ['待主验收','warn'];
    if (v==='verified') return ['验收通过','good'];
    if (failureReasons.has(v)) return [failureReasons.get(v),'bad'];
    return [v==='unverified'||v==='exit-only'?'完成 · 未核实判据':'待核对','warn'];
  }
  return [status,n.status==='running'?'info':'muted'];
}

// status sorts rows by state. Use a deterministic topological order instead.
// Distinct node names never leave this function, even when they look harmless.
export function project(plan) {
  if (!Array.isArray(plan?.nodes)) return;
  const nodes=plan.nodes.filter(n=>n?.inPlan===true);
  if (!nodes.length) return;
  const byId=new Map(), inbound=new Map(), edges=new Map();
  for (const n of nodes) {
    if (typeof n.id!=='string'||!n.id||byId.has(n.id)||!Array.isArray(n.after)) return;
    byId.set(n.id,n);
    edges.set(n.id,[]);
  }
  for (const n of nodes) {
    let degree=0;
    for(const parent of n.after) {
      if(typeof parent!=='string') return;
      if(!edges.has(parent)) continue;
      edges.get(parent).push(n.id);
      degree++;
    }
    inbound.set(n.id,degree);
  }
  const ids=[...byId.keys()].sort();
  const order=ids.filter(id=>!inbound.get(id));
  for (let i=0;i<order.length;i++) {
    for(const child of edges.get(order[i]).sort()) {
      const left=inbound.get(child)-1;
      inbound.set(child,left);
      if (!left) order.push(child);
    }
  }
  if (nodes.length!==order.length) return;
  const refs=new Map(order.map((id,i)=>[id,num(i)]));
  let done=0, passed=0, frozen=0;
  const rows=[];
  for(const id of order) {
    const n=byId.get(id), [outcome,tone]=describe(n);
    if (n.status==='completed') done++;
    if (tone==='good') passed++;
    if (n.status==='frozen') frozen++;
    if (nodes.length>limit && rows.length>=limit) continue;
    const status=states.get(n.status)||'未知';
    const exit=Number.isSafeInteger(n.exitCode)?'退出 '+n.exitCode:'';
    // Released hosts supply judgeDetail. New projections send only a Boolean.
    const missing=n.status==='failed' && n.verdict==='suspect' && n.via==='success-claim-failed' &&
      (n.missingArtifact===true || /^未找到 /.test(n.judgeDetail || ''));
    const evidence=missing?'未找到约定产物':'';
    const dep=n.after.slice(0,4).map(p=>refs.has(p)?'#'+refs.get(p)+' '+(states.get(byId.get(p).status)||'未知'):'未找到上游');
    const deps=dep.length?'依赖 '+dep.join('、')+(n.after.length>4?' 等 '+n.after.length+' 项':''):'无前置';
    const cost=Number.isSafeInteger(n.runSeconds)&&n.runSeconds>=0?n.runSeconds+' 秒':'';
    const title='#'+refs.get(id)+' '+(names.get(id.toLowerCase())||'节点');
    rows.push({title,trailing:outcome,tone,subtitle:[exit,evidence,deps].filter(Boolean).join(' · '),
      detail:[title,status===outcome || n.status==='frozen'?'':status,exit,evidence,cost,outcome].filter(Boolean).join(' · ')+'\n'+deps});
  }
  return {total:nodes.length,done,passed,frozen,rows};
}
export const flowProperties={
  total:{type:'number'},done:{type:'number'},passed:{type:'number'},frozen:{type:'number'},
  rows:{type:'array',items:{type:'object',additionalProperties:false,properties:{
    title:{type:'string'},subtitle:{type:'string'},tone:{type:'string'},trailing:{type:'string'},detail:{type:'string'},
  }}},
};
export function caption(flow) {
  return '计划快照 · 完成 '+flow.done+'/'+flow.total+' · 验收通过 '+flow.passed+' · 冻结 '+flow.frozen;
}
const displayRow=({title,subtitle,trailing,tone})=>({title,subtitle,trailing,tone});
export function flowBlocks(flow) {
  if (!flow?.rows?.length) return [];
  return [
    {type:'progress',value:flow.done,max:flow.total,label:caption(flow),caption:'按节点完成数统计'},
    {type:'list',items:flow.rows.slice(0,pageSize).map(displayRow)},
    ...(flow.total>pageSize?[{type:'text',tone:'muted',text:'仅列前 6 项 · 在插件面板查看工作流'}]:[]),
  ];
}
const bind=key=>({$:'data.'+key});
const message=text=>({type:'text',text});
const buttons=items=>({type:'actions',items:items.map(([label,action])=>({label,action}))});
export const workflowView={type:'stack',title:'Quest · 工作流',children:[
  message(bind('caption')),
  {type:'list',items:bind('rows')},
  {type:'callout',tone:'info',text:bind('detail')},
  {type:'text',tone:'muted',text:bind('page')},
  buttons([['上一页','prev'],['下一页','next'],['刷新','refresh']]),
]};
export const dockView={type:'stack',children:[
  message(bind('caption')),buttons([['查看工作流','open']]),
]};

// Retain only the projection per bound chat. A tool result or a deliberate
// refresh replaces it. Neither subscribing nor paging queries the ledger.
export function createWorkflow(addresses,read) {
  const listeners=new Map();
  let sequence=0;
  function data(id) {
    const b=addresses.get(id), f=b?.flow;
    if (!f) return {caption:b?.message||'请先在本会话调用 quest_verdicts',rows:[],
      detail:'仅显示已核对工作区的当前计划',page:'无可用快照'};
    const start=b.page*pageSize;
    return {
      caption:caption(f),
      rows:f.rows.slice(start,start+pageSize).map((row,i)=>({
        ...displayRow(row),action:{id:'detail',args:{index:start+i,revision:b.revision}},
      })),
      detail:f.rows[b.selected]?.detail || '点击节点查看执行结果与上游状态',
      page:'快照 · 第 '+(b.page+1)+' / '+Math.ceil(f.rows.length/pageSize)+' 页'+
        (f.total>limit?' · 仅列前 '+limit+' 项':'')+' · 重新查询可更新',
    };
  }
  function publish(id) {
    for (const send of listeners.get(id)||[]) {
      try { send(data(id)); } catch { /* host disposed */ }
    }
  }
  function subscribe(scope,send) {
    const id=scope?.sessionId;
    if (!id) {send(data());return ()=>{}}
    if(!listeners.has(id)) listeners.set(id,new Set());
    const set=listeners.get(id);
    set.add(send);
    send(data(id));
    return ()=>{
      set.delete(send);
      if(!set.size && listeners.get(id)===set) listeners.delete(id);
    };
  }
  function begin(id,b) {
    const seq=++sequence;
    b.latest=seq;
    b.refresh?.abort();
    return (flow,message)=>{
      if (addresses.get(id)!==b || b.latest!==seq || b.controller.signal.aborted) return false;
      Object.assign(b,{flow,message,revision:seq,page:0,selected:-1});
      publish(id);
      return true;
    };
  }
  function move(scope,delta) {
    const id=scope?.sessionId, b=addresses.get(id);
    if (!b?.flow) return {toast:'请先查询计划'};
    if (b.page+delta<0 || (b.page+delta)*pageSize>=b.flow.rows.length) return {toast:'没有更多节点'};
    b.page+=delta;
    b.selected=-1;
    publish(id);
  }
  function register(bridge) {
    bridge.panel('workflow',{
      view:()=>workflowView,
      data:subscribe,
      actions:{
        prev:scope=>move(scope,-1),next:scope=>move(scope,1),
        detail(scope,event){
          const id=scope?.sessionId,b=addresses.get(id);
          const {index,revision}=event?.value||{};
          if (!b?.flow || revision!==b.revision || !Number.isInteger(index) ||
              Math.floor(index/pageSize)!==b.page || !b.flow.rows[index]) return {toast:'快照已变化，请重新选择'};
          b.selected=index;
          publish(id);
        },
        async refresh(scope,event){
          const id=scope?.sessionId,b=addresses.get(id);
          if(!b) return {toast:'请先在本会话调用 quest_verdicts'};
          if(b.refresh) return {toast:'正在查询'};
          const apply=begin(id,b), ac=b.refresh=new AbortController();
          const signal=AbortSignal.any([b.controller.signal,ac.signal,...(event?.signal?[event.signal]:[])]);
          try {
            const resp=await read('/api/status?go=1&ui=1&peek=1&projection=flow&ws='+encodeURIComponent(b.ws),signal);
            if(!signal.aborted) apply(...projection(resp,b.ws));
          } catch {
            if (!signal.aborted) apply(undefined,'Quest 暂不可用');
          } finally {if (b.refresh===ac) delete b.refresh}
        },
      },
    });
    if(typeof bridge.dock==='function') bridge.dock('workflow-dock',{
      view:()=>dockView,
      data:(scope,send)=>subscribe(scope,x=>send({caption:x.caption})),
      actions:{open:()=>({open:'panel:workflow'})},
    });
  }
  return {begin,publish,register,dispose:()=>listeners.clear()};
}
export function projection(data,ws) {
  if (data?.error) return [undefined, data.accessDenied?'无权读取 Quest 工作区':
    data.unsupported?'服务不支持此查询或工作区不可用，请检查 Quest 版本和工作区':
    'Quest 连接中断或服务暂不可用，请重试'];
  const p=data?.plan;
  if (typeof p?.workspace!=='string'||!path.isAbsolute(p.workspace)||path.relative(p.workspace,ws)!=='')
    return [undefined,'无法核对当前工作区'];
  const flow=project(p);
  return [flow,flow?undefined:'没有可显示的计划节点或依赖数据不完整'];
}
