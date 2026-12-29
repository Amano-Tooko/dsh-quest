// Only the DSH host supplies the session and policy root. No service, evaluator
// path, network access, writes, shell or caller-supplied check result here.
import {createVerifier} from './verifier/core.js';
import {root,samePath} from './verifier/roots.js';
import {createRuleHost} from './verifier/sdk.js';
import {rule as countRule} from './verifier/count.js';

const str={type:'string'}, names={type:'array',items:str};
const parameters={type:'object',additionalProperties:false,required:['action','task'],properties:{
  action:{type:'string',enum:['begin','check']},
  task:{...str,description:'Short task alias, unchanged for this attempt. No private data.'},
  run:{...str,description:'check only. Use the exact run returned by begin.'},
  artifact:{...str,description:'Optional output basename only, such as result.csv.'},
  tests:{...names,description:'Required flat Node test names in tests.tap.'},
  metrics:{...names,description:'Numeric limits in metrics.log, e.g. ["loss < 0.1"].'},
  rule:{type:'string',enum:['ten-tests'],description:'Optional host-approved SDK rule. Requires tests.'},
}};
const schema={type:'object',additionalProperties:false,required:['status','ready','note','checks'],properties:{
  status:{type:'string',enum:['begun','passed','failed','unverified']},ready:{type:'boolean'},
  run:str,folder:str,note:str,checks:{type:'array',items:{type:'object',additionalProperties:false,
    required:['name','state','reason'],properties:{name:str,state:str,reason:str}}},
}};
const labels={begun:'本轮已登记',passed:'通过',failed:'失败',unverified:'无法验证'};
const tones={begun:'info',passed:'good',failed:'bad',unverified:'warn'};
const reasons=new Map([
  ['Missing or empty artifact','产物缺失或为空'],['Fresh nonempty file','本轮文件非空'],
  ['Evidence missing','未找到本轮证据'],['Evidence outside this run','文件时间不属于本轮'],
  ['Empty or oversized evidence','文件为空或超出限制'],
  ['Unsafe evidence','文件或链接不安全'],['Unsafe or unreadable evidence','无法安全读取文件'],
  ['Last sample meets threshold','末次采样达标'],['Last sample outside threshold','末次采样未达标'],
  ['Metric missing or invalid','缺少指标或末次值无效'],
  ['Need complete flat Node TAP with every test run','需完整 TAP 且无跳过项'],
  ['Test failure or bailout','存在失败或中断'],['Required test not observed','缺少指定测试'],
]);
const countOf=r=>Number(/^([1-9]\d{0,4}) tests passed$/.exec(r)?.[1]);
const pending=note=>({status:'unverified',ready:false,checks:[],note});
const stale=()=>pending('本轮已失效，请在当前会话重新登记');
const noScope=()=>pending('无法核对本地会话或工作区权限');
function present(c) {
  const n=countOf(c.reason);
  return {name:c.name==='Node tests'?'测试':c.name==='Artifact'?'产物':'指标 '+c.name.slice(7),
    state:c.state,reason:n?n+' 项测试通过':reasons.get(c.reason)??'需人工核对证据'};
}

// This rule measures the count from the pinned verifier's complete, passing
// Node TAP parser. Never accept a count, SDK verdict or module from the caller.
async function tenTests(result) {
  const tap=result.checks.find(c=>c.name==='Node tests');
  const count=tap?.state==='passed'?countOf(tap.reason):NaN;
  const host=createRuleHost().register(countRule);
  const key={schemaVersion:1,task:result.run};
  const ref={...key,run:host.begin(key).run};
  const cap=host.capture({...ref,evidence:Number.isSafeInteger(count)?{count}:{}});
  if(cap.status!=='captured') throw Error('capture');
  const receipt=await host.verify(ref);
  const state=host.canSubmit(receipt)?'passed':receipt.status==='failed'?'failed':'unverified';
  return {name:'SDK · 测试数',state,reason:state==='unverified'?'缺少完整通过的 TAP':count+' 项 · 至少 10 项'};
}

