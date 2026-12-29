import {installVerification} from './verify.js';
// Standalone, read-only DSH tool descriptor. No full Quest plugin or install hooks.
import {readFile} from 'node:fs/promises';
import {existsSync, readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {card, installGo, summarize} from './go.js';
import {caption, flowProperties, projection} from './flow.js';

export const name = 'dsh-go-quest';
export const inject = ['tools','sandboxPolicy'];
const active = new WeakSet();

function occupied(ctx) {
  if (active.has(ctx.tools) || ctx.tools.registered?.('quest_go_verify') || ctx.tools.registered?.('quest_verdicts') ||
      ctx.tools.registered?.('quest_plan')) return true;
  // Check the profile before either tool provider starts (including pnpm links).
  // Never load JS from the unrelated namesake on npm.
  const candidates = [new URL('../dsh-quest/package.json', import.meta.url)];
  try { candidates.push(createRequire(import.meta.url).resolve('dsh-quest/package.json')); } catch {}
  for (const f of candidates) {
    if (!existsSync(f)) continue;
    const p = JSON.parse(readFileSync(f, 'utf8'));
    if (p.name === 'dsh-quest' && p.dsh?.bundle?.patch) return true;
  }
  return false;
}

function reader(config) {
  const base = String(config.baseUrl || 'http://127.0.0.1:3110').replace(/\/+$/, '');
  const denied = {error:'denied',accessDenied:true};
  const unsupported = {error:'unsupported',unsupported:true};
  // GET routes are constructed by the plugin. No URL or workspace from tool args.
  const routes = new Set(['/api/status','/api/workbench','/api/workbench/hub',
    '/api/workbench/summary','/api/workbench/resource']);
  return async (route, signal, session) => {
    if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(base) ||
        !routes.has(route.split('?')[0])) return denied;
    try {
      const url = new URL(route,base);
      if (url.pathname === '/api/status' &&
          ['peek','go','ui'].some(k=>url.searchParams.get(k)!=='1')) return denied;
      if (url.pathname === '/api/workbench/hub' && !/^session-[\w-]{1,120}$/.test(session||'')) return denied;
      let token;
      try { token = (await readFile(join(homedir(),'.dsh','quests','.token'),'utf8')).trim(); }
      catch (e) { return e.code==='ENOENT'?{error:'absent'}:denied; }
      if (!token) return denied;
      const timeout=AbortSignal.timeout(url.pathname==='/api/workbench/resource'?21000:4000);
      const get=path=>fetch(base+path,{method:'GET',redirect:'error',cache:'no-store',
        headers:{'x-quest-token':token,...(session?{'x-quest-hub-session':session}:{})},
        signal:signal?AbortSignal.any([signal,timeout]):timeout});
      // Never call an old status handler which could consume someone else's inbox.
      if (url.pathname==='/api/status') {
        const ping=await get('/api/ping');
        if ([401,403].includes(ping.status)) return denied;
        if (!ping.ok) return ping.status===404?unsupported:{error:'offline'};
        if ((await ping.json()).capabilities?.peek!==true) return unsupported;
      }
      const res=await get(route);
      if ([401,403].includes(res.status)) return denied;
      if (res.status===404 || res.status===405) return unsupported;
      if (!res.ok) return {error:'offline'};
      return await res.json() || {error:'offline'};
    } catch { return {error:'offline'}; }
  };
}

export function apply(ctx,config={}) {
  if (occupied(ctx)) {
    ctx.logger?.warn?.('Quest Go disabled. Keep full dsh-quest and dsh-go-quest in separate profiles. Standalone Verifier can coexist.');
    return;
  }
  active.add(ctx.tools);
  ctx.on?.('dispose',()=>active.delete(ctx.tools));
  const read=reader(config);
  const bind=installGo(ctx,read,undefined,{runtimeStrip:true});
  const observe=installVerification(ctx,config,bind);
  ctx.tools.register({
    name:'quest_verdicts',
    description:'Read the current session’s Quest workflow, verification and freeze reasons. 只读查询本会话的工作流进度、验收及冻结原因。',
    parameters:{type:'object',properties:{},additionalProperties:false},
    output:{
      schema:{type:'object',additionalProperties:false,properties:{
        notice:{type:'string'},
        flow:{type:'object',additionalProperties:false,properties:flowProperties},
        summary:{type:'object',additionalProperties:false,properties:{
          active:{type:'number'},waiting:{type:'number'},errors:{type:'number'},result:{type:'string'},
        }},
      }},
      presentationMeta:card,
      render:(_,v)=>[{type:'text',text:[
        v.summary && ('运行 '+v.summary.active+' · 等待 '+v.summary.waiting+' · 失败 '+v.summary.errors+' · '+v.summary.result),
        v.flow && caption(v.flow),...(v.flow?.rows||[]).map(r=>r.detail),v.notice,
      ].filter(Boolean).join('\n')}],
    },
    async execute(_,exec) {
      if (!observe(exec) || exec.signal?.aborted) {
        bind(exec,false);
        return {notice:'当前会话未绑定可核对的工作区'};
      }
      let signal,record;
      const ws=bind(exec,(s,begin)=>{signal=s;record=begin()});
      if (!ws) return {notice:'当前会话未绑定可核对的工作区'};
      const data=await read('/api/status?peek=1&ui=1&go=1&projection=flow&ws='+encodeURIComponent(ws),signal);
      const [flow,notice]=projection(data,ws);
      if (signal.aborted || !record(flow,notice)) return {notice:'查询已失效，请重新查询当前工作区'};
      const summary=summarize(data,ws);
      return {...(summary?{summary}:{}),...(flow?{flow:{...flow,rows:flow.rows.slice(0,6)}}:{notice})};
    },
  });
}
