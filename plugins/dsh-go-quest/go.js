import path from 'node:path';
import {createWorkflow, flowBlocks, judgment} from './flow.js';
import {panelView, taskData, adapterData} from './panel.js';

const reasons = new Map([
  ['exit-only','仅退出码正常 · 验收未核实'],
  ['report-only','仅报告 · 尚未验收'], ['delivered','已交付 · 待主对话验收'],
  // Old compact snapshots do not identify the winning execution. Never
  // borrow evidence from a different row, including a completed Plan sibling.
  ['ok','完成 · 未核实判据'], ['unverified','完成 · 未核实判据'],
  ['verified','通过'], ['suspect','未通过 · 验收条件未满足'], ['crashed','失败 · 执行异常'],
  ['startup-failed','失败 · 启动失败'], ['preflight-failed','失败 · 前置检查'],
  ['timeout','失败 · 超时'], ['cancelled','已取消'],
]);
const reason = key => '最近验收 · ' + (reasons.get(key) || '暂无可确认结论');
function stripResult(key) {
  if (key==='verified') return '通过';
  if (['ok','unverified','exit-only'].includes(key)) return '未核实';
  if (key==='report-only') return '仅报告';
  if (key==='delivered') return '待主验收';
  if (key==='cancelled') return '已取消';
  return reasons.has(key) ? '未通过' : '';
}
const count = n => Number.isSafeInteger(n) && n >= 0 ? String(n) : '—';
const same = (a,b) => typeof a === 'string' && path.isAbsolute(a) && path.relative(a,b) === '';

export function summarize(data, ws) {
  const nodes = data?.plan?.nodes;
  if (data?.error || !Array.isArray(nodes) || nodes.some(n=>!n || !n.status) || !same(data.plan.workspace,ws)) return;
  // New hosts reuse the exact same batch-filtered projection as the sheet.
  // Older Quest (0.13.1) only supplies the status rows.
  if (data.goSnapshot?.go === 1) {
    const {active,waiting,errors,lastJudgment}=data.goSnapshot;
    if ([active,waiting,errors].some(n=>count(n)==='—')) return;
    return {active,waiting,errors,result:reason(lastJudgment)};
  }
  let active=0, waiting=0, errors=0, last=-Infinity, verdict, missing=false;
  for (const n of nodes) {
    if (n.status === 'running') active++;
    if (['pending','ready'].includes(n.status)) waiting++;
    if (['failed','timeout'].includes(n.status)) errors++;
    const at = n.rejudgedAt ?? n.endedAt ?? n.completedAt;
    const time = typeof at === 'number' ? at : Date.parse(at);
    if (!n.verdict && !['failed','timeout','completed','cancelled'].includes(n.status)) continue;
    if (!Number.isFinite(time)) missing=true;
    if (time >= last) {
      verdict = time === last ? undefined : judgment(n);
      last = time;
    }
  }
  return {active,waiting,errors,result:reason(missing ? undefined : verdict)};
}

function view(values) {
  return {type:'stack',title:'Quest · 工作区快照',children:[
    {type:'row',children:['运行','等待','失败'].map((label,i)=>({
      type:'metric',label,value:values[i],tone:['info','warn','bad'][i],
    }))},
    {type:'text',text:values[3]},
  ]};
}
export function card(_, value) {
  const v = value?.summary;
  if (!v || ![...reasons.keys(),undefined].some(k => reason(k)===v.result)) return {};
  try {
    const body=view([count(v.active),count(v.waiting),count(v.errors),v.result]);
    if(value.flow) body.children.splice(1,0,...flowBlocks(value.flow));
    if(!value.flow && value.notice==='没有可显示的计划节点或依赖数据不完整')
      body.children.splice(1,0,{type:'text',text:value.notice,tone:'muted'});
    const json=JSON.stringify({'dsh-go/view':body});
    return Buffer.byteLength(json)<=8192 ? JSON.parse(json) : {};
  } catch { return {}; }
}

