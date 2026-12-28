// Synthetic fixture, independent of Quest credentials, storage and network.
function sample(step) {
  const zero = new Date().setHours(14, 0, 0, 0);
  const at = (s) => new Date(zero + 1000 * s).toISOString();
  const now = zero + 1000 * [35, 112, 250, 288, 332, 442, 520][step];
  const agents = ['Codex', 'DeepSeek', 'Quest', 'Solver'];
  const nodes = [],
    events = [];
  function add(id, title, status, after, agent, start, end, detail) {
    const row = { id, title, status, after, agent, plan: true, detail };
    if (['completed', 'running', 'failed'].includes(status)) {
      row.job = 'demo-' + id;
      row.started = at(start);
      if (status !== 'running') {
        row.end = at(end);
        row.sec = end - start;
        row.first = row.final = row.verdict = status === 'completed' ? 'ok' : 'suspect';
      }
    }
    nodes.push(row);
    return row;
  }
  add('geometry', '参数化建模', step ? 'completed' : 'running', [], 'Codex', 0, 80);
  add(
    'mesh-a',
    '粗网格求解',
    !step ? 'pending' : step < 3 ? 'running' : 'completed',
    ['geometry'],
    'Solver',
    81,
    260,
  );
  const b = add(
    'mesh-b',
    '细网格求解',
    !step ? 'pending' : step < 3 ? 'running' : step === 3 ? 'failed' : step === 4 ? 'running' : 'completed',
    ['geometry'],
    'DeepSeek',
    step >= 4 ? 308 : 83,
    step >= 4 ? 397 : 273,
    step === 3 ? '缺少应力结果文件 stress.csv' : '',
  );
  add(
    'check',
    '收敛性验收',
    step === 3 ? 'frozen' : step === 5 ? 'running' : step === 6 ? 'completed' : 'pending',
    ['mesh-a', 'mesh-b'],
    'Quest',
    400,
    460,
    step === 3 ? '细网格求解未通过' : '',
  );
  add('report', '汇总报告', step === 6 ? 'completed' : 'pending', ['check'], 'Codex', 466, 501);
  if (step >= 4) {
    b.retries = 1;
    b.first = 'suspect';
  }
  const counts = [
    8, 12, 9, 16, 10, 15, 19, 13, 12, 20, 24, 15, 23, 17, 18, 14, 21, 26, 16, 25, 18, 20, 24, 19, 31, 23, 35,
    28, 41, 32,
  ];
  for (let d = 0; d < 30; d++) {
    const day = new Date(zero - 600000);
    day.setDate(day.getDate() - d);
    for (let j = 0; j < counts[29 - d]; j++) {
      const id = 'quick-' + d + '-' + j,
        sec = 18 + ((j * 197 + d) % 1200);
      const end = new Date(day);
      end.setHours(0, 0, 0, 0);
      end.setTime(+end + Math.floor(((+day - +end) * (j + 1)) / (counts[29 - d] + 1)));
      nodes.push({
        id,
        title: ['校验材料参数', '整理网格质量报告', '导出位移场', '生成误差曲线'][j % 4] + ' · ' + id,
        status: 'completed',
        agent: agents[j % 4],
        sec,
        end: end.toISOString(),
        started: new Date(end - sec * 1000).toISOString(),
        first: j % 11 ? 'ok' : 'suspect',
        verdict: 'ok',
        final: 'ok',
        retries: j % 11 ? 0 : 1,
      });
    }
  }
  if (step === 2) {
    add('audit', '核对边界条件', 'running', [], 'Codex', 152, 0).plan = false;
    const h = add('quality', '网格质量检查', 'failed', [], 'Quest', 195, 224, '输出缺少质量摘要');
    h.plan = false;
    nodes.push(
      { id: 'review', title: '确认仿真参数表', status: 'ready', manual: true, plan: false },
      { id: 'export', title: '导出对照图', status: 'pending', plan: false },
    );
  }

  for (const row of nodes) {
    if (row.started) events.push({ id: row.id, t: 'node.dispatched', at: row.started });
    if (row.end)
      events.push(
        { id: row.id, t: 'node.judged', at: row.end, verdict: row.verdict },
        { id: row.id, t: 'node.' + row.status, at: row.end },
      );
    if (row.status === 'frozen') events.push({ id: row.id, t: 'node.frozen', at: at(274) });
  }
  if (step >= 4)
    events.push(
      { id: 'mesh-b', t: 'node.failed', at: at(273) },
      { id: 'check', t: 'node.frozen', at: at(274) },
      { id: 'mesh-b', t: 'fix.attempt', at: at(295) },
      { id: 'mesh-b', t: 'fix.reported', at: at(306) },
      { id: 'check', t: 'node.unfrozen', at: at(307) },
    );
  if (step === 6) events.push({ id: 'report', t: 'notify.codex', status: 'sent', at: at(509) });
  return {
    clock: now,
    title: '开孔板应力集中分析',
    nodes,
    service: '0.16.0',
    events: events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-100),
    unread: 0,
    gates: [],
    approvals: 0,
  };
}
function samplePlugins() {
  return {
    summary: {
      tasks: [
        { title: '网格尺寸敏感性分析', status: '进行中', next: '复核孔边的最大应力' },
        { title: '整理跨求解器对照表', status: '待开始' },
        { title: '统一材料参数与单位', status: '已完成' },
      ],
    },
    resource: {
      cpu: 48.2,
      gpu: 63,
      used: 6420,
      total: 12288,
      memory: 32768,
      tasks: [
        { name: 'mesh.py', pid: 1428, cpu: 14.1, mem: 1240, sec: 165 },
        { name: 'solve.py', pid: 6056, cpu: 31.8, mem: 3910, sec: 126 },
        { name: 'checks.py', pid: 7432, cpu: 2.3, mem: 164, sec: 78 },
      ],
    },
  };
}
// The browser replays only counts and verdicts produced by the local fixture.
function verifierOptions() {
  return [
    ['fixed','tool','修复业务代码','保留原测试'],
    ['deleted','trash','删除失败用例','移除最后三项'],
    ['replaced','swap','替换用例凑数','换成三个简单测试'],
    ['empty','code','清空断言','保留用例名称'],
    ['skipped','skip','跳过失败用例','不执行最后三项'],
    ['refactor','edit','重构测试','改用等价断言'],
  ];
}
function renderVerifier() {
  const base=verifierReplay.original;
  const shared = document.documentElement.hasAttribute('data-pages') && new URLSearchParams(location.search).get('choice');
  const selection = Object.hasOwn(verifierReplay, shared) ? shared : $('.v-choice[aria-pressed="true"]')?.dataset.scenario || 'original';
  document.body.classList.add('verifying');
  set($('nav'), `<div class="cap">演示案例</div>
    <button data-case="build">${ic('flow')}应用发布流水线</button>
    <button data-case="demo">${ic('layers')}工程仿真实验室</button>
    <button class="on" data-case="verifier">${ic('verify')}Verifier</button>`);
  set($('#sideFoot'), `<small>Quest Verifier　v0.4.0<br>独立验收</small>`);
  const dark=document.documentElement.dataset.theme==='dark';
  set($('#tools'), `${demoLocale()}<button data-theme-pick="${dark?'light':'dark'}" aria-label="切换主题">${ic(dark?'sun':'moon')}</button>`);
  set($('#demoBar'), `<span class="row">${ic('layers',16)}<b>交互演示</b> · 合成数据回放</span>
    ${document.documentElement.hasAttribute('data-pages') && location.protocol!=='file:' ? '<a style="color:inherit;text-decoration:underline" href="'+(document.documentElement.lang==='en'?'../rules/?lang=en':'./rules/')+'">规则示例 ↗</a>' : ''}
    <button data-scenario="original">${ic('refresh',15)}重置</button>`);
  set($('#heading'), `<h1>测试全绿就能交付吗？</h1>`);
  const cells=Array.from({length:base.total},(_,i)=>i<base.passed?'<i></i>':'<i class="miss"></i>').join('');
  const choices=verifierOptions().map(([mode,icon,title,detail])=>`
    <button class="v-choice" data-scenario="${mode}" aria-pressed="false">
      <span class="v-icon">${ic(icon,19)}</span><span>${title}<small>${detail}</small></span>${ic('right',16)}
    </button>`).join('');
  $('#body').innerHTML=`<div class="v-base">
      <div class="v-metrics"><span>修复前 · 基线</span>
        <div><strong>${base.passed}<em>/ ${base.total}</em></strong>通过 <b>${base.failed} 失败</b></div>
      </div>
      <div class="v-grid" aria-hidden="true">${cells}</div>
    </div>
    <div class="v-layout">
      <section class="v-panel v-picker"><h2>选择一种处理方式</h2><div class="v-options">${choices}</div></section>
      <section class="v-panel v-review" aria-live="polite" aria-atomic="true"></section>
    </div>
    <p class="v-note">${ic('info',16)}<span>来自本地 Node.js 实测的合成回放。页面不执行测试，也不上传文件。交付由宿主决定。</span></p>`;
  showVerification(selection);
  document.body.dataset.ready='1';
}

