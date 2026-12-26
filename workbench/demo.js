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
    service: '0.14.0',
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
