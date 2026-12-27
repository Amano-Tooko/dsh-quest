// Native display only. Never bind raw tool output, process arguments or paths.
const bind = key => ({$: 'data.' + key});
const muted = text => ({type:'text', tone:'muted', text});
const heading = label => ({type:'text',text:'**'+label+'**'});
const list = key => ({type:'list',items:bind(key)});
const metric = (label,key,tone) => ({type:'metric',label,value:bind(key),tone});
const count = n => Number.isSafeInteger(n) && n>=0 ? String(n) : '—';
const pct = n => Number.isFinite(n) && n>=0 ? Math.round(n)+'%' : '—';
const mem = n => Number.isFinite(n) && n>=0 ? Math.round(n)+' MB' : '—';
function duration(seconds) {
  if (!Number.isFinite(seconds) || seconds<0) return '—';
  const m=Math.floor(seconds/60);
  if (m<1) return '<1 分钟';
  return m<60 ? m+' 分钟' : Math.floor(m/60)+' 小时 '+m%60+' 分';
}
function label(text,fallback) {
  if (typeof text!=='string' || !text.trim() ||
      /[\\/:@=~\r\n]|[A-Za-z0-9_-]{24}|token|secret|password|api.?key|bearer|密钥|口令|密码|凭据|令牌|sk-/i.test(text) ||
      !/^[\p{L}\p{N} _.,，。·（）()、-]+$/u.test(text)) return fallback;
  return [...text.trim()].slice(0,36).join('');
}
function rows(items,empty) {
  return items.length ? items : [{title:empty}];
}
export function taskData(panel={}) {
  const {running=[],issues=[],recent=[]}=panel;
  return {
    verify:count(panel.verify),completed:count(panel.completed),
    running:rows(running.slice(0,5).map(n=>({
      title:label(n.name,'后台任务'),
      trailing:duration((Date.now()-(typeof n.started==='number'?n.started:Date.parse(n.started)))/1000),
    })),'当前没有运行任务'),
    issues:rows(issues.slice(0,4).map(n=>({
      title:label(n.name,'任务'),
      trailing:['待派发','失败','超时','冻结','修复停止','需修改'].includes(n.reason)?n.reason:'待处理',
    })),'暂无待处理事项'),
    recent:rows(recent.slice(0,4).map(n=>({
      title:label(n.name,'任务'),
      trailing:(n.historical?'历史 · ':'')+(n.receipt?'回执更新':'已完成'),
    })),'暂无近期动态'),
  };
}
export function adapterData(kind,v) {
  if (!Array.isArray(v?.tasks)) return;
  if (kind==='resource') {
    const matched=v.matchStatus==='matched' && v.tasks.length>0;
    const tasks=matched?v.tasks:[];
    return {
      cpu:matched?pct(v.cpu):'—',gpu:pct(v.gpu),
      ram:matched && tasks.every(t=>Number.isFinite(t.mem))?mem(tasks.reduce((s,t)=>s+t.mem,0)):'—',
      vram:mem(v.used)+' / '+mem(v.total),
      processes:rows(tasks.slice(0,6).map((t,i)=>({
        title:'Python '+(i+1),subtitle:'CPU '+pct(t.cpu)+' · '+mem(t.mem),trailing:duration(t.sec),
      })),v.matchStatus==='unavailable'?'进程采样暂不可用':'未确认本工作区的 Python 进程'),
      processCount:matched?tasks.length+' 个进程 · 最多显示 6 个':'工作区占用未知',
    };
  }
  const pending=v.tasks.filter(t=>!['已完成','completed','done'].includes(t.status));
  const done=v.tasks.length-pending.length;
  return {
    todoCount:'待办 '+pending.length+' · 已完成 '+done+' · 最多显示 8 项',
    todo:rows(pending.slice(0,8).map(t=>({
      title:label(t.title,'待办事项'),
      trailing:['进行中','暂停','待开始','待处理','待办'].includes(t.status)?t.status:'待办',
      ...(t.next?{subtitle:'下一步 · '+label(t.next,'请在电脑端查看')}:{}),
    })),'暂无待办事项'),
  };
}
export function panelView(available=[],url,caps={}) {
  const canTab=!Array.isArray(caps.components) || caps.components.includes('tabs');
  const pages=[{label:'任务',children:[
    {type:'text',text:bind('result')},muted(bind('waitingLabel')),
    heading('正在执行'),list('running'),heading('待处理'),list('issues'),
    heading('最近动态'),list('recent'),
  ]}];
  if (available.includes('resource')) pages.push({label:'资源',children:[
    heading('当前工作区 · Python'),
    {type:'row',children:[metric('CPU','cpu','info'),metric('内存','ram','info')]},
    muted(bind('processCount')),list('processes'),heading('整机 · GPU'),
    {type:'row',children:[metric('利用率','gpu','info'),metric('显存','vram','info')]},
  ]});
  if (available.includes('summary')) pages.push({label:'待办',children:[
    heading('工作区待办'),muted(bind('todoCount')),list('todo'),
  ]});
  const tabs=pages.length>1 && canTab;
  const children=[
    {type:'row',children:[metric('运行','active','info'),metric('待验收','verify','warn'),
      metric('已完成','completed','good'),metric('失败','errors','bad')]},
    ...(tabs?[{type:'tabs',items:pages}]:pages.flatMap(p=>p.children)),
  ];
  if (url) children.push({type:'actions',items:[{label:'打开工作台',action:'open',icon:'external'}]});
  return {type:'stack',title:'Quest',...(tabs?{v:2}:{}),children};
}