export function destination(raw) {
  if (typeof raw !== 'string' || !/^https:\/\/[^/?#@\\\s]+(?:\/workbench)?\/?$/i.test(raw) || raw.length>2048) return;
  try {
    const u = new URL(raw);
    if (/^(localhost\.?|127\..*|\[::1\]|0\.0\.0\.0)$/i.test(u.hostname)) return;
    return u.href;
  } catch {}
}

// No directory, owner key, arbitrary workspace or message history on mobile.
function createMemberView(addresses,read){
  const feeds=new Map();
  const blank=notice=>({notice,registered:'—',active:'—',pending:'—'});
  const empty=id=>blank(addresses.has(id)?'仅当前 DSH 工作区 · 点击查询':'请先在本会话调用 quest_verdicts');
  const reset=id=>{
    const feed=feeds.get(id);
    if (!feed) return;
    feed.request?.abort();
    feed.request=null;
    for (const send of feed.listeners) send(empty(id));
  };
  const bind=k=>({$:'data.'+k});
  function register(bridge){
    bridge.panel('members',{
      view:()=>({type:'stack',title:'Quest · 多智能体',children:[
        {type:'text',text:'DSH · 当前工作区'},
        {type:'row',children:['registered','active','pending'].map((k,i)=>({
          type:'metric',label:['已登记','运行任务','待处理'][i],value:bind(k),tone:['good','info','warn'][i],
        }))},
        {type:'text',text:bind('notice')},
        {type:'actions',items:[{label:'查询快照',action:'refresh'}]},
      ]}),
      data(scope,send){
        const id=scope?.sessionId;
        send(empty(id));
        if(!id)return ()=>{};
        if(!feeds.has(id))feeds.set(id,{listeners:new Set()});
        const f=feeds.get(id);
        f.listeners.add(send);
        return ()=>{
          f.listeners.delete(send);
          if(!f.listeners.size){f.request?.abort();if(feeds.get(id)===f)feeds.delete(id)}
        };
      },
      actions:{async refresh(scope,event){
        const id=scope?.sessionId,b=addresses.get(id),f=feeds.get(id);
        if(!b||!f)return {toast:'请先查询 Quest 并打开面板'};
        if(!/^session-[a-zA-Z0-9_-]{1,120}$/.test(id))return {toast:'当前会话无法核对登记'};
        reset(id);
        const ac=f.request=new AbortController();
        const signal=AbortSignal.any([b.controller.signal,ac.signal,...(event?.signal?[event.signal]:[])]);
        let v;
        try{v=await read('/api/workbench/hub?go=1&ws='+encodeURIComponent(b.ws),signal,id)}
        catch{ /* This panel is optional on older services. */ }
        if(f.request!==ac || addresses.get(id)!==b)return;
        f.request=null;
        if(signal.aborted)return;
        const fields=['registered','active','pending'];
        const ok=v?.v===1 && typeof v.main==='boolean' && fields.every(k=>count(v[k])!=='—');
        const data=ok?{notice:v.main?'快照 · 主对话已登记':'快照 · 未登记主对话',
          ...Object.fromEntries(fields.map(k=>[k,count(v[k])]))}:
          blank(v?.accessDenied?'未登记或无权查看':v?.unsupported?'此服务未接入多智能体或当前工作区不可用':'服务未接入或暂不可用');
        for(const send of f.listeners)send(data);
      }},
    });
  }
  return {reset,register,dispose(){for(const f of feeds.values())f.request?.abort();feeds.clear()}};
}

export function installGo(ctx, read, raw, {runtimeStrip=false}={}) {
  // Only the host's tool execution context can bind a session. A scope alone
  // cannot select a workspace, and model-supplied ws arguments never enter here.
  const addresses = new Map(), channels = new Map();
  const url = destination(raw);
  const workflow=createWorkflow(addresses,read);
  const members=createMemberView(addresses,read);
  let bridge;
  function emit(c) {
    for (const fn of c.listeners) {
      try { fn(c); } catch { /* A detached host must not break a tool call. */ }
    }
  }
  function stopExtras(c) {
    clearTimeout(c.extraTimer);
    clearTimeout(c.redrawTimer);
    c.extra?.abort();
    c.extra=null;
    c.extraData={};
  }
  function redraw(id,c) {
    if (!c.panels) return;
    try { bridge?.refresh?.('overview',{sessionId:id}); } catch { /* Detached host. */ }
  }
  function extras(id,c) {
    if (!c.panels || c.extra || !c.panel?.adapters?.length) return;
    const binding=addresses.get(id);
    if (!binding) return;
    const ac=c.extra=new AbortController();
    const values=new Map();
    const kinds=['resource','summary'];
    async function update() {
      await Promise.all(kinds.map(async kind=>{
        if (!c.panel.adapters.includes(kind)) return;
        let data;
        try {
          const v=await read('/api/workbench/'+kind+'?go=1&ws='+encodeURIComponent(binding.ws),ac.signal);
          data=adapterData(kind,v);
        } catch { /* Optional adapter is offline. */ }
        if (ac.signal.aborted || addresses.get(id)!==binding) return;
        if (data) values.set(kind,data); else values.delete(kind);
        const available=kinds.filter(k=>values.has(k));
        const changed=String(binding.available||[])!==String(available);
        binding.available=available;
        c.extraData=Object.assign({},...values.values());
        emit(c);
        if (changed) {
          redraw(id,c);
          // The initial HTTP view can precede the WS subscription. Replay a
          // missed layout change once, unless the client already re-read it.
          clearTimeout(c.redrawTimer);
          c.redrawTimer=setTimeout(()=>redraw(id,c),1500);
          c.redrawTimer.unref?.();
        }
      }));
      if (!ac.signal.aborted) {
        c.extraTimer=setTimeout(update,values.size?30000:60000);
        c.extraTimer.unref?.();
      }
    }
    void update();
  }
  function refresh(id) {
    const c = channels.get(id);
    if (!c) return;
    clearTimeout(c.timer);
    c.abort?.abort();
    stopExtras(c);
    const ws = addresses.get(id)?.ws;
    const ac = c.abort = new AbortController();
    function publish(message, v={}) {
      c.data = {active:count(v.active), waiting:count(v.waiting), errors:count(v.errors), result:message};
      c.strip = v.active == null ? message :
        '运行 '+c.data.active+' 等 '+c.data.waiting+' 败 '+c.data.errors;
      const recent=stripResult(v.lastJudgment);
      if (recent && v.active!=null) {
        const short='最近'+recent;
        c.strip=c.strip.length+3+short.length<=24 ? c.strip+' · '+short : 'Quest · '+short+' · 展开查看计数';
      }
      if (c.strip.length>24) c.strip='Quest · 展开查看计数';
      if (c.panel?.adapters?.join()!==v.panel?.adapters?.join()) {
        stopExtras(c);
        if (c.panel?.adapters?.length) {
          const binding=addresses.get(id);
          if (binding) binding.available=[];
          redraw(id,c);
        }
      }
      c.panel=v.panel;
      emit(c);
      extras(id,c);
    }
    publish(ws ? 'Quest · 查询中' : '请先查询本会话 Quest 状态');
    if (!ws) return;
    let delay=10000, version;
    const failure=v=>v?.error==='absent'?'未接入 Quest · 可独立验收':v?.accessDenied?'Quest · 无权查看当前工作区':
      v?.unsupported?'Quest · 服务不支持此视图':'Quest · 连接中断，服务暂不可用';
    const query = (params) => read('/api/workbench?ws='+encodeURIComponent(ws)+'&'+params,ac.signal);
    async function poll() {
      try {
        const rev = version && await query('revision=1&since='+encodeURIComponent(version));
        if (ac.signal.aborted) return;
        if (rev?.error) throw new Error('revision',{cause:rev});
        if (!rev?.unchanged) {
          const v = await query('tray=1&go=1&panel=1');
          if (ac.signal.aborted) return;
          if (v.error || !v.version || count(v.active)==='—') throw new Error('snapshot',{cause:v});
          if (v.go !== 1) {
            publish('请用 quest_verdicts 查看快照');
            return;
          }
          version=v.version;
          publish(reason(v.lastJudgment),v);
        } else if (c.panels && c.panel?.running?.length) {
          emit(c);
        }
        delay=10000;
      } catch (err) {
        if (ac.signal.aborted) return;
        version=undefined;
        const message=failure(err?.cause);
        const b=addresses.get(id);
        if (b?.flow) {
          b.flow=undefined;
          b.message=message;
          workflow.publish(id);
        }
        members.reset(id);
        publish(message);
        delay=Math.min(delay*2,120000);
      }
      if (!ac.signal.aborted) {
        c.timer=setTimeout(poll,delay);
        c.timer.unref?.();
      }
    }
    void poll();
  }
  function watch(scope, fn, panel=false) {
    const id=scope?.sessionId;
    if (!channels.has(id)) channels.set(id,{listeners:new Set(),panels:0});
    const c=channels.get(id);
    c.listeners.add(fn);
    if (panel) c.panels++;
    if (c.data) fn(c); else refresh(id);
    if (panel) extras(id,c);
    return () => {
      if (!c.listeners.delete(fn)) return;
      if (panel && --c.panels===0) {
        stopExtras(c);
        const binding=addresses.get(id);
        if(binding) binding.available=[];
      }
      if (!c.listeners.size) {
        c.abort?.abort();
        clearTimeout(c.timer);
        if (channels.get(id)===c) channels.delete(id);
      }
    };
  }
  ctx.inject?.(['dshGo'], host => {
    bridge=host.dshGo;
    host.on?.('dispose', () => {
      for (const c of channels.values()) {
        c.abort?.abort();
        stopExtras(c);
        clearTimeout(c.timer);
      }
      channels.clear();
      workflow.dispose();
      members.dispose();
      for (const item of addresses.values()) item.controller.abort();
      addresses.clear();
    });
    if (typeof bridge?.panel!=='function') return;
    members.register(bridge);
    workflow.register(bridge);
    if (typeof bridge.strip!=='function') return;
    if (runtimeStrip) bridge.on?.('progress',()=>({open:'panel:overview'}));
    bridge.strip('progress',(scope,emit)=>watch(scope,c=>emit({text:c.strip.slice(0,24)})));
    bridge.panel('overview',{
      view:(scope,caps)=>{
        const id=scope?.sessionId;
        clearTimeout(channels.get(id)?.redrawTimer);
        return panelView(addresses.get(id)?.available,url,caps);
      },
      data:(scope,send)=>watch(scope,c=>send({
        ...c.data,...(c.panel?taskData(c.panel):{}),...c.extraData,
        waitingLabel:c.panel?'等待 '+c.data.waiting+' · 运行数含待验收':'—',
      }),true),
      actions:url ? {open:()=>({link:url})} : {}});
  });
  function revoke(id) {
    const item=addresses.get(id);
    if (!item) return;
    addresses.delete(id);
    item.controller.abort();
    members.reset(id);
    workflow.publish(id);
    refresh(id);
  }
  return (exec, track) => {
    const session=exec?.agent?.session;
    const id=session?.header?.id, agent=exec?.agent?.id;
    if (track===false || exec?.host!==undefined || typeof id!=='string' || !id.trim() || id!==agent ||
        (session.id!==undefined && session.id!==id) ||
        (session.cwd!=null && session.header.cwd!=null && session.cwd!==session.header.cwd)) {
      // Revoke only identities named by this execution. No global fallback.
      for (const key of new Set([agent,id])) {
        revoke(key);
      }
      return;
    }
    const dir=session?.cwd ?? session?.header?.cwd;
    const ws=typeof dir==='string' && path.isAbsolute(dir) ? dir : undefined;
    if (!ws) return revoke(id);
    // null only invalidates changed bindings, false explicitly revokes access.
    if (track===null) {
      if(addresses.get(id)?.ws!==ws) revoke(id);
      return;
    }
    if (addresses.get(id)?.ws!==ws) {
      addresses.get(id)?.controller.abort();
      addresses.set(id,{ws,controller:new AbortController()});
      members.reset(id);
      workflow.publish(id);
      refresh(id);
      if (addresses.size>256) revoke(addresses.keys().next().value);
    }
    const b=addresses.get(id);
    track?.(b.controller.signal,()=>workflow.begin(id,b));
    return ws;
  };
}
