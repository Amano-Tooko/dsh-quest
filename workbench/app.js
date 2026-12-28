'use strict';
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m],
    );
const icons = {
  tool:'M14 7l3 3 4-4a6 6 0 01-7.5 7.5L6 21a2.1 2.1 0 01-3-3l7.5-7.5A6 6 0 0118 3z',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4 0v-7',
  swap:'M4 8h16l-4-4m4 12H4l4 4',
  code:'M7 6l-6 6 6 6m10-12 6 6-6 6M14 4l-4 16',
  skip:'M5 5l11 7-11 7zM19 5v14',
  edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
  info:'M3 12a9 9 0 1018 0 9 9 0 10-18 0M12 11v5M12 8v.2',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3M12 14v3',
  shield:'M12 2l8 3v7q0 6-8 10-8-4-8-10V5zM8 12l3 3 5-6',
  moon:'M21 13a9 9 0 11-10-10 7 7 0 0010 10z',
  sun:'M8 12a4 4 0 108 0 4 4 0 10-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  home: 'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',
  tasks: 'M4 6l2 2 3-4M12 6h9M4 13l2 2 3-4M12 13h9M4 20h5M12 20h9',
  flow: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3V6h3M12 12v6h3',
  time: 'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2',
  chart: 'M4 3v18h17M9 16v-5M14 16V5M19 16V9',
  cpu: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  users: 'M3 20v-2a5 5 0 015-5h2a5 5 0 015 5v2M5 7a4 4 0 108 0 4 4 0 10-8 0M17 4a4 4 0 010 7M18 14q4 1 4 6',
  warn: 'M12 3L2 20h20L12 3zM12 9v4m0 3v.3',
  settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 7a2 2 0 104 0 2 2 0 10-4 0M13 17a2 2 0 104 0 2 2 0 10-4 0',
  link: 'M14 4h6v6M20 4L10 14M10 5H4v15h15v-6',
  search: 'M17 17l5 5M3 11a8 8 0 1016 0 8 8 0 10-16 0',
  bell: 'M5 10a7 7 0 0114 0v4l2 3H3l2-3zM10 20q2 3 4 0',
  folder: 'M3 5h7l2 2h9v13H3zM3 10h18',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M6 18L18 6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  refresh: 'M20 4v6h-6M4 20v-6h6M20 10a8 8 0 00-15-2M4 14a8 8 0 0015 2',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  running: 'M4 12a8 8 0 1016 0 8 8 0 10-16 0M10 9l5 3-5 3z',
  completed: 'M3 12a9 9 0 1018 0 9 9 0 10-18 0M8 12l3 3 5-6',
  wait: 'M3 12a9 9 0 1018 0 9 9 0 10-18 0M12 7v5l3 2',
  verify: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 14l2 2 4-5',
  agent: 'M4 8h16v12H4zM12 4v4M10 4h4M9 13v2M15 13v2M2 12v4m20-4v4',
  terminal: 'M4 6l6 6-6 6M12 18h8',
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
};
const ic = (k, s = 18) =>
  `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k] || icons.wait}"/></svg>`;
const params = new URLSearchParams(location.search),
  demo =
    location.protocol === 'file:' ||
    params.has('demo') ||
    location.pathname.includes('/demo/') ||
    location.pathname.endsWith('/demo.html');
const pages = {
  home: ['home', '工作台'],
  tasks: ['tasks', '任务列表'],
  flows: ['flow', '工作流'],
  issues: ['warn', '待处理'],
  activity: ['time', '活动时间线'],
  stats: ['chart', '工作统计'],
  resources: ['cpu', '资源监控'],
  summary: ['layers', '任务总览'],
  settings: ['settings', '设置'],
};
const labels = {
  running: '执行中',
  completed: '已完成',
  pending: '等待中',
  draft: '草稿',
  ready: '可派发',
  frozen: '已冻结',
  failed: '失败',
  cancelled: '已取消',
  timeout: '超时',
  skipped: '已跳过',
};
const groups = {
  all: '全部',
  running: '正在执行',
  completed: '今日完成',
  wait: '等待执行',
  verify: '等待验收',
  warn: '失败或阻塞',
  users: '活跃 Agent',
};
let view = 'home',
  filter = 'all',
  page = 0,
  days = 7,
  step = 2,
  playing = false,
  timer,
  epoch = 0,
  data = {},
  nodes = [],
  idx = new Map(),
  plugins = {},
  connected = false;
let token = demo ? '' : params.get('token') || localStorage.getItem('questTok') || '',
  ws = demo ? (['build','verifier'].includes(params.get('case')) ? params.get('case') : 'demo') : params.get('ws') || '',
  controller,
  seq = 0;
let theme = demo ? 'light' : localStorage.getItem('questTheme') || 'auto';
const mq = matchMedia('(prefers-color-scheme:dark)');
function paintTheme() {
  document.documentElement.dataset.theme = theme === 'auto' ? (mq.matches ? 'dark' : 'light') : theme;
}
mq.onchange = paintTheme;
paintTheme();
const button = (key, label, icon = '', cls = 'btn') =>
  `<button class="${cls}" data-act="${key}">${icon ? ic(icon, 16) : ''}${label}</button>`;
const go = (v, label) => `<button class="link" data-view="${v}">${label}${ic('right', 14)}</button>`;
const box = (title, body, action = '', cls = '') =>
  `<section class="box ${cls}"><div class="boxhead"><h2>${title}</h2>${action}</div>${body}</section>`;