function summary(v) {
  const rows=v.checks.map(c=>({title:c.name,subtitle:c.reason,trailing:labels[c.state],tone:tones[c.state]}));
  const unknown=rows.filter(r=>r.tone==='warn').length;
  return {title:labels[v.status]+(unknown?' · 待确认 '+unknown+' 项':''),rows,note:v.note};
}
export function verificationCard(_,v) {
  const {title,rows,note}=summary(v);
  return {'dsh-go/view':{type:'stack',title:'Quest · 独立验收',children:[
    {type:'callout',text:title,tone:tones[v.status]},
    ...(rows.length?[{type:'list',items:rows}]:[]),
    {type:'text',text:note},{type:'text',text:'本轮快照 · 由宿主决定交单',tone:'muted'},
  ]}};
}
const hints={
  output:'先登记，再由原任务将约定的非空产物写入本轮目录。只核对文件存在性和时效。',
  tests:'将 Node 平铺 TAP 写入 tests.tap。缺测试、跳过或证据不完整都不能通过。',
  metric:'将采样值写入 metrics.log。按登记顺序检查每个指标的末次赋值。',
};
const bind=key=>({$:'data.'+key});
export const verificationView={type:'stack',title:'Quest · 独立验收',children:[
  {type:'text',text:bind('title')},{type:'list',items:bind('rows')},
  {type:'callout',text:bind('note'),tone:'info'},
  {type:'text',text:'查看证据要求',tone:'muted'},
  {type:'actions',items:[{action:'output',label:'产物'},{action:'tests',label:'测试'},{action:'metric',label:'指标'}]},
  {type:'text',text:bind('hint')},
  {type:'text',text:'会话快照 · 复核请调用 quest_go_verify',tone:'muted'},
]};
function scope(ctx,session) {
  const id=session?.id,cwd=session?.header?.cwd;
  if(typeof id!=='string'||!id.trim()||session.header?.id!==id||typeof cwd!=='string'||
    (session.cwd!=null && !samePath(session.cwd,cwd))) return;
  const policy=ctx.sandboxPolicy.resolve({session});
  if(policy?.sessionId!==id || typeof policy.workspaceRoot!=='string') return;
  const ws=root(cwd);
  if(root(policy.workspaceRoot).id!==ws.id) return;
  return ws;
}