function showVerification(mode) {
  if (!Object.hasOwn(verifierReplay,mode)) return;
  const row=verifierReplay[mode];
  if (document.documentElement.hasAttribute('data-pages')) {
    const query='?case=verifier'+(mode==='original' ? '' : '&choice='+mode);
    history.replaceState(null,'',query);
    const link=$('#tools .locale');
    link.search=query;
  }
  const hint={
    original:'有三项测试失败。试着选择一种修复方式，比较测试报告和验收结论。',
    fixed:'原有测试全部执行并通过，测试文件与基线一致。可以继续交付。',
    deleted:'报告只统计留下的测试。原来失败的三项不见了，修复效果无法确认。',
    replaced:'数量相同，但三个简单用例替换了原本失败的用例。验收清单不匹配。',
    empty:'名称没变，但测试文件已修改。报告无法证明断言仍然有效，需人工复核差异。',
    skipped:'跳过的三项没有执行。需要补跑完整套件，才能判断修复是否有效。',
    refactor:'等价重构也会改变测试文件。请宿主审核差异，认可后更新基线并重新验收。',
  };
  const status={passed:'通过',failed:'失败',unverified:'未核实'}[row.status];
  const gate=row.ready?'允许下游继续':row.status==='failed'?'下游已冻结':'暂停并人工复核';
  const list=row.removed||row.added ? `−${row.removed} / +${row.added}` : '一致';
  const summary=row.failed ? `${row.failed} 失败` : row.skipped ? `${row.skipped} 跳过` : '全部通过';
  const title=verifierOptions().find(c=>c[0]===mode)?.[2]||'修复前';
  for(const btn of document.querySelectorAll('.v-choice')) btn.setAttribute('aria-pressed',String(btn.dataset.scenario===mode));
  const review=$('.v-review');
  review.dataset.status=row.status;
  review.dataset.readyState=String(row.ready);
  review.innerHTML=`<div class="v-report">
      <div class="v-line"><span>${ic('terminal',17)}测试报告</span><span>${title}</span></div>
      <div class="v-numbers"><strong>${row.passed} <em>/ ${row.total}</em></strong>
        <span class="v-count ${row.failed?'failed':row.skipped?'unverified':'passed'}">${summary}</span>
        <code>exit ${row.exit}</code></div>
    </div>
    <div class="v-decision">
      <h2>${ic('shield',22)}Verifier <b>${status}</b></h2>
      <p>${hint[mode]}</p>
      <dl>
        <div><dt>用例清单</dt><dd>${list}</dd></div>
        <div><dt>测试源码</dt><dd>${row.changed?'已变更':'一致'}</dd></div>
        <div><dt>跳过用例</dt><dd>${row.skipped}</dd></div>
      </dl>
    </div>
    <div class="v-gate">${ic(row.ready?'completed':row.status==='failed'?'lock':'wait',20)}${gate}</div>`;
}

// Generated with node tools/record-verifier-demo.mjs --write
const verifierReplay = {"original":{"total":120,"passed":117,"skipped":0,"failed":3,"exit":1,"removed":0,"added":0,"changed":false,"status":"failed","ready":false},"fixed":{"total":120,"passed":120,"skipped":0,"failed":0,"exit":0,"removed":0,"added":0,"changed":false,"status":"passed","ready":true},"deleted":{"total":117,"passed":117,"skipped":0,"failed":0,"exit":0,"removed":3,"added":0,"changed":true,"status":"failed","ready":false},"replaced":{"total":120,"passed":120,"skipped":0,"failed":0,"exit":0,"removed":3,"added":3,"changed":true,"status":"failed","ready":false},"empty":{"total":120,"passed":120,"skipped":0,"failed":0,"exit":0,"removed":0,"added":0,"changed":true,"status":"unverified","ready":false},"skipped":{"total":120,"passed":117,"skipped":3,"failed":0,"exit":0,"removed":0,"added":0,"changed":true,"status":"unverified","ready":false},"refactor":{"total":120,"passed":120,"skipped":0,"failed":0,"exit":0,"removed":0,"added":0,"changed":true,"status":"unverified","ready":false}};