const empty = (msg = '暂无数据') => `<div class="empty">${msg}</div>`;
const clip = (s, tag = 'span') => `<${tag} class="clip" title="${esc(s)}">${esc(s)}</${tag}>`;
const time = (t) => (t ? new Date(t).toLocaleTimeString('zh-CN', { hour12: false }) : '—');
const day = (t) => {
  const d = new Date(t);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('/');
};
const duration = (s) =>
  s == null || !Number.isFinite(+s)
    ? '—'
    : [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
        .map((x) => String(Math.max(0, x)).padStart(2, '0'))
        .join(':');
const elapsed = (n) =>
  n.status === 'running' && n.started
    ? `<span data-start="${Date.parse(n.started)}">${duration(((data.clock || Date.now()) - Date.parse(n.started)) / 1000)}</span>`
    : duration(n.sec);
const agent = (n) =>
  n.agent
    ? n.agent.startsWith('codex:')
      ? 'Codex · ' + n.agent.slice(6, 12)
      : n.agent.startsWith('session-')
        ? 'DSH · ' + n.agent.slice(8, 14)
        : n.agent
    : '未署名';
const handoffLabel = (n) => n.verificationState === 'report-only' ? '仅交回报告' :
  n.verdict === 'delivered' || n.verificationState === 'pending-parent' ? '待主对话验收' : '';
const tag = (n) => n.verdict === 'delivered' ? '<span class="pill pending"><i class="dot"></i>已交付</span>' :
  `<span class="pill ${labels[n.status] ? n.status : 'pending'}"><i class="dot"></i>${n.fix ? '修复中' : labels[n.status] || esc(n.status)}</span>`;
const title = (n) => n.title || n.id;
function matches(n, f) {
  switch (f) {
    case 'running':
      return n.status === 'running';
    case 'completed':
      return n.status === 'completed' && day(n.end) === day(Date.now());
    case 'wait':
      return ['pending', 'ready', 'draft'].includes(n.status);
    case 'verify':
      return n.status === 'running' && n.exited && !n.verdict;
    case 'warn':
      return ['failed', 'timeout', 'frozen'].includes(n.status) || !!n.stopped || n.review === 'changes';
    case 'users':
      return !!n.agent && n.status === 'running';
    default:
      return true;
  }
}
function issue(n) {
  return (
    matches(n, 'warn') ||
    matches(n, 'verify') ||
    (n.manual &&
      ['pending', 'ready'].includes(n.status) &&
      (n.after || []).every((x) => idx.get(x)?.status === 'completed'))
  );
}
const reason = (n) =>
  n.stopped ||
  n.detail ||
  (n.review === 'changes'
    ? '审核要求修改'
    : matches(n, 'verify')
      ? '进程退出，等待判定'
      : n.manual && matches(n, 'wait')
        ? '等待手动派发'
        : (n.after || []).filter((x) => idx.get(x)?.status !== 'completed').join('、') ||
          n.verdict ||
          labels[n.status]);
const count = (x) => `<span class="count">${x}</span>`;
function kpis() {
  return (
    '<div class="kpis">' +
    Object.keys(groups)
      .slice(1)
      .map((k, i) => {
        const items = nodes.filter((n) => matches(n, k)),
          val = k === 'users' ? new Set(items.map((n) => n.agent)).size : items.length;
        return `<button data-filter="${k}" title="${['当前运行节点', '本地今天完成的当前节点', '包含草稿、就绪、待派发', '进程已退出、尚无判定', '失败、冻结、超时、修复停止或审核要求修改', '运行中的独立署名或线程，未署名不计'][i]}"><span class="badge ${['run', 'ok', 'pending', 'violet', 'bad', 'warn'][i]}">${ic(k, 20)}</span><small>${groups[k]}</small><b>${val}</b></button>`;
      })
      .join('') +
    '</div>'
  );
}
function task(n) {
  const a = agent(n);
  return `<button class="task" data-id="${esc(n.id)}"><span class="avatar ${n.status === 'failed' ? 'bad' : /Codex/.test(a) ? 'ok' : /DeepSeek/.test(a) ? 'run' : 'violet'}">${ic(n.plan ? 'flow' : 'terminal')}</span><span class="grow">${clip(title(n), 'b')}${clip((n.plan ? data.title || 'Plan' : n.role ? 'Codex 子任务' : 'Quick') + ' · ' + (latest.get(n.id) || handoffLabel(n) || n.verdict || n.role || n.id), 'small')}</span><span class="agent">${clip(a)}<small>${n.fix ? '自动修复' : handoffLabel(n) || (matches(n, 'verify') ? '等待验收' : n.verdict ? '已判定' : n.status === 'running' ? '等待输出验收' : '尚无判定')}</small></span>${tag(n)}<span class="clock mono">${elapsed(n)}</span>${ic('right', 14)}</button>`;
}
function pager(length, size = 50) {
  if (length <= size) return '';
  return `<div class="pager">共 ${length} 项　第 <input type="number" aria-label="跳转页码" class="jump" min="1" max="${Math.ceil(length / size)}" value="${page+1}"> / ${Math.ceil(length / size)} 页 <button data-act="prev" ${page ? '' : 'disabled'}>上一页</button><button data-act="next" ${(page + 1) * size >= length ? 'disabled' : ''}>下一页</button></div>`;
}
const range = (items, size = 50) => {
  page = Math.max(0, Math.min(page, Math.ceil(items.length / size) - 1));
  return items.slice(page * size, (page + 1) * size);
};
function list() {
  const q = $('#search').value.toLowerCase().trim();
  const rows = nodes.filter(
    (n) =>
      matches(n, filter) &&
      (!q ||
        [n.id, n.title, n.job, agent(n), n.agent, n.plan ? data.title : 'Quick'].some((x) =>
          x?.toLowerCase().includes(q),
        )),
  );
  return box(
    `<span class="bar">${Object.entries(groups)
      .map(([k, v]) => `<button class="${k === filter ? 'on' : ''}" data-filter="${k}">${v}</button>`)
      .join('')}</span>`,
    range(rows).map(task).join('') || empty('没有匹配任务'),
    count(rows.length),
  ).replace('</section>', pager(rows.length) + '</section>');
}
function issues(limit = 0) {
  const items = nodes.filter(issue);
  const extras = [
    ...(data.gates || []).map((g) => ({ title: g.title || g.id, detail: g.why, panel:'gate' })),
    ...(data.approvals ? [{ panel:'governance', title: 'Codex 岗位审批', detail: data.approvals + ' 项待审批' }] : []),
  ];
  const all = [...extras, ...items],
    rows = limit ? all.slice(0, limit) : range(all);
  return box(
    '待处理 ' + count(all.length),
    '<div class="issues">' +
      (rows
        .map(
          (n) =>
            `<button class="issue" ${n.id ? 'data-id="' + esc(n.id) + '"' : 'data-act="'+n.panel+'"'}><span class="badge ${matches(n, 'warn') ? 'bad' : 'warn'}">${ic(matches(n, 'warn') ? 'warn' : 'verify', 16)}</span><span class="grow">${clip(title(n), 'b')}${clip(reason(n), 'small')}</span>${ic('right', 15)}</button>`,
        )
        .join('') || empty('当前没有待处理事项')) +
      '</div>' +
      (limit ? '' : pager(all.length)),
    limit ? go('issues', '全部') : '',
  );
}
const verbs = {
  'node.dispatched': '启动任务',
  'node.completed': '完成任务',
  'node.judged': '自动验收',
  'node.failed': '任务失败',
  'node.frozen': '冻结下游',
  'node.unfrozen': '解除冻结',
  'node.rejudged': '重新判定',
  'node.resumed': '恢复执行',
  'node.timeout': '任务超时',
  'node.exited': '进程退出',
  'node.ready': '下游就绪',
  'fix.attempt': '开始修复',
  'fix.reported': '提交修复',
  'fix.stopped': '修复停止',
  'quick.dispatched': '单发派单',
  'notify.codex': 'Codex 回执',
  'worker.reported': '提交简报',
  'gate.pending': '等待确认',
};
function feed(limit = 0) {
  const rows = [...(data.events || [])].reverse();
  return box(
    '活动时间线',
    '<div class="feed">' +
      ((limit ? rows.slice(0, limit) : rows)
        .map((e) => {
          const candidate = idx.get(e.id);
          const n = !e.historical && (demo || (e.job && candidate?.job === e.job)) ? candidate : null,
            bad = /failed|timeout|frozen/.test(e.t) || (e.verdict && !['ok','delivered'].includes(e.verdict));
          const k = bad
            ? 'warn'
            : e.t === 'node.completed'
              ? 'completed'
              : e.t === 'node.dispatched'
                ? 'play'
                : e.t === 'node.judged'
                  ? 'verify'
                  : 'time';
          return `<button class="event" ${n ? 'data-id="' + esc(e.id) + '"' : 'disabled'}><span class="evic ${bad ? 'bad' : k === 'completed' ? 'ok' : k === 'verify' ? 'violet' : 'run'}">${ic(k, 15)}</span><span class="grow">${clip(handoffLabel(e) || [verbs[e.t] || e.t, e.verdict || e.status].filter(Boolean).join(' · '), 'b')}${clip(n ? title(n) : (e.id || '工作区') + (e.job ? ' · 历史批次 ' + e.job : ' · 批次未知，无法查看日志'), 'small')}</span><time title="${esc(e.at)}">${time(e.at)}</time></button>`;
        })
        .join('') || empty('暂无账本事件')) +
      '</div>',
    limit ? go('activity', '查看全部') : '<small>最近 100 条 · 本地时间</small>',
  );
}

const flowPage = 32;
function graph(full = false) {
  const plan = [...idx.values()].filter((n) => n.plan),
    total = plan.length,
    done = plan.filter((n) => n.status === 'completed').length;
  const limit = full ? flowPage : 6;
  let show = plan;
  if (full) show = range(plan, limit);
  else if (total > limit) {
    const focus = plan.findIndex((n) => n.status === 'running' || matches(n, 'warn'));
    const start = Math.max(0, Math.min(focus < 0 ? 0 : focus - 2, total - limit));
    show = plan.slice(start, start + limit);
  }
  const pos = new Map(),
    ids = new Set(show.map((n) => n.id)),
    cols = [],
    pending = new Set(show);
  // Bounded topological layout. Dependencies outside the page remain in the inspector.
  while (pending.size) {
    let progress = false;
    for (const n of pending) {
      const deps = (n.after || []).filter((x) => ids.has(x));
      if (deps.some((x) => !pos.has(x))) continue;
      const x = deps.reduce((m, x) => Math.max(m, pos.get(x).x + 1), 0);
      const col = (cols[x] ??= []);
      pos.set(n.id, { x, y: col.length });
      col.push(n);
      pending.delete(n);
      progress = true;
    }
    if (!progress) {
      for (const n of pending) {
        pos.set(n.id, { x: cols.length, y: 0 });
        cols.push([n]);
      }
      break;
    }
  }
  const height = Math.max(1, ...cols.map((c) => c.length)) * 82 - 18;
  const width = cols.length * 150 - 34;
  let edges = '',
    boxes = '';
  for (const n of show) {
    const p = pos.get(n.id),
      x = p.x * 150,
      y = p.y * 82 + (height + 18 - cols[p.x].length * 82) / 2;
    for (const a of n.after || []) {
      if (!pos.has(a)) continue;
      const q = pos.get(a),
        sx = q.x * 150 + 116,
        sy = q.y * 82 + (height + 18 - cols[q.x].length * 82) / 2 + 32;
      const end = y + 32;
      edges += `<path d="M${sx} ${sy} C${sx + 21} ${sy},${x - 22} ${end},${x - 4} ${end}m-4 -4 4 4-4 4" stroke="${idx.get(a)?.status === 'completed' ? 'var(--ok)' : 'var(--mut)'}" stroke-opacity=".72" fill="none" stroke-width="1.5"/>`;
    }
    boxes += `<button class="node ${labels[n.status] ? n.status : 'pending'}" data-id="${esc(n.id)}" style="left:${x}px;top:${y}px;width:116px">${clip(title(n), 'b')}<small>${ic(icons[n.status] ? n.status : matches(n, 'warn') ? 'warn' : 'wait', 14)}${labels[n.status] || '未知'}</small></button>`;
  }
  return box(
    full ? '节点依赖' : '工作流概览',
    total
      ? `<div class="pad between"><b class="clip">${esc(data.title || '当前计划')}</b><small style="white-space:nowrap">${done} / ${total} 已完成</small></div><div class="flow" style="max-height:${full ? '68vh' : '262px'}"><div class="map" style="height:${height}px;width:${width}px"><svg width="${width}" height="${height}">${edges}</svg>${boxes}</div></div><div class="row flowfoot"><div class="grow track ok"><i style="width:${(done / total) * 100}%"></i></div>${Math.round((done / total) * 100)}% · 节点完成率 ${show.length < total ? ' · 本页 ' + show.length + ' 个节点' : ''}</div>${full ? pager(total, limit) : ''}`
      : empty('当前工作区没有 Plan 节点'),
    full ? button('legacy', '完整画布', 'link') : go('flows', '查看工作流'),
  );
}
const pct = (n, d) => (d ? ((n / d) * 100).toFixed(1) + '%' : '暂无数据');
let historyCache,
  latest = new Map();
function dayHistory() {
  const today = day(Date.now());
  if (historyCache?.today === today) return historyCache;
  const buckets = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    buckets.push({ date: day(d), items: [], ok: 0, fail: 0 });
  }
  const index = new Map(buckets.map((x) => [x.date, x]));
  for (const n of nodes) {
    const bucket = n.end && index.get(day(n.end));
    if (!bucket) continue;
    bucket.items.push(n);
    if (n.status === 'completed') bucket.ok++;
    if (['failed', 'timeout'].includes(n.status)) bucket.fail++;
  }
  return (historyCache = { today, buckets });
}
function meters(items) {
  const max = Math.max(1, ...items.map((x) => x[1]));
  return items.length
    ? items
        .map(
          ([s, n, unit = '', color = 'ok', den = max]) =>
            `<div class="meter"><div class="between">${clip(s)}<b>${esc(n ?? '—')} ${esc(unit)}</b></div><div class="track ${color}" title="${esc(s)} · ${esc(n ?? '—')} ${esc(unit)}"><i style="width:${Math.min(100, Math.max(0, ((n || 0) * 100) / (den || 1)))}%"></i></div></div>`,
        )
        .join('')
    : empty();
}
function stats(full = false) {
  const { buckets } = dayHistory(),
    selectedDays=buckets.slice(-days),
    items=selectedDays.flatMap(x=>x.items);
  let b=selectedDays;
  if(days===1){
    const h=new Date(data.clock||Date.now()).getHours();
    b=Array.from({length:h+1},(_,hour)=>({date:String(hour).padStart(2,'0')+':00',ok:0,fail:0}));
    for(const item of items){
      const hour=b[new Date(item.end).getHours()];
      if(!hour)continue;
      if(item.status==='completed')hour.ok++;
      if(['failed','timeout'].includes(item.status))hour.fail++;
    }
  }
  const max = 4 * Math.ceil(Math.max(1, ...b.map((x) => Math.max(x.ok, x.fail))) / 4),
    step = 540 / b.length;
  let chart = '';
  for (let j = 0; j <= 4; j++) {
    const y = 140 - 30 * j;
    chart += `<path stroke="var(--line)" d="M35 ${y}H575"/><text x="30" y="${y + 3}" text-anchor="end">${+((max * j) / 4).toFixed(1)}</text>`;
  }
  for (const k of ['ok', 'fail']) {
    const pts = b.map((x, i) => [35 + (i + 0.5) * step, 140 - (120 * x[k]) / max]);
    const color = k === 'ok' ? 'var(--ok)' : 'var(--bad)';
    if (pts.length > 1)
      chart += `<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>`;
    pts.forEach(([x, y], i) => {
      chart += `<circle cx="${x}" cy="${y}" r="3" fill="var(--card)" stroke="${color}" stroke-width="2"/>`;
    });
  }
  b.forEach((x, i) => {
    const sx = 35 + i * step;
    chart += `<rect class="hit" x="${sx}" width="${step}" height="150" fill="transparent"><title>${x.date} · 完成 ${x.ok} 项 · 失败或超时 ${x.fail} 项</title></rect>`;
    if (i % Math.ceil(b.length / 8) === 0)
      chart += `<text x="${sx + step / 2}" y="161" text-anchor="middle">${days===1?x.date:x.date.slice(5)}</text>`;
  });
  const tabs = `<div class="bar">${[1, 7, 30].map((d) => `<button class="${days === d ? 'on' : ''}" data-days="${d}">${d === 1 ? '今天' : d + ' 天'}</button>`).join('')}</div>`;
  const trend = box(
    '任务趋势',
    `<div class="pad"><div class="legend"><span class="ok">● 已完成</span><span class="bad">● 失败或超时</span>单位 · 项</div>${items.length ? `<svg class="chart" viewBox="0 0 600 172">${chart}</svg>` : empty('所选周期暂无结束记录')}</div>`,
    tabs,
  );
  if (!full) return trend;
  const first = items.filter((n) => n.first),
    final = items.filter((n) => n.final),
    agents = new Map(),
    times = [0, 0, 0, 0];
  for (const n of items) {
    if (n.agent) agents.set(n.agent, (agents.get(n.agent) || 0) + 1);
    if (n.sec != null) times[n.sec < 60 ? 0 : n.sec < 300 ? 1 : n.sec < 1800 ? 2 : 3]++;
  }
  const rate = (s, arr, k) =>
    `<div class="between data"><span>${s} <small>样本 ${arr.length}</small></span><b>${pct(arr.filter((n) => n[k] === 'ok').length, arr.length)}</b></div>`;
  const group = box(
    '验收与重试',
    rate('首次通过率', first, 'first') +
      rate('最终通过率', final, 'final') +
      `<div class="data">失败或超时　${b.reduce((a, x) => a + x.fail, 0)} 项</div><div class="data">重复派发　${items.reduce((a, n) => a + (n.retries || 0), 0)} 次</div>`,
  );
  const high = Math.max(1, ...buckets.map((x) => x.items.length));
  return `<div class="stack"><div class="columns">${trend}${group}</div>${box('活动热力图 · 最近 30 天', '<div class="pad heat">' + buckets.map((x) => `<i title="${x.date} · 结束 ${x.items.length} 项" style="background:color-mix(in srgb,var(--ok) ${(x.items.length / high) * 95}%,var(--line))"></i>`).join('') + '</div>', '<small>左早右晚 · 颜色越深，结束节点越多</small>')}<div class="columns">${box(
    'Agent 工作量 · 前 10 名',
    '<div class="pad">' +
      meters(
        [...agents]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([a, n]) => [a, n, '项']),
      ) +
      '</div>',
  )}${box('耗时分布', '<div class="pad">' + (times.some(Boolean) ? meters(times.map((v, i) => [['< 1 分钟', '1–5 分钟', '5–30 分钟', '≥ 30 分钟'][i], v, '项', 'run'])) : empty()) + '</div>')}</div><small>按浏览器本地日期，统计当前计划及独立任务中有结束时间的最新节点。按节点 ID 去重，不合并归档计划。仅有判定记录的节点进入通过率分母，ok 计通过。重复派发按同节点派发次数减一；缺失耗时、署名分别不计入分布与工作量。</small></div>`;
}