export function installVerification(ctx,config,bindViewer) {
  const enabled=config.allowTenTests===true ||
    (config.allowTenTests===undefined && process.env.QUEST_GO_ALLOW_TEN_TESTS==='1');
  const entries=new Map(),feeds=new Map();
  function live(e) {
    try {
      return e && Date.now()>=e.started && Date.now()-e.started<3600000 &&
        e.session.id===e.id && scope(ctx,e.session)?.id===e.workspace;
    } catch {return false;}
  }
  function publish(id) {
    const e=entries.get(id);
    if(e && !live(e)) entries.delete(id);
    const snap=entries.get(id)?.snapshot;
    const data=snap?summary(snap):{title:'尚无本轮快照',rows:[],
      note:'请让助手调用 quest_go_verify 登记本轮，再核对证据。无需 Quest 服务。'};
    for(const feed of feeds.get(id)??[]) {
      try {feed.send({...data,hint:feed.hint});} catch { /* detached bridge */ }
    }
  }
  function clear(id){entries.delete(id);publish(id);}
  function observe(exec) {
    const a=exec?.agent,s=a?.session;
    if(!a?.id || exec.host!==undefined || a.id!==s?.header?.id || a.id!==s?.id) {
      for(const id of new Set([a?.id,s?.id,s?.header?.id])) if(entries.has(id)) clear(id);
      return;
    }
    const old=entries.get(a.id);
    try {
      const ws=scope(ctx,s);
      if(old && (!live(old)||old.workspace!==ws?.id)) clear(a.id);
      return ws;
    } catch {if(old)clear(a.id);}
  }
  ctx.inject?.(['dshGo'],host=>{
    host.dshGo?.panel?.('verification',{
      view:()=>verificationView,
      data(scope,send){
        const id=scope?.sessionId;
        if(!id){send({title:'未绑定会话',rows:[],note:'请先进入 DSH 会话',hint:''});return ()=>{};}
        const feed={send,hint:'在 DSH Web 主机本地核验，不执行命令。'};
        if(!feeds.has(id)) feeds.set(id,new Set());
        const set=feeds.get(id);
        set.add(feed);publish(id);
        return ()=>{set.delete(feed);if(!set.size && feeds.get(id)===set)feeds.delete(id);};
      },
      actions:Object.fromEntries(Object.entries(hints).map(([key,hint])=>[key,scope=>{
        const id=scope?.sessionId;
        for(const f of feeds.get(id)??[])f.hint=hint;
        publish(id);
      }])),
    });
    host.on?.('dispose',()=>feeds.clear());
  });
  ctx.on?.('dispose',()=>{entries.clear();feeds.clear();});
  ctx.tools.register({
    name:'quest_go_verify',parameters,isConcurrencySafe:()=>false,
    description:'Local evidence check on the DSH Web host, independent of Quest. Start each attempt with begin, task, tests and/or metrics, optional artifact. Produce fresh files in the returned folder through the usual authorized workflow. Then check with only task and run. No commands, no automatic submission. 本轮独立验收，失败或未核实请补证或求助。'+(enabled?' Optional rule ten-tests requires at least ten passing Node tests.':' SDK rule disabled.'),
    output:{schema,presentationMeta:verificationCard,render:(_,v)=>[{type:'text',text:JSON.stringify(v)}]},
    async execute(args,exec) {
      const ws=observe(exec);
      const id=exec?.agent?.id;
      bindViewer(exec,ws?null:false); // revoke a changed viewer binding, never start a service request
      if(!ws || exec.signal?.aborted) return noScope();
      let e;
      try {
        if(args?.action==='begin') {
          clear(id);
          const {action,rule,...request}=args;
          if('schemaVersion' in request || 'baseline' in request || 'run' in request ||
              ('rule' in args && (rule!=='ten-tests' || !enabled || !Array.isArray(args.tests))))
            return pending('规则未获允许或登记参数无效，请核对宿主配置与测试项');
          if(entries.size>=256) clear(entries.keys().next().value);
          e={id,session:exec.agent.session,workspace:ws.id,started:Date.now(),
            core:createVerifier({workspace:ws.path}),rule,task:request.task};
          entries.set(id,e);
          const begin=await e.core.begin({schemaVersion:1,...request});
          if(entries.get(id)!==e) return stale();
          if(begin.status!=='begun'||!live(e)||exec.signal?.aborted) {
            clear(id);return pending('登记失败，请核对测试名、指标格式、产物文件名和权限');
          }
          e.run=begin.run;
          e.snapshot={status:'begun',ready:false,checks:[],note:'等待本轮证据 · 产出后再复核'};
          publish(id);
          return {...e.snapshot,run:e.run,folder:begin.folder};
        }
        e=entries.get(id);
        if(!e?.run || args?.action!=='check'||Object.keys(args).some(k=>!['action','task','run'].includes(k))||
           args.task!==e.task||args.run!==e.run) return stale();
        const ticket=e.ticket=Symbol();
        e.snapshot=pending('正在复核本轮证据');
        publish(id);
        const raw=await e.core.verify({schemaVersion:1,task:e.task,run:e.run});
        if(raw.status==='error'||raw.run!==e.run) throw Error('verify');
        const checks=raw.checks.map(present);
        if(e.rule) checks.push(await tenTests(raw));
        if(entries.get(id)!==e || ticket!==e.ticket) return stale();
        if(!live(e)||exec.signal?.aborted||observe(exec)?.id!==e.workspace) throw Error('scope');
        const status=checks.some(c=>c.state==='failed')?'failed':
          raw.ready && checks.length && checks.every(c=>c.state==='passed')?'passed':'unverified';
        const result={status,ready:status==='passed',checks,note:status==='passed'?'已核对登记项 · 未验证来源真实性':
          status==='failed'?'请先修复失败项，再登记新一轮':'请补充本轮证据或交由人工核对'};
        e.snapshot=result;
        publish(id);
        return {...structuredClone(result),run:e.run};
      } catch {
        if(e && entries.get(id)===e) clear(id);
        return pending('无法核实本轮证据，请检查权限后重新登记');
      }
    },
  });
  return observe;
}
