import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

export async function example(kind) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-sample-'));
  // A worker cannot receive write access inside the service's data directory.
  const home = kind === 5 ? path.join(scratch, 'service') : scratch;
  if (kind === 5) fs.mkdirSync(home);
  const ws = path.join(scratch, 'lab').replaceAll('\\', '/');
  fs.mkdirSync(ws);
  const sock = net.createServer();
  await new Promise((r) => sock.listen(0, '127.0.0.1', r));
  const port = sock.address().port;
  await new Promise((r) => sock.close(r));
  const cfg = {
    port,
    notify: { kind: 'off' },
    dshHome: path.join(home, 'mock'),
    dshBaseUrl: 'http://127.0.0.1:1',
    dshToken: 'isolated',
    updateCheck: false,
    workersEnabled: false,
    workerBackend: 'off',
    fixerBackend: 'off',
    judge: { graceMs: 0 },
    runGate: { enabled: false },
  };
  if (kind === 5) {
    // Synthetic workers and receipts stay inside this example's disposable service.
    cfg.workersEnabled = true;
    cfg.codexWorker = {
      allowScopedWrite: true,
      command: [process.execPath, fileURLToPath(new URL('./05-codex-team/fixture.mjs', import.meta.url))],
    };
    cfg.codexReceipts = { executable: path.join(home, 'no-external-delivery') };
  }
  fs.writeFileSync(path.join(home, 'quest-config.json'), JSON.stringify(cfg));
  const proc = spawn(
    process.execPath,
    [fileURLToPath(new URL('../server.mjs', import.meta.url)), '--home', home, '--port', String(port)],
    { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true, env: { ...process.env, QUEST_HOME: home } },
  );
  const exit = new Promise((r) => proc.once('exit', r));
  const base = 'http://127.0.0.1:' + port;
  let token;
  async function api(route, body) {
    const r = await fetch(base + '/api/' + route + '?ws=' + encodeURIComponent(ws), {
      method: body ? 'POST' : 'GET',
      headers: { 'x-quest-token': token, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json();
    if (!r.ok || data.ok === false) throw Error(route + ': ' + data.error);
    return data;
  }
  function script(id, source) {
    fs.writeFileSync(path.join(ws, id + '.cjs'), source);
  }
  const dispatch = (node) => api('dispatch', { node });
  async function wait(id, status = 'completed') {
    const deadline = Date.now() + (kind === 4 ? 600000 : 45000);
    while (Date.now() < deadline) {
      const row = (await api('workbench')).nodes.find((n) => n.id === id);
      if (row?.status === status) {
        console.log(id, status, row.verdict || '', row.retries || 0);
        return row;
      }
      if (row && ['timeout', 'failed', 'cancelled'].includes(row.status))
        throw Error(id + ': ' + row.status + ' ' + row.detail);
      await sleep(250);
    }
    throw Error('Timeout: ' + id);
  }
  const node = (id, after = '') =>
    [
      '---node: ' + id + '---',
      'command: node ' + id + '.cjs',
      'cwd: ' + ws,
      'success: "RESULT_OK"',
      'expect_minutes: 3',
      'auto_fix: false',
      after ? 'after: ' + after : '',
    ].join('\n');
  const good = 'setTimeout(()=>console.log("RESULT_OK"),1200)';
  try {
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      try {
        token = fs.readFileSync(path.join(home, '.token'), 'utf8').trim();
        await api('ping');
        break;
      } catch {
        token = null;
      }
    }
    assert(token, 'sandbox unavailable');
    if (process.argv.includes('--keep'))
      console.log(
        'Private local URL / 本地临时地址 ' +
          base +
          '/workbench/?ws=' + encodeURIComponent(ws) +
          '\nSign in locally using / 在本机读取临时令牌文件 ' + path.join(home,'.token'),
      );
    if (kind === 5) {
      const { team } = await import('./05-codex-team/team.mjs');
      await team({ home, ws, base, token });
    } else if (kind === 1) {
      script('background', good);
      const job = await api('run', {
        cwd: ws,
        command: 'node background.cjs',
        success: '"RESULT_OK"',
        auto_fix: false,
      });
      await wait(job.nodeId);
    } else {
      let plan = 'title: Quest example ' + kind + '\nworkspace: ' + ws + '\n';
      if (kind === 2) {
        for (const id of ['prepare', 'left', 'right', 'merge']) script(id, good);
        plan += [
          node('prepare'),
          node('left', 'prepare') + '\nmanual: true',
          node('right', 'prepare') + '\nmanual: true',
          node('merge', 'left,right'),
        ].join('\n');
      } else if (kind === 3) {
        script('produce', 'console.log("MISSING")');
        script('publish', good);
        plan += [node('produce'), node('publish', 'produce')].join('\n');
      } else {
        script(
          'solve',
          `const cp=require('node:child_process');
const r=cp.spawnSync('python',['-m','cae_lanes.calculix','study','--out','beam'],{stdio:'inherit'});
if(r.status!==0)process.exit(1);
const check=cp.spawnSync('python',['-m','cae_lanes.calculix','check','--out','beam'],{stdio:'inherit'});
if(check.status!==0)process.exit(1);
console.log('RESULT_OK');`,
        );
        plan += node('solve');
      }
      await api('plan', { markdown: plan });
      if (kind === 2) {
        await dispatch('prepare');
        await Promise.all([wait('left', 'ready'), wait('right', 'ready')]);
        await Promise.all([dispatch('left'), dispatch('right')]);
        await wait('merge');
        const rows = (await api('workbench')).nodes;
        const [l, r, m] = ['left', 'right', 'merge'].map((id) => rows.find((n) => n.id === id));
        assert(l.started < r.end && r.started < l.end && m.started >= l.end && m.started >= r.end);
        console.log('Parallel overlap and join verified');
      } else if (kind === 3) {
        await dispatch('produce');
        await wait('produce', 'failed');
        assert(!(await wait('publish', 'frozen')).job);
        script('produce', good);
        await dispatch('produce');
        await wait('publish');
        const result = await wait('produce');
        assert.equal(result.retries, 1);
        assert.notEqual(result.first, 'ok');
        assert.equal(result.final, 'ok');
      } else {
        await dispatch('solve');
        try {
          await wait('solve');
        } catch (e) {
          console.error(
            (
              await fetch(base + '/api/log?node=solve&ws=' + encodeURIComponent(ws), {
                headers: { 'x-quest-token': token },
              })
                .then((r) => r.json())
                .catch(() => null)
            )?.log || 'Check Python, cae-lanes and ccx.',
          );
          throw e;
        }
      }
    }
    console.log('PASS', kind);
    if (process.argv.includes('--keep')) {
      console.log('Press Enter to close / 回车关闭');
      await new Promise((r) => process.stdin.once('data', r));
      process.stdin.pause();
    }
  } finally {
    proc.kill();
    await exit;
    if (path.dirname(scratch) === path.resolve(os.tmpdir()) && path.basename(scratch).startsWith('quest-sample-'))
      fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}
