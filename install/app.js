const $ = (id) => document.getElementById(id);
const paths = [
  'M3 12l9-9 9 9-9 9z M8 12l3 3 5-6',
  'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10',
  'M5 3h10l4 4v14H5z M9 10h6M9 14h6M9 18h3',
  'M4 4h10v14H4z M17 7h3v14H9M7 9h4M7 13h4',
  'M3 4h18v13H3zM8 21h8M12 17v4M3 13h18',
  'M4 4h16v13H9l-5 4zM8 9h8M8 12h5',
];
let items = [],
  busy = false;
const selected = () => [...document.querySelectorAll('.pick:checked')].map((el) => el.value);
function count() {
  $('count').textContent = busy ? '正在安装，请保持窗口打开' : '已选择 ' + selected().length + ' 个可选组件';
  $('go').disabled = busy || !selected().length;
  $('refresh').disabled = busy;
}
function config() {
  const c = items.find((x) => x.id === $('tool').value);
  if (!c) return;
  const key = c.entry ? c.name : 'quest',
    cmd = c.entry ? c.old.entry : 'npx',
    args = c.entry ? [] : ['-y', 'dsh-quest-service'];
  const client = $('client').value;
  const mcp = JSON.stringify({ mcpServers: { [key]: { command: cmd, args } } }, null, 2);
  const command = [cmd, ...args]
    .map((x) => (/^[a-z0-9-]+$/i.test(x) ? x : "'" + x.replaceAll("'", "''") + "'"))
    .join(' ');
  $('config').textContent =
    client === 'Codex'
      ? 'codex mcp add ' + key + ' -- ' + command
      : client === 'Claude Code'
        ? 'claude mcp add --transport stdio ' + key + ' -- ' + command
        : client === 'DSH'
          ? 'DSH → MCP 客户端 → 新增 stdio\n名称  ' +
            key +
            '\n命令  ' +
            cmd +
            '\n参数  ' +
            JSON.stringify(args)
          : mcp;
}
async function load() {
  const r = await fetch('/api/components');
  if (!r.ok) throw Error('检测失败，请刷新');
  const { components, tools: t, busy: active } = await r.json();
  items = components;
  $('deps').textContent =
    'Node ' +
    t.node +
    '　·　' +
    (t.python || '未检测到 Python') +
    '　·　' +
    (t.uv?.split(' ').slice(0, 2).join(' ') || '使用 venv / pip');
  $('grid').replaceChildren();
  $('tool').replaceChildren();
  for (const [i, c] of items.entries()) {
    const article = document.createElement('article');
    // Only fixed catalog text enters the markup. Paths, logs and diagnostics use textContent.
    const manual = c.kind === 'manual' || c.kind === 'guide' || c.kind === 'blocked';
    const state =
      c.kind === 'blocked'
        ? '需检查'
        : c.installed
          ? '已安装'
          : manual
            ? '接入指南'
            : c.old?.entry
              ? c.old.version === c.version
                ? '已安装'
                : '版本变更'
              : c.old
                ? '需修复'
                : '可选';
    article.innerHTML =
      '<div class="row"><h2><span class="icon"><svg viewBox="0 0 24 24"><path d="' +
      paths[i] +
      '"/></svg></span>' +
      c.name +
      '</h2><span class="tag">' +
      state +
      '</span></div><p>' +
      c.desc +
      '</p>';
    const meta = document.createElement('small');
    const info =
      c.id === 'cae'
        ? ['Gmsh', 'ccx', 'WSL']
            .map((x, i) => x + (['gmsh', 'ccx', 'wsl'].map((k) => t[k])[i] ? ' ✓' : ' 未检测到'))
            .join(' · ') + '（可选，本机 PATH）'
        : c.id === 'libre'
          ? 'Python ≥ 3.12 · LibreOffice ' + (t.office ? '✓' : '未检测到')
          : c.id === 'paper'
            ? 'Python ≥ 3.10'
            : c.lang || '';
    meta.textContent = [
      c.version && 'v' + c.version,
      c.old && '本地 ' + c.old.version,
      info,
      c.legacy && '已有同名目录，独立安装',
    ]
      .filter(Boolean)
      .join('　');
    article.append(meta);
    if (c.old?.doctor) {
      const info = document.createElement('p');
      info.textContent = '安装时诊断' + c.old.doctor;
      article.append(info);
    }
    if (c.extras) {
      const group = document.createElement('div');
      for (const [key, name] of Object.entries(c.extras)) {
        const on = c.old?.extras.includes(key);
        group.insertAdjacentHTML(
          'beforeend',
          '<label><input type="checkbox" data-id="' +
            c.id +
            '" value="' +
            key +
            '" ' +
            (on ? 'checked disabled' : '') +
            '>' +
            name +
            '</label>',
        );
      }
      article.append(group);
    }
    if (c.steps?.length) {
      const d = document.createElement('details');
      d.innerHTML = '<summary>查看接入说明</summary>';
      for (const line of c.steps) {
        const p = document.createElement('p');
        p.textContent = line.replace(/<[^>]+>/g, '');
        d.append(p);
      }
      article.append(d);
    }
    const row = document.createElement('div');
    row.className = 'row';
    const links = document.createElement('div');
    for (const [title, url] of Object.entries(c.links || {})) {
      const a = document.createElement('a');
      a.href = url;
      a.textContent = title + ' ↗';
      a.target = '_blank';
      a.rel = 'noreferrer';
      links.append(a);
    }
    row.append(links);
    if (!manual)
      row.insertAdjacentHTML(
        'beforeend',
        '<label><input class="pick" type="checkbox" value="' +
          c.id +
          '"> ' +
          (c.old ? '检查 / 升级' : '安装') +
          '</label>',
      );
    article.append(row);
    $('grid').append(article);
    if (c.id === 'quest-core' || c.old?.entry) $('tool').add(new Option(c.name, c.id));
  }
  config();
  count();
  if (active) {
    $('go').disabled = true;
    $('count').textContent = '另一安装正在进行，完成后重新检测';
  }
}
$('grid').onchange = (e) => {
  if (e.target.dataset.id && e.target.checked)
    document.querySelector('.pick[value="' + e.target.dataset.id + '"]').checked = true;
  count();
};
$('client').onchange = $('tool').onchange = config;
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('config').textContent);
    $('copy').textContent = '已复制';
    setTimeout(() => ($('copy').textContent = '复制'), 1500);
  } catch {
    $('copy').textContent = '请手动复制';
  }
};
$('go').onclick = async () => {
  const ids = selected(),
    extras = {};
  for (const el of document.querySelectorAll('[data-id]:checked'))
    (extras[el.dataset.id] ??= []).push(el.value);
  busy = true;
  count();
  $('grid').inert = true;
  $('phase').textContent = '正在确认依赖…';
  $('report').hidden = false;
  $('report').scrollIntoView({ block: 'center' });
  const bar = document.querySelector('progress');
  bar.max = ids.length;
  bar.value = 0;
  const log = $('log');
  log.textContent = '';
  let failed = 0,
    done = false;
  try {
    const res = await fetch('/api/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selected: ids, extras }),
    });
    if (!res.ok) throw Error((await res.json()).error);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const frames = (rest + chunk.value).split('\n\n');
      rest = frames.pop();
      for (const frame of frames) {
        const e = JSON.parse(frame.slice(6));
        if (e.t === 'comp-done') {
          bar.value++;
          if (!e.ok) failed++;
        }
        if (e.t === 'all-done') {
          done = true;
          continue;
        }
        $('phase').textContent = '安装进度 · ' + bar.value + ' / ' + ids.length;
        log.textContent += (e.ok === false ? '失败 · ' : '') + (e.name || e.title || e.line || e.note) + '\n';
        log.scrollTop = log.scrollHeight;
      }
    }
    if (!done) throw Error('安装连接中断，请重新检测状态');
    $('phase').textContent = failed ? failed + ' 个组件未完成' : '安装完成 · 请核对客户端入口';
    await load();
    const installed = items.find((c) => ids.includes(c.id) && c.old?.entry);
    if (installed) {
      $('tool').value = installed.id;
      config();
    }
  } catch (e) {
    $('phase').textContent = e.message;
  } finally {
    busy = false;
    $('grid').inert = false;
    count();
  }
};
$('refresh').onclick = () => load().catch((e) => ($('deps').textContent = e.message));
$('refresh').onclick();