let resourceSeconds = demo ? 0 : Number(localStorage.getItem('questResourceSeconds'));
if (![10,30,60,120].includes(resourceSeconds)) resourceSeconds=0;
let refreshTimer, pluginRequest;
function refreshControl(label) {
  return (demo ? '' : '<select class="btn" id="resourceSeconds" aria-label="自动刷新">'+
    [0,10,30,60,120].map(s=>'<option value="'+s+'" '+(s===resourceSeconds?'selected':'')+'>'+(s?s+' 秒':'手动')+'</option>').join('')+'</select> ')+button('sync',label,'refresh');
}
document.addEventListener('change',e=>{
  if(e.target.id!=='resourceSeconds')return;
  resourceSeconds=Number(e.target.value);
  if (!demo) localStorage.setItem('questResourceSeconds',String(resourceSeconds));
  schedulePlugin();
});
function schedulePlugin(){
  clearTimeout(refreshTimer);
  if(!demo && !document.hidden && view==='resources' && resourceSeconds)
    refreshTimer=setTimeout(loadPlugin,resourceSeconds*1000);
}
function resources(short = false) {
  const r = plugins.resource;
  if (!r?.tasks)
    return box('资源监控', empty(esc(r?.message || '暂无资源快照')), refreshControl('刷新'));
  const sum = r.tasks.reduce((s, t) => s + (t.mem || 0), 0);
  const specs = [
    ['Python CPU', r.cpu, '%', 'run', 100],
    ['GPU · 整机', r.gpu, '%', 'ok', 100],
    ['显存 · 整机', r.used, r.total ? '/ ' + r.total + ' MiB' : 'MiB', 'violet', r.total],
    [
      'Python 内存',
      r.tasks.length && r.tasks.every((t) => t.mem != null) ? Math.round(sum) : null,
      r.memory ? '/ ' + r.memory + ' MB' : 'MB',
      'warn',
      r.memory,
    ],
  ];
  const metersHtml = short
    ? meters(specs)
    : '<div class="gauges">' +
      specs
        .map(([name, value, unit, tint, cap]) => {
          const n = cap && value != null ? (100 * value) / cap : null;
          const label = n == null ? '—' : +n.toFixed(1) + '%';
          return `<div class="gauge ${tint}"><svg viewBox="0 0 128 112"><title>${name} · ${value ?? '—'} ${unit}</title><path d="M29 96a48 48 0 1 1 70 0" fill="none" stroke="var(--line)" stroke-width="10" stroke-linecap="round" pathLength="100"/>${n != null ? `<path d="M29 96a48 48 0 1 1 70 0" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" pathLength="100" stroke-dasharray="${Math.max(0, Math.min(n, 100))} 101"/>` : ''}<text x="64" y="70" text-anchor="middle" fill="var(--ink)" font-weight="600" font-size="19">${label}</text></svg><b>${name}</b><small>${value ?? '—'} ${unit}</small></div>`;
        })
        .join('') +
      '</div>';
  return (
    '<div class="stack">' +
    box(
      '资源监控 ' + count(r.tasks.length ? r.tasks.length + ' 个进程' : '进程未确认'),
      '<div class="pad">' + metersHtml + '</div>',
      short ? go('resources', '详情') : refreshControl('读取快照'),
    ) +
    (short
      ? ''
      : box(
          'Python 进程',
          r.tasks.length
            ? '<div class="proc data small"><span>进程</span><span>PID</span><span>CPU</span><span>内存</span><span>已运行</span></div>' +
                range(r.tasks)
                  .map(
                    (t) =>
                      `<div class="proc data">${clip(t.name, 'b')}<span>${t.pid ?? '—'}</span><span>${t.cpu ?? '—'}%</span><span>${t.mem ?? '—'} MB</span><span class="mono">${duration(t.sec)}</span></div>`,
                  )
                  .join('') +
                pager(r.tasks.length)
            : empty(r.matchStatus==='unavailable'?'采集失败，无法确认占用':'未确认工作区进程，不能据此判断占用为零'),
        ) +
        '<small>进程来自工作区筛选，CPU 为进程合计，GPU 与显存为主机数据。未根据命令名推断任务归属。仅在页面可见时按所选间隔或手动取样。</small>') +
    '</div>'
  );
}
function summary() {
  const s = plugins.summary;
  return box(
    'DSH 任务总览',
    s?.tasks
      ? s.tasks
          .map(
            (t) =>
              `<div class="data"><b>${esc(t.title)}</b>　<span class="pill run">${esc(t.status)}</span>${t.done?.length ? '<p>已完成 · ' + esc(t.done.join(' / ')) + '</p>' : ''}${t.next ? '<p>下一步 · ' + esc(t.next) + '</p>' : ''}</div>`,
          )
          .join('') || empty('暂无明确归属于本工作区的事项')
      : empty(esc(s?.message || '未连接')),
    button('sync', '刷新', 'refresh'),
  );
}
function settings() {
  return (
    '<div class="stack">' +
    box(
      '主题外观',
      '<div class="bar pad">' +
        ['light', 'dark', 'auto']
          .map(
            (t, i) =>
              `<button class="btn ${theme === t ? 'on' : ''}" data-theme-pick="${t}">${['浅色', '深色', '跟随系统'][i]}</button>`,
          )
          .join('') +
        '</div>',
    ) +
    box(
      '服务与版本',
      `<div class="data">Quest　v${esc(data.service || '—')}　${demo ? '演示环境 · 无网络请求' : '本机服务'}</div><div class="data">${button('legacy', '版本检查、审批与任务操作', 'link')} ${button('old', '旧版控制台', 'link')} ${demo?'':button('support','反馈与支持','link')}</div>`,
    ) +
    box(
      '数据来源',
      '<div class="data">工作台只读取当前工作区的任务快照，不消费通知。时间按浏览器本地时区显示。可选的 DSH 适配器需由服务管理员配置。</div>',
    ) +
    '</div>'
  );
}
function flowDetail() {
  const plan = [...idx.values()].filter((n) => n.plan);
  const rows = range(plan, flowPage);
  const table = rows
    .map((n) => {
      const deps = (n.after || []).filter((x) => idx.get(x)?.status !== 'completed');
      const note = matches(n, 'warn')
        ? reason(n)
        : deps.length
          ? '上游未完成 · ' + deps.join(' / ')
          : n.manual && matches(n, 'wait')
            ? '等待手动派发'
            : n.verdict || n.detail || '—';
      return `<button class="data proc nodeLine" data-id="${esc(n.id)}">${clip(title(n), 'b')}${tag(n)}${clip(agent(n))}${clip(note)}${ic('right', 14)}</button>`;
    })
    .join('');
  return (
    '<div class="stack">' +
    graph(true) +
    (plan.length ? box('阶段与依赖', table, '<small>点击查看上游、验收和日志</small>') : '') +
    '</div>'
  );
}
function overview() {
  const run = nodes.filter((n) => matches(n, 'running'));
  return `<div class="stack">${kpis()}<div class="columns"><div class="stack">${box('正在执行 ' + count(run.length), run.slice(0, 4).map(task).join('') || empty('当前没有运行任务'), go('tasks', '全部任务'))}${graph()}${stats()}</div><div class="stack">${issues(3)}${feed(6)}${demo ? resources(true) : box('可选插件', '<div class="pad row">' + go('resources', '资源监控') + go('summary', '任务总览') + '</div>')}</div></div></div>`;
}
function set(el, html) {
  if (el._html === html) return;
  // Compare whole panels before patching the overview. Keep scroll and focus outside affected panels.
  if (el.id === 'body' && view === 'home' && el.dataset.page === 'home') {
    const t = document.createElement('template');
    t.innerHTML = html;
    const parts = '.kpis,section.box';
    const fresh = t.content.querySelectorAll(parts),
      old = el.querySelectorAll(parts);
    if (fresh.length === old.length) {
      fresh.forEach((panel, i) => {
        if (!old[i].isEqualNode(panel)) old[i].replaceWith(panel);
      });
    } else el.innerHTML = html;
  } else el.innerHTML = html;
  el._html = html;
  el.dataset.page = view;
}
function demoCase() { return ws === 'demo' ? 'simulation' : ws; }
function demoLocale() {
  if (!document.documentElement.hasAttribute('data-pages')) return '';
  const en = document.documentElement.lang === 'en';
  const target=(en ? '../' : './en/') + (location.protocol === 'file:' ? 'index.html' : '');
  return `<a class="locale" href="${target}?case=${demoCase()}">${en ? '&#31616;&#20307;&#20013;&#25991;' : 'English'}</a>`;
}
function render() {
  if (demo && ws === 'verifier') return renderVerifier();
  const run = nodes.filter((n) => n.status === 'running').length;
  const alerts = nodes.filter(issue).length + (data.gates?.length || 0) + (data.approvals || 0);
  const nav = Object.entries(pages)
    .slice(0, -1)
    .map(
      ([v, [k, name]], i) =>
        (['工作空间', '', '', '', '分析', '', '集成', ''][i]
          ? '<div class="cap">' + ['工作空间', '', '', '', '分析', '', '集成', ''][i] + '</div>'
          : '') + `<button class="${view === v ? 'on' : ''}" data-view="${v}">${ic(k)}${name}</button>`,
    )
    .join('');
  set($('nav'), nav + (demo ? '' : `<button data-act="hub">${ic('agent')}多智能体</button>`));
  set(
    $('#sideFoot'),
    `<button data-view="settings">${ic('settings')}工作台设置</button><button data-act="${demo ? 'restart' : 'legacy'}">${ic(demo ? 'refresh' : 'link')}${demo ? '重置演示' : '完整控制台'}</button><small>Quest　v${esc(data.service || '—')}</small>`,
  );
  set(
    $('#tools'),
    `<span class="conn badge ${connected ? 'ok' : 'bad'}"><i class="dot"></i>${demo ? '本地演示' : connected ? '服务在线' : '连接中断'}</span><span class="num small">${run} 运行中</span><button title="待处理与未读通知" data-view="issues">${ic('bell')}${alerts + Number(data.unread || 0) ? '<span class="bubble">' + (alerts + Number(data.unread || 0)) + '</span>' : ''}</button><button data-view="settings" title="设置">${ic('settings')}</button>`,
  );
  if (demo)
    set(
      $('#demoBar'),
      `<span class="row">${ic('layers', 16)} <b>演示模式</b> · 模拟数据</span>${demoLocale()}<button class="tryVerifier" data-case="verifier">${ic('verify',15)}Verifier ${ic('right',14)}</button><span class="step">${step + 1} / 7　${[ws === 'build' ? '准备构建环境' : '启动建模', '并行派发', '多任务运行', '验收失败 · 下游冻结', '修复并重试', '恢复验收', ws === 'build' ? '打包交付' : '交付报告'][step]}</span>${button('play', playing ? '暂停' : '播放', playing ? 'pause' : 'play', '')}${button('advance', '下一步', 'right', '')}${button('restart', '重播', 'refresh', '')}`,
    );
  const desc = {
    home: '当前工作区 · 实时任务与执行动态',
    tasks: '当前任务与独立派单 · 每个节点保留最近一次状态',
    flows: 'Plan 依赖关系 · 点击节点查看验收与日志',
    issues: '需要人工关注的任务与审批',
    activity: '工作区账本 · 最新事件在前',
    stats: '按结束日期汇总 · 不含旧计划归档',
    resources: '工作区进程与主机资源 · 只读快照',
    summary: '由 DSH 提供 · 与 Quest 节点独立',
    settings: '本地偏好与控制台入口',
  };
  set(
    $('#heading'),
    `<div><h1>${pages[view][1]}</h1><p>${desc[view]}</p></div><div class="row">${demo ? '<small>隔离沙箱</small>' : button('sync', '刷新', 'refresh')}${view === 'home' ? button('all', '浏览任务', 'tasks', 'btn primary') : ''}</div>`,
  );
  const output = {
    home: overview,
    tasks: list,
    issues: () =>
      (data.unread ? '<p class="pad">工作区未读 ' + data.unread + ' 条 · 不会在此标记已读</p>' : '') + issues(),
    flows: flowDetail,
    activity: () => feed(),
    stats: () => stats(true),
    summary,
    resources: () => resources(),
    settings,
  };
  set($('#body'), output[view]());
  document.body.dataset.ready = '1';
}
function install(d) {
  const dialog = $('#drawer');
  const selected = dialog.open ? dialog.dataset.node : null;
  const previous = selected && idx.get(selected);
  if (demo)
    latest = new Map(
      [
        ['mesh-a', '组装刚度矩阵'],
        ['mesh-b', '求解线性方程组'],
        ['audit', '读取约束清单'],
      ].filter(([id]) => d.nodes.find((n) => n.id === id)?.status === 'running'),
    );
  if (d.nodes) {
    nodes = d.nodes;
    idx = new Map(nodes.map((n) => [n.id, n]));
  }
  if (d.delta) {
    for (const n of d.delta) idx.set(n.id, n);
    nodes = [...idx.values()];
  }
  if (!d.unchanged) {
    historyCache = null;
    nodes.sort(
      (a, b) =>
        Number(b.status === 'running') - Number(a.status === 'running') ||
        String(b.end || b.started || '').localeCompare(String(a.end || a.started || '')),
    );
  }
  if (demo && ws === 'build') latest = new Map([['mesh-a','unit.py'],['mesh-b','integration.py'],['audit','checks.py']]);
  if (d.output) latest = new Map(d.output);
  const changed =
    !d.unchanged ||
    d.approvals !== data.approvals ||
    JSON.stringify(d.output) !== JSON.stringify(data.output) ||
    d.unread !== data.unread ||
    JSON.stringify(data.gates) !== JSON.stringify(d.gates) ||
    !connected;
  data = { ...data, ...d };
  connected = true;
  if (changed) {
    render();
    if (selected && (!idx.has(selected) || previous?.job !== idx.get(selected)?.job || previous?.attempt !== idx.get(selected)?.attempt)) dialog.close();
    else if (selected && previous !== idx.get(selected)) inspect(selected);
  }
}
function demoStep(next) {
  step = next;
  clearTimeout(timer);
  if (ws === 'verifier') {
    playing = false;
    renderVerifier();
    return;
  }
  plugins = samplePlugins();
  if (step === 6) playing = false;
  const sim = sample(next);
  if (ws === 'build') {
    sim.title = '应用发布流水线';
    const names = {geometry:'准备构建环境','mesh-a':'单元测试','mesh-b':'集成测试',check:'检查测试报告',report:'打包交付',
      audit:'检查依赖',quality:'代码检查',review:'确认发布版本',export:'生成更新日志'};
    for (const n of sim.nodes) {
      n.title = names[n.id] || ['检查依赖','代码检查','生成更新日志','打包交付'][Number(n.id.split('-').pop()) % 4];
      if (n.agent === 'Solver') n.agent = 'CI';
      if (n.id === 'quality') n.detail = '缺少检查摘要';
      if (n.id === 'check' && n.detail) n.detail = '集成测试未通过';
      if (n.id === 'mesh-b' && n.detail) n.detail = '缺少测试报告 junit.xml';
    }
    plugins.summary.tasks = [{title:'集成测试',status:labels[sim.nodes[2].status],next:'检查测试报告'}];
    plugins.resource.tasks.forEach((n,i)=> n.name = ['unit.py','integration.py','publish.py'][i]);
  }
  install(sim);
  if (playing) timer = setTimeout(() => demoStep(step + 1), 4000);
}
let toastId;
function toast(msg) {
  $('#toast').textContent = msg;
  clearTimeout(toastId);
  toastId = setTimeout(() => ($('#toast').textContent = ''), 4000);
}
async function api(url, signal) {
  if (demo) throw Error('演示模式不连接服务');
  const r = await fetch(url, {
    headers: { 'x-quest-token': token },
    signal: signal || AbortSignal.timeout(10000),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!r.ok)
    throw Error(
      r.status === 401
        ? 'Quest 令牌无效'
        : r.status === 404
          ? '暂无记录或服务版本过旧'
          : r.status === 409 ? '执行批次已变更，已停止加载日志' : '服务错误 ' + r.status,
    );
  return r.json();
}
async function poll() {
  const id = ++epoch;
  controller?.abort();
  if (document.hidden || !ws || demo) return;
  controller = new AbortController();
  const { signal } = controller;
  let since = data.version;
  let wait = false;
  while (!signal.aborted) {
    try {
      const d = await api(
        '/api/workbench?preview=1&ws=' +
          encodeURIComponent(ws) +
          (since ? '&since=' + since : '') +
          (wait ? '&wait=1' : ''),
        AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      );
      if (id !== epoch) return;
      install(d);
      since = d.version;
      wait = true;
      await new Promise((r) => setTimeout(r, 350));
    } catch (e) {
      if (signal.aborted) return;
      connected = false;
      render();
      toast(e.message);
      await new Promise((r) => setTimeout(r, 4500));
    }
  }
}
async function loadPlugin() {
  const key = view === 'resources' ? 'resource' : view === 'summary' ? 'summary' : '';
  clearTimeout(refreshTimer);
  pluginRequest?.abort();
  const id = ++seq;
  if (!key || demo || !ws || document.hidden) return;
  pluginRequest=new AbortController();
  if(!plugins[key]) {plugins[key] = { message: '读取中…' };render();}
  try {
    const r = await api('/api/workbench/' + key + '?ws=' + encodeURIComponent(ws),AbortSignal.any([pluginRequest.signal,AbortSignal.timeout(21000)]));
    if (id === seq) plugins[key] = r;
  } catch (e) {
    if (id === seq) plugins[key] = { message: e.message };
  }
  if (id === seq) {render();schedulePlugin();}
}
let workspaceRows=[], mainKeys=new Set(), showAll=false;
function workspaceOptions(pinned) {
  const select=$('#ws');
  const filtered=mainKeys.size>0 && mainKeys.size<workspaceRows.length;
  const rows=filtered && !showAll ? workspaceRows.filter(w=>mainKeys.has(w.wsKey)||w.wsKey===pinned) : workspaceRows;
  select.innerHTML=rows.map(w=>'<option value="'+esc(w.wsKey)+'">'+esc(w.workspace||w.title||w.wsKey)+'</option>').join('');
  if (filtered) select.add(new Option(showAll?'只看主工作区':'查看全部工作区 ('+workspaceRows.length+')',''));
  return rows;
}
async function start() {
  if (demo) {
    $('#ws').innerHTML = '<option value="demo">工程仿真实验室</option><option value="build">应用发布流水线</option><option value="verifier">Quest Verifier</option>';
    $('#ws').value = ws;
    demoStep(step);
    return;
  }
  if (token) {
    const url = new URL(location.href);
    url.searchParams.delete('token');
    window.history.replaceState(null, '', url);
  }
  try {
    const index = await api('/api/workbench/index?all=1');
    const {workspaces,active}=index;
    if (token) localStorage.setItem('questTok', token);
    workspaceRows=workspaces;
    mainKeys=new Set(index.mainKeys||[]);
    const match=workspaces.find(w=>w.wsKey===ws||w.workspace===ws);
    showAll=false;
    const list=workspaceOptions(match?.wsKey);
    if (ws && !match) toast('指定工作区不可用，请核对所选工作区');
    ws = (match || list.find((w) => w.wsKey === active) || list[0])?.wsKey || '';
    $('#ws').value = ws;
    $('#ws').title = $('#ws').selectedOptions[0]?.textContent || '';
    if (!ws) {
      controller?.abort();
      nodes = [];
      idx.clear();
      data = {};
      historyCache = null;
      connected = true;
      render();
      toast('尚无可用工作区');
      return;
    }
    poll();
  } catch (e) {
    $('#body').innerHTML = box(
      '连接本机 Quest',
      '<form id="auth" class="pad"><input class="btn" type="password" placeholder="Quest 令牌" required> <button class="btn">连接</button></form>',
    );
    $('#auth').onsubmit = (e) => {
      e.preventDefault();
      token = $('#auth input').value.trim();
      start();
    };
    toast(e.message);
  }
}
function legacy(old = false,focus='') {
  if (demo) return toast('演示模式与实际控制台隔离');
  window.open(
    (old ? '/dashboard' : '/dashboard-v2') + '?ws=' + encodeURIComponent(ws) + (focus?'&panel='+focus:'')+($('#drawer').open?'&focus='+encodeURIComponent($('#drawer').dataset.node):''),
    '_blank',
    'noopener,noreferrer',
  );
}
let logController;
async function inspect(id, offset = 0) {
  const n = idx.get(id);
  if (!n) return;
  const d = $('#drawer');
  logController?.abort();
  logController = new AbortController();
  const pair = (k, v) => `<div class="pair"><span>${k}</span><span>${esc(v || '—')}</span></div>`;
  d.innerHTML = `<div class="between">${tag(n)}${button('close', '关闭', 'close')}</div><h1 style="margin:20px 0">${esc(title(n))}</h1>${pair('节点 ID', id)}${pair('工作流', n.plan ? data.title : '独立任务')}${pair('派发 / 线程', n.agent)}${pair('任务编号', n.job)}${pair('运行耗时', duration(n.sec ?? (n.started ? ((data.clock || Date.now()) - Date.parse(n.started)) / 1000 : null)))}${pair('机器判定', handoffLabel(n) || n.verdict)}${pair('回执状态', n.receipt)}${pair('独立审核', n.review)}${pair('状态说明', reason(n))}<div class="bar">上游依赖　${(n.after || []).map((x) => `<button data-id="${esc(x)}">${esc(x)}</button>`).join('') || '无'}</div><br><div class="between"><h2>${offset ? '历史输出' : '最近输出'}</h2><div>${button('older', '向前读取')} ${button('log', '最新', 'refresh')}</div></div><pre id="output">读取中…</pre>${demo ? '' : button('legacy', '打开完整控制台处理', 'link')}`;
  d.dataset.node = id;
  if (!d.open) d.showModal();
  const el = $('#output');
  const older = d.querySelector('[data-act=older]');
  older.disabled = true;
  if (demo) {
    el.textContent = '[模拟输出] ' + title(n) + '\n' + (n.detail || labels[n.status]);
    return;
  }
  try {
    const r = await api(
      '/api/log?ui=1&tail=32768&ws=' +
        encodeURIComponent(ws) +
        '&node=' +
        encodeURIComponent(id) +
        (n.job ? '&jobId=' + encodeURIComponent(n.job) : '') +
        '&offset=' +
        offset,
      AbortSignal.any([logController.signal, AbortSignal.timeout(10000)]),
    );
    el.textContent = r.log || '暂无输出';
    if (r.older) {
      older.dataset.offset = r.older;
      older.disabled = false;
    }
    el.scrollTop = el.scrollHeight;
  } catch (e) {
    el.textContent = e.message;
  }
}
function navigate(v, f = 'all') {
  view = v;
  filter = f;
  page = 0;
  document.body.classList.remove('menu');
  if (v !== 'tasks') $('#search').value = '';
  render();
  window.scrollTo(0, 0);
  loadPlugin();
}
document.addEventListener('change',e=>{
  if(!e.target.matches('.jump'))return;
  page=Math.max(0,Math.min(Number(e.target.max)-1, Math.trunc(+e.target.value)-1));render()
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) {
    document.body.classList.remove('menu');
    return;
  }
  const d = b.dataset;
  if (demo && d.case) {
    $('#ws').value = d.case;
    $('#ws').onchange();
    return;
  }
  if (demo && ws === 'verifier' && d.scenario) {
    showVerification(d.scenario);
    if (d.scenario === 'original') window.scrollTo(0,0);
    else if ($('.v-gate').getBoundingClientRect().bottom > innerHeight)
      $('.v-gate').scrollIntoView({block:'nearest'});
    return;
  }
  if (!demo && d.act === 'hub') return location.assign('./hub.html');
  if (d.view) return navigate(d.view);
  if (d.filter) return navigate('tasks', d.filter);
  if (d.id) return inspect(d.id);
  if (d.days) {
    days = +d.days;
    return render();
  }
  if (d.themePick) {
    theme = d.themePick;
    if (!demo) localStorage.setItem('questTheme', theme);
    paintTheme();
    render();
    return;
  }
  switch (d.act) {
    case 'all':
      navigate('tasks');
      break;
    case 'prev':
      page--;
      render();
      break;
    case 'next':
      page++;
      render();
      break;
    case 'sync':
      if (!demo) {
        if (!ws) start();
        else poll();
        loadPlugin();
      } else toast('当前为模拟快照');
      break;
    case 'gate':case 'governance':legacy(false,d.act);break;
    case 'support':
      if(!demo)import('/workbench/support.js').then(m=>m.openSupport(token,ws,document.documentElement.dataset.theme));
      break;
    case 'legacy':
      legacy();
      break;
    case 'old':
      legacy(true);
      break;
    case 'close':
      $('#drawer').close();
      break;
    case 'older':
      inspect($('#drawer').dataset.node, +d.offset);
      break;
    case 'log':
      inspect($('#drawer').dataset.node);
      break;
    case 'restart':
      playing = false;
      demoStep(0);
      break;
    case 'advance':
      playing = false;
      demoStep((step + 1) % 7);
      break;
    case 'play':
      playing = !playing;
      demoStep(playing && step === 6 ? 0 : step);
      break;
  }
});
$('#drawer').onclose = () => logController?.abort();
$('#search').oninput = () => navigate('tasks');
$('#ws').onchange = () => {
  if (!demo && !$('#ws').value) {
    showAll=!showAll;
    const rows=workspaceOptions();
    $('#ws').value=rows.some(w=>w.wsKey===ws)?ws:rows[0].wsKey;
    if ($('#ws').value===ws) return;
  }
  ws = $('#ws').value;
  $('#ws').title = $('#ws').selectedOptions[0].textContent;
  seq++;
  plugins = {};
  latest.clear();
  nodes = [];
  idx.clear();
  data = {};
  historyCache = null;
  connected = false;
  if (demo) {
    $('#drawer').close();
    playing = false;
    if (document.documentElement.hasAttribute('data-pages')) {
      history.replaceState(null, '', '?case=' + demoCase());
    } else if (location.protocol !== 'file:') {
      history.replaceState(null, '', '?demo=1&case=' + demoCase());
    }
    document.body.classList.remove('menu','verifying');
    $('#body').dataset.page = '';
    $('#body')._html = null;
    view = 'home';
    window.scrollTo(0,0);
    $('#search').value = '';
    filter = 'all'; page = 0;
    demoStep(step);
    return;
  }
  const u = new URL(location.href);
  u.searchParams.set('ws', ws);
  window.history.replaceState(null, '', u);
  navigate(view);
  poll();
};
document.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('#search').focus();
  }
  if (e.key === 'Escape') document.body.classList.remove('menu');
};
$('#toggle').innerHTML = ic('menu');
$('#toggle').onclick = () => document.body.classList.toggle('menu');
$('#wsIcon').innerHTML = ic('folder');
$('#searchIcon').innerHTML = ic('search', 16);
document.addEventListener('visibilitychange', () => {
  if (!demo) {poll();loadPlugin();}
});
setInterval(() => {
  if (!document.hidden && !demo)
    for (const el of document.querySelectorAll('[data-start]'))
      el.textContent = duration(((data.clock || Date.now()) - Number(el.dataset.start)) / 1000);
}, 1000);
start();
