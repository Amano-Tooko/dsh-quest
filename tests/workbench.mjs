import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { once } from 'node:events';
import { startSandbox } from './lib.mjs';
import { adapters } from '../lib/workbench-plugins.mjs';
for (const page of ['dashboard.html', 'dashboard-v2.html']) {
  const source = fs.readFileSync(new URL('../' + page, import.meta.url), 'utf8');
  new vm.Script(source.split('<script>')[1].split('</script>')[0]);
}
const port = 32903;
const s = await startSandbox({ name: 'bench-' + process.pid, port });
try {
  const base = 'http://127.0.0.1:' + port;
  assert.equal((await fetch(base + '/api/workbench?ws=ws')).status, 401);
  assert.equal((await fetch(base + '/workbench/app.js')).status, 200);
  const dir = path.join(s.home, 'ws');
  const plan = 'workspace: ws\n---node: current---\ncommand: echo ok\n';
  fs.writeFileSync(path.join(dir, 'plan.md'), plan);
  const ledger = path.join(dir, 'ledger.jsonl');
  const add = (t, node, extra = {}) =>
    fs.appendFileSync(ledger, JSON.stringify({ t, node, at: new Date().toISOString(), ...extra }) + '\n');
  add('node.dispatched', 'old');
  add('node.failed', 'old');
  add('plan.archived');
  add('node.dispatched', 'current', { jobId: 'a' });
  add('node.judged', 'current', { verdict: 'suspect' });
  add('node.failed', 'current');
  const get = async (q) => (await s.api('GET', '/api/workbench?ws=ws' + q)).json;
  const a = await get('');
  assert.equal(a.nodes.length, 1);
  assert.equal(a.nodes[0].status, 'failed');
  const since = '&since=' + a.version;
  assert.equal((await get(since)).unchanged, true);
  add('node.dispatched', 'current', { jobId: 'b' });
  add('node.judged', 'current', { verdict: 'ok' });
  add('node.completed', 'current');
  const [b, c] = await Promise.all([get(since), get(since)]);
  assert.deepEqual(b.delta, c.delta);
  assert.equal(b.delta.length, 1);
  assert.equal(b.delta[0].first, 'suspect');
  assert.equal(b.delta[0].final, 'ok');
  assert.equal(b.delta[0].retries, 1);
  assert.equal((await get('')).nodes[0].job, 'b');
  const tray=await get('&tray=1');
  assert.equal(tray.done,1);assert.equal(tray.completed,1);assert.equal(tray.nodes,undefined);
  for(let i=0;i<500;i++){
    add('node.dispatched','quick-burst-'+i,{jobId:'test-'+i});
    add('node.completed','quick-burst-'+i);
  }
  const clients=await Promise.all(Array.from({length:16},()=>get('&tray=1&since='+tray.version)));
  assert.ok(clients.every(c=>c.completed===501&&c.recent.length<=4&&c.version===clients[0].version));
  assert.equal((await get('&tray=1&since='+clients[0].version)).completed,501);
  assert.equal(fs.existsSync(path.join(dir, 'progress.md')), false);
  fs.writeFileSync(ledger, '');
  assert.equal((await get('')).nodes[0].status, 'pending');
} finally {
  s.stop();
}
let calls = 0;
const host = http.createServer((req, res) => {
  calls++;
  if (
    req.headers.cookie !== 'test=allowed' ||
    req.method !== 'GET' ||
    new URL(req.url, 'http://localhost').searchParams.get('ws') !== 'D:/work'
  ) {
    res.writeHead(403);
    return res.end();
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(
    JSON.stringify(
      req.url.includes('task-summary')
        ? {
            tasks: [
              { title: 'yes', workspace: 'D:/work' },
              { title: 'other', workspace: 'D:/other' },
              { title: 'unassigned' },
            ],
          }
        : {
            tasks: [{ pid: 101, cmd: 'hidden', cwd: 'hidden', runSeconds: 9, memMb: 44 }],
            currentWs: 'D:/work',
            totalCpu: 7,
            gpu: { available: true, util: 6 },
          },
    ),
  );
});
host.listen(0, '127.0.0.1');
await once(host, 'listening');
try {
  const cfg = { origin: 'http://127.0.0.1:' + host.address().port, resource: true, summary: true };
  const load = adapters('test=allowed');
  for (const bad of [
    {},
    { ...cfg, origin: 'https://example.org' },
    { ...cfg, origin: cfg.origin + '@example.org' },
  ])
    assert((await load(bad, 'summary', 'D:/work')).message);
  assert.equal(calls, 0);
  const [a, b] = await Promise.all([load(cfg, 'summary', 'D:/work'), load(cfg, 'summary', 'D:/work')]);
  assert.deepEqual(a, b);
  assert.equal(calls, 1);
  assert.equal(a.tasks.length, 1);
  assert.equal(a.tasks[0].title, 'yes');
  const r = await load(cfg, 'resource', 'D:/work');
  assert.equal(r.gpu, 6);
  assert.equal(r.tasks[0].sec, 9);
  assert(!JSON.stringify(r).includes('hidden'));
  assert((await adapters('bad')(cfg, 'summary', 'D:/work')).message);
} finally {
  host.close();
}
console.log('PASS workbench auth, deltas, truncation, concurrent readers, optional adapters and isolation');
