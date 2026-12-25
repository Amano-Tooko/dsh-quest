const repo = 'https://github.com/Amano-Tooko/dsh-quest';
export async function openSupport(token, ws, theme = 'dark') {
  if (document.getElementById('quest-support')) return;
  const host = document.createElement('div');
  host.id = 'quest-support';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
 dialog{--fg:#142941;--sub:#52677c;--line:#d8e3ec;--bg:#fff;--soft:#f2f6fa;--key:#007865;background:var(--bg);color:var(--fg);width:min(410px,81vw);max-height:80vh;overflow:auto;border:1px solid var(--line);border-radius:19px;padding:23px;box-shadow:0 18px 70px #09162840;font:14px/1.55 "Segoe UI","Microsoft Yahei",sans-serif}
 dialog.dark{--bg:#162335;--soft:#203249;--key:#5adfc1;--fg:#f1f6fc;--sub:#a7bcd3;--line:#32465b}
 dialog::backdrop{background:#06132577}h2{margin:0;font-size:20px}p{margin:7px 0;color:var(--sub);font-size:13px}
 button,a,textarea{font:inherit;color:inherit;background:none;border:none;border-radius:9px;padding:9px 12px;text-decoration:none;cursor:pointer}
 a:hover,button:hover{background:var(--soft);color:var(--key)}.line{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap}
 section{background:var(--soft);border-radius:12px;padding:14px;margin:15px 0}section p{margin:0}
 #stars button{font-size:27px;padding:2px 8px;color:var(--key)}nav{display:grid;grid-template-columns:1fr 1fr;gap:6px}nav>*{border:1px solid var(--line);text-align:left}
 #star{display:block;text-align:center;background:#087968;color:white;margin:14px 0;font-weight:600}
 textarea{width:100%;box-sizing:border-box;cursor:text;border:1px solid var(--line);resize:vertical}
 #check,#attach,#later,#never{color:var(--key);font-size:13px}small{color:var(--sub)}#save{font-size:12px}
 </style><dialog aria-label="反馈与支持"><div class="line"><h2>反馈与支持</h2><button id="close" aria-label="关闭">✕</button></div>
 <div class="line"><small id="ver">Quest</small><button id="check">检查更新 ↗</button></div>
 <section><b>使用体验如何？</b><div id="stars"></div><p id="save">评分仅保存在本机，与 GitHub Star 无关。</p></section>
 <nav><button id="bug">反馈问题　↗</button><button id="feature">功能建议　↗</button><a href="${repo}/discussions">社区讨论　↗</a><a href="${repo}/blob/main/docs/GUIDE.md">使用文档　↗</a></nav>
 <div id="edit" hidden><p>预览并编辑 · 请勿填写密钥、私人路径或日志</p><textarea rows="7" maxlength="1200" aria-label="反馈预览"></textarea><div class="line"><button id="attach">附加评分</button><a id="send">前往 GitHub 确认 ↗</a></div></div>
 <p id="prompt" hidden></p><a id="star" href="${repo}">☆　GitHub Star</a>
 <div id="choices" hidden><button id="later">稍后再说</button><button id="never">不再提醒</button></div>
 <small>链接在浏览器中打开，由你确认点星或提交。</small></dialog>`;
  document.body.append(host);
  const $ = (s) => shadow.querySelector(s),
    dlg = $('dialog');
  for (const a of shadow.querySelectorAll('a')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  dlg.className = theme;
  dlg.onclose = () => host.remove();
  $('#close').onclick = () => dlg.close();
  dlg.showModal();
  const api = async (op) => {
    const r = await fetch('/api/support?op=' + op + (op === 'open' ? '&ws=' + encodeURIComponent(ws) : ''), {
      method: 'POST',
      headers: { 'x-quest-token': token },
      credentials: 'omit',
      redirect: 'error',
    });
    if (!r.ok) throw Error();
    return r.json();
  };
  let saves = Promise.resolve();
  let rating = 0,
    version = '',
    template = '',
    changed = false;
  const paint = () => {
    [...$('#stars').children].forEach((b, i) => (b.textContent = i < rating ? '★' : '☆'));
    $('#attach').disabled = !rating;
  };
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement('button');
    b.ariaLabel = i + ' 星';
    b.onclick = async () => {
      changed = true;
      rating = i;
      paint();
      try {
        saves = saves.catch(() => {}).then(() => api('rate' + i));
        await saves;
        $('#save').textContent = '已保存在本机 · 未发送到 GitHub';
      } catch {
        $('#save').textContent = '本次评分未保存，请检查本机连接';
      }
    };
    $('#stars').append(b);
  }
  paint();
  const preview = $('textarea');
  function link() {
    const query = new URLSearchParams({ template, body: preview.value });
    $('#send').href = repo + '/issues/new?' + query;
  }
  preview.oninput = link;
  $('#attach').onclick = () => {
    preview.value += '\n' + rating + '/5';
    link();
  };
  function edit(bug) {
    $('#edit').hidden = false;
    template = bug ? 'bug_report.md' : 'feature_request.md';
    preview.value =
      (bug
        ? '## What happened\n\n## What did you expect\n\n## How to reproduce'
        : "## What's the problem\n\n## What would you like\n\n## Alternatives considered") +
      '\n\nQuest ' +
      version +
      ' · Web';
    link();
    preview.focus();
  }
  $('#bug').onclick = () => edit(true);
  $('#feature').onclick = () => edit(false);
  $('#check').onclick = async () => {
    try {
      const v = await api('update');
      $('#ver').textContent =
        'Quest ' + v.service + ' · ' + (v.failed || !v.stable ? '检查失败' : '稳定版 ' + v.stable);
    } catch {
      $('#ver').textContent = '暂时无法检查更新';
    }
  };
  for (const op of ['later', 'never'])
    $('#' + op).onclick = async () => {
      try {
        await api(op);
        $('#prompt').hidden = $('#choices').hidden = true;
      } catch {
        $('#prompt').textContent = '保存失败，请重试';
      }
    };
  const count = (n) => {
    if (Number.isSafeInteger(n)) $('#star').textContent = '☆　GitHub Star　·　' + n;
  };
  try {
    const x = await api('open');
    version = x.version;
    $('#ver').textContent = 'Quest ' + version;
    if (!changed) rating = x.rating || 0;
    paint();
    count(x.stars);
    if (x.prompt) {
      $('#prompt').textContent = x.prompt;
      $('#prompt').hidden = $('#choices').hidden = false;
    }
    count((await api('stars')).stars);
  } catch {
    $('#save').textContent = '本机服务未连接 · 仍可编辑反馈';
  }
}
