const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const glyphs={
  codex:'M5 6l6 6-6 6M13 18h6',dsh:'M12 5v5m-7 5v-5h14v5M3 15h4v4H3zM17 15h4v4h-4zM10 2h4v4h-4z',
  folder:'M3 5h7l2 2h9v12H3zM3 10h18',next:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',
  refresh:'M20 10a8 8 0 10-1 7M20 4v6h-6',theme:'M20 15A9 9 0 019 4a10 10 0 1011 11Z',
  user:'M16 8a4 4 0 11-8 0 4 4 0 018 0M5 20v-1a7 6 0 0114 0v1',
  main:'M3 6l5 5 4-7 4 7 5-5-2 12H5zM6 21h12',
  reviewer:'M12 3l8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6zM9 12l2 2 4-4',
  job:'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  worker:'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 118 0v3M12 14v3',
};
const icon=(k,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]||glyphs.user}"/></svg>`;
const envName={codex:'Codex',dsh:'DSH'};
const roles={main:'主对话',worker:'开发',fixer:'修复',reviewer:'审核',researcher:'调研',member:'成员','main-assistant':'主助理',external:'外部会话'};
const states={running:'运行中',online:'在线执行',human:'待人处理',queued:'等待中',failed:'失败',blocked:'冻结',done:'已完成',closed:'已收线',expired:'状态过期',unknown:'在线未知'};
const verdict={delivered:'已交付，待主验收',report:'仅有报告',preflight:'前置检查失败',unmet:'未满足验收条件',failed:'执行失败',passed:'验收通过',complete:'完成，未核实判据',unknown:'无明确结论'};
const receipts={pending:'待投递',queued:'已入队',failed:'投递失败',uncertain:'送达未知',sending:'发送中',unavailable:'不可用',fetched:'已读取',pull:'待拉取',ready:'已就绪'};
const filters={all:'全部',active:'活跃',attention:'待处理',done:'已完成',unknown:'未知 / 过期'};
const brief=s=>`<span class="badge ${s}"><i></i>${states[s]}</span>`;
const tip=t=>`<div class="emptyHub">${t}</div>`;
const date=x=>x?new Date(x).toLocaleString('zh-CN',{hour12:false}):'未记录';
const colorMode=matchMedia('(prefers-color-scheme:dark)');
const root=$('#hub');
let theme=localStorage.getItem('questTheme')||'auto';
function palette(){
  document.documentElement.dataset.theme=theme==='auto'?(colorMode.matches?'dark':'light'):theme;
}
palette();colorMode.onchange=palette;
$('#theme').innerHTML=icon('theme');$('#refresh').innerHTML=icon('refresh');
$('#theme').onclick=()=>{theme=document.documentElement.dataset.theme==='dark'?'light':'dark';palette()};
let env='codex',spaces=[],detail=null,filter='all',access='',version='',timer,controller,epoch=0,chosen=false;
const remembered={},collapsed=new Set(),expanded=new Set();
const current=()=>spaces.find(s=>s.env===env&&s.id===remembered[env]);
const stamp=()=>new Date().toLocaleTimeString('zh-CN',{hour12:false});
function health(txt,cls=''){
  $('#health').textContent=txt;
  $('#health').className=cls;
}
function catalog(){
  $('#envs').innerHTML=Object.entries(envName).map(([k,name])=>{
    const items=spaces.filter(s=>s.env===k);
    const active=items.reduce((v,s)=>v+s.active,0);
    return `<button data-env="${k}" aria-pressed="${k===env}">
      <span class="mark ${k}">${icon(k,21)}</span><span><b>${name}</b><small>${items.length} 工作区 · ${active} 运行</small></span>${icon('next',15)}</button>`;
  }).join('');
  $('#envName').textContent=envName[env]+' 工作区';
  const s=spaces.filter(x=>x.env===env);
  $('#spaceCount').textContent=s.length+' 个';
  const q=$('#searchSpace').value.toLowerCase().trim();
  $('#spaceList').innerHTML=s.filter(x=>(x.name+x.ref).toLowerCase().includes(q)).map(x=>
    `<button data-space="${x.id}" aria-pressed="${x.id===remembered[env]}">
      <span class="line">${icon('folder')}<strong>${esc(x.name)}</strong><code>${x.ref}</code></span>
      <span class="line"><span class="nrun"><i></i>${x.active} 运行</span><span class="${x.pending?'nwait':''}">${x.pending} 待处理</span></span>
    </button>`).join('')||tip(q?'没有匹配的工作区':'暂无可见工作区');
}
function matches(r){
  if(filter==='all')return true;
  if(filter==='active')return ['online','running'].includes(r.state);
  if(filter==='attention')return ['human','failed','blocked'].includes(r.state);
  if(filter==='unknown')return ['unknown','expired'].includes(r.state);
  return r.state===filter;
}
function row(r,group){
  const session=r.kind==='session',focus=session?r.activity?.focus:r;
  const key=group+'-'+r.id, open=expanded.has(key);
  const title=session?roles[r.role]:r.name;
  const sub=session?(r.registered?'已登记':'未登记')+(r.activity?` · 关联 ${r.activity.total} 项`:' · 暂无关联任务'):
    r.kind==='worker'?roles[r.role]+' · 单次派发':r.kind==='spawn'?'临时会话':r.kind==='plan'?'计划节点':'快速执行';
  const snippet=focus?session?`关联 · ${esc(focus.name)} · ${states[focus.state]}`:verdict[focus.status]:r.registered?'未获取会话活动':'仅限宿主活动快照';
  const pic=session?r.role:r.kind==='worker'?'worker':'job';
  const cv=focus?`<dl>
    <div><dt>${session?'关联任务':'任务'}</dt><dd>${esc(focus.name)} · ${focus.ref}</dd></div>
    <div><dt>进度</dt><dd>${states[focus.state]}${Number.isInteger(focus.exit)?' · 退出 '+focus.exit:''}</dd></div>
    <div><dt>验收</dt><dd>${verdict[focus.status]}</dd></div>
    <div><dt>回执</dt><dd>${receipts[focus.receipt]||'暂无可确认记录'}</dd></div>
    <div><dt>账本摘要</dt><dd>${date(focus.time)}${focus.retries?' · 重试 '+focus.retries+' 次':''}</dd></div>
    ${session?`<div><dt>任务记录</dt><dd>${r.activity.total} 项 · 已完成 ${r.activity.done} 项</dd></div>`:''}</dl>`:tip('无可归属的任务及验收记录');
  return `<div class="record ${r.role==='main'?'owner':''}">
    <button class="rowHub" data-row="${key}" aria-expanded="${open}">
      <span class="avatar ${pic}">${icon(pic,19)}</span>
      <span class="who"><b>${esc(title)} <code>${r.ref}</code></b><small>${sub}</small></span>
      <span class="hint">${snippet}</span>${brief(r.state)}${icon('next',15)}
    </button>
    ${open?`<div class="inspector">${cv}${session?'<small>关联记录只说明任务归属，不能证明该会话正在执行。只展示脱敏摘要。</small>':''}</div>`:''}</div>`;
}
function paint(message=''){
  const chosen=current(),d=detail?.id===chosen?.id&&detail?.env===env?detail:null;
  $('#title').innerHTML=chosen?`<div class="crumbs">${envName[env]}　/　工作区　·　${chosen.ref}</div>
    <h1>${esc(chosen.name)}</h1><div class="meta">${chosen.noPlan?'尚未建立计划　':''}<b>${chosen.members}</b> 登记会话　 <b>${chosen.active}</b> 运行任务　 <b>${chosen.pending}</b> 待处理${chosen.gates?'（含 '+chosen.gates+' 项审批）':''}</div>`:'<h1>多智能体工作台</h1>';
  $('#toolsHub').hidden=!d;
  if(!d){$('#body').innerHTML=tip(message||'请选择可见工作区');return}
  $('#filters').innerHTML=Object.entries(filters).map(([k,v])=>`<button data-filter="${k}" aria-pressed="${k===filter}">${v}</button>`).join('');
  $('#statusList').value=Object.hasOwn(filters,filter)?'':filter;
  $('#access').hidden=env!=='codex'||!d.keyConfigured;
  $('#access').innerHTML=icon('lock',15)+(d.locked?'查看分组':'锁定');
  const cards=d.groups.map(g=>{
    const rows=g.rows.filter(matches);
    if(!rows.length&&(filter!=='all'||!['team','once'].includes(g.kind)))return '';
    const open=!collapsed.has(g.id);
    return `<div class="collection"><button class="groupTitle" data-group="${g.id}" aria-expanded="${open}">${icon('down',15)}
      ${esc(g.title)}<span>${rows.length}${g.total>g.rows.length?' / '+g.total:''}</span></button>
      ${open?rows.map(r=>row(r,g.id)).join('')||tip('暂无记录'):''}</div>`;
  }).join('');
  const note=d.locked?'工作组信息受保护。'+(d.keyConfigured?'使用当前工作区控制台密钥查看。':'尚未配置工作区控制台密钥。'):
    env==='dsh'?(d.stale?'DSH 活动快照已过期。':'仅展示登记岗位及宿主确认的活跃会话。'):'Codex 没有提供会话在线信号。';
  $('#body').innerHTML=`<div class="mainHead">主对话 <small>固定显示</small></div>${d.main?row(d.main,'lead'):tip('未登记主对话')}
    ${cards||tip('没有符合条件的子对话或任务')}
    <p class="disclaimer">${note} 运行与待处理按当前任务统计。未确认归属的任务不计入，分组最多显示前 120 项。</p>`;
}
function reset(){
  detail=null;access='';version='';expanded.clear();collapsed.clear();
  $('#body').scrollTop=0;
  $('#unlock').close();$('#keyForm').reset();
}
function stop(){
  ++epoch;clearTimeout(timer);controller?.abort();
}
async function load(){
  stop();
  if(document.hidden)return;
  const gen=epoch,ac=controller=new AbortController();
  const token=localStorage.getItem('questTok');
  const s=current();
  const query=new URLSearchParams();
  if(s){query.set('env',env);query.set('space',s.id)}
  if(version)query.set('since',version);
  const headers={'x-quest-token':token||''};
  if(access&&s&&env==='codex')headers['x-quest-dashboard-key']=access;
  const timeout=setTimeout(()=>ac.abort(),10000);
  let delay=15000;
  try{
    if(!token)throw 401;
    const res=await fetch('./../api/workbench/hub?'+query,{headers,mode:'same-origin',redirect:'error',cache:'no-store',signal:ac.signal});
    if(!res.ok)throw res.status;
    const value=await res.json();
    if(gen!==epoch)return;
    health('已同步 · '+stamp(),'ok');
    if(value.unchanged)return;
    if(s&&(value.detail?.id!==s.id||value.detail.env!==env))throw 404;
    version=value.version;
    spaces=value.spaces;
    if(!chosen&&!spaces.some(w=>w.env===env)&&spaces.length)env=spaces[0].env;
    if(!s&&spaces.some(w=>w.env===env)){
      remembered[env]=(current()||spaces.find(w=>w.env===env)).id;
      catalog();paint('载入中…');return load();
    }
    detail=value.detail;
    catalog();paint(spaces.length?'该环境暂无工作区':'暂无可见的已登记工作区');
  }catch(e){
    if(gen!==epoch)return;
    const locked=e===403&&access;
    reset();
    if(locked){
      health('密钥不可用','error');paint('密钥不可用 · 重新选择工作区可查看已登记岗位');delay=30000;
    }else{
      spaces=[];catalog();
      const denied=e===401||e===403;
      const hint=denied?'需要本机工作台授权':e===404?'该工作区已不可用':'连接中断，已清除旧快照';
      health(hint,'error');paint(hint+'<br><a href="./">返回工作台</a>');
      $('#spaceList').innerHTML=tip(hint);
      $('#envs').innerHTML=tip(hint+'<br><a href="./">返回工作台</a>');
      delay=e===404?1000:30000;
    }
  }finally{
    clearTimeout(timeout);
    if(gen===epoch&&!document.hidden)timer=setTimeout(load,delay);
  }
}
root.onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if(d.up){
    root.dataset.step=d.up;
    if(access){reset();paint();load()}
  }else if(d.env||d.space){
    chosen=true;reset();filter='all';
    if(d.env){
      env=d.env;
      $('#searchSpace').value='';
      remembered[env]??=spaces.find(x=>x.env===env)?.id;
    }else remembered[env]=d.space;
    root.dataset.step=d.env?'1':'2';
    catalog();paint('载入中…');load();
  }else if(d.filter){
    filter=d.filter;paint();$('#body').scrollTop=0;
  }else if(d.row||d.group){
    const set=d.row?expanded:collapsed,key=d.row||d.group;
    set.has(key)?set.delete(key):set.add(key);
    paint();
    const target=$('[data-'+(d.row?'row':'group')+'="'+key+'"]');
    target?.focus({preventScroll:true});
    if(d.row&&set.has(key))target?.parentElement.scrollIntoView({block:'nearest'});
  }
};
$('#access').onclick=()=>{
  if(access){reset();paint('正在锁定…');load()}
  else $('#unlock').showModal();
};
$('#cancel').onclick=()=>$('#unlock').close();
$('#unlock').onclose=()=>$('#keyForm').reset();
$('#keyForm').onsubmit=e=>{
  e.preventDefault();
  access=$('#keyForm input').value.trim();
  $('#unlock').close();$('#keyForm').reset();version='';load();
};
$('#refresh').onclick=load;
$('#searchSpace').oninput=catalog;
$('#statusList').onchange=e=>{filter=e.target.value||'all';paint();$('#body').scrollTop=0};
function clearPage(){
  stop();reset();spaces=[];catalog();paint('快照已清除');
}
document.addEventListener('visibilitychange',()=>document.hidden?clearPage():load());
window.addEventListener('pagehide',clearPage);
window.addEventListener('pageshow',e=>{if(e.persisted)load()});
window.addEventListener('storage',e=>{if(!e.key||e.key==='questTok'){clearPage();load()}});
load();
