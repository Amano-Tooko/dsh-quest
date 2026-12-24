import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createCodexReceipts, deliverToCodex } from '../lib/codex-receipts.mjs';
import { ROOT, startSandbox, waitFor, ledgerOf, sleep } from './lib.mjs';

const a = randomUUID(), b = randomUUID();
const history = [], sends = [];
function outbox() {
  const box = createCodexReceipts({
    config: { batchMs: 50 },
    append: (ws, e) => { history.push(e); box.observe(ws, e); },
    deliver: async items => {
      sends.push(items.map(i => i.threadId));
      return { status: 'queued', queueId: randomUUID(), resume: 'requested' };
    },
  });
  return box;
}
let box = outbox();
for (const [thread, node] of [[a,'a1'], [a,'a2'], [b,'b1']]) {
  history.push({ t: 'node.dispatched', node, jobId: randomUUID(), codexReceipt: 'resume', dispatchedBy: 'codex:' + thread });
  history.push({ t: 'node.completed', node, at: new Date().toISOString() });
}
function replay() {
  box = outbox();
  for (const e of history) box.observe('ws', e, true);
  box.recover();
}
replay();
assert.ok(await waitFor(() => sends.length === 2, 1500, 50));
assert.deepEqual(sends, [[a,a],[b]]);
const batchId = box.list(a)[0].batchId;
assert.equal(box.list(a, batchId).length, 2);
assert.deepEqual(box.list(b, batchId), []);
replay();
await sleep(100);
assert.equal(sends.length, 2);
history.push({ t: 'notify.codex', ids: [batchId], status: 'sending' });
replay();
assert.ok(box.list(a).some(i => i.status === 'uncertain'));
assert.equal(sends.length, 2);
const warning = await deliverToCodex([{ threadId: a, mode: 'resume', id: batchId, node: 'UNTRUSTED_LOG' }],
  {}, (exe, args, opts, cb) => {
    assert.equal(opts.shell, false);
    assert.ok(args.includes('--resume') && args.includes(a));
    assert.ok(!args.join(' ').includes('UNTRUSTED_LOG'));
    cb(null, 'Queued message 123 for thread ' + a + '.', 'Warning: message was queued, but could not resume thread');
  });
assert.equal(warning.status, 'queued');
assert.equal(warning.resume, 'failed');

const managed = { autoStartDaemon: true, executable: 'packaged-codex' };
const calls = [];
function fakeCli(exe, args, options, cb) {
  calls.push(args[0]);
  assert.equal(exe, managed.executable);
  assert.equal(options.shell, false);
  if (args[0] === 'app-server') {
    assert.deepEqual(args, ['app-server','daemon','start']);
    return cb(null, '{}', '');
  }
  cb(null, 'Queued message 456 for thread ' + a, '');
}
const resumeBatch = [{ threadId:a, mode:'resume', id:batchId }];
const results = await Promise.all([1,2].map(() => deliverToCodex(resumeBatch, managed, fakeCli)));
assert.deepEqual(calls, ['app-server','queue','queue']);
assert.ok(results.every(r => r.resume === 'requested'));
calls.length = 0;
await deliverToCodex([{...resumeBatch[0], mode:'queue'}], managed, fakeCli);
await deliverToCodex(resumeBatch, {...managed, remote:'ws://127.0.0.1:5555'}, fakeCli);
assert.deepEqual(calls, ['queue','queue']);
calls.length = 0;
const fallback = await deliverToCodex(resumeBatch, managed, (_,args,opts,cb) => {
  calls.push(args[0]);
  if (args[0] === 'app-server') return cb(new Error(), '', 'no complete local package');
  cb(null, 'Queued message 789 for thread ' + a, 'Could not resume thread');
});
assert.deepEqual(calls, ['app-server','queue']);
assert.equal(fallback.status, 'queued');
assert.equal(fallback.resume, 'failed');
assert.equal(fallback.reason, 'daemon-package-missing');

const busy = await deliverToCodex(resumeBatch, {}, (_,args,opts,cb) =>
  cb(null, 'Queued message 123 for thread ' + a, 'Warning: message was queued, but could not resume thread ' + a + ': thread/resume failed: thread ' + a + ' already has an active writer (code -32600)'));
assert.equal(busy.status, 'queued');
assert.equal(busy.resume, 'owner-active');
assert.equal(busy.reason, 'active-writer');
const offline = await deliverToCodex(resumeBatch, {}, (_,args,opts,cb) =>
  cb(null, 'Queued message 321 for thread ' + a, 'could not resume thread: failed to connect to app-server-control.sock'));
assert.equal(offline.reason, 'daemon-unreachable');

const port = 3199;
const sb = await startSandbox({ name: 'codex-receipts-' + process.pid, port,
  extraConfig: { codexReceipts: { executable: 'quest-test-missing-cli-' + randomUUID(), batchMs: 60 } } });
const ws = sb.ws.ws;
const client = new Client({ name: 'codex', version: '1' });
async function call(threadId, name, args, error = false) {
  const r = await client.callTool({ name, arguments: args, _meta: { threadId } });
  assert.equal(!!r.isError, error, r.content[0].text);
  return JSON.parse(r.content[0].text);
}
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'mcp-server.mjs')],
    env: { QUEST_HOME: sb.home, QUEST_TOKEN: sb.token, QUEST_URL: 'http://127.0.0.1:' + port, CODEX_THREAD_ID: b } }));
  assert.equal((await call(a, 'quest_capabilities', {})).defaultBy, 'codex:' + a);
  await call(undefined, 'quest_run', { ws, cwd: ws, command: 'node bad.js', receipt: 'queue' }, true);
  await call(a, 'quest_run', { ws, cwd: ws, command: 'node bad.js', receipt: 'resume', by: 'codex:' + b }, true);
  const markdown = ['workspace: ' + ws, '---node: first---', 'command: cmd /c echo DONE', 'success: "DONE"', 'cwd: ' + ws,
    '---node: next---', 'after: first', 'command: cmd /c exit 7', 'cwd: ' + ws,
    '---node: blocked---', 'after: next', 'command: cmd /c echo never', 'cwd: ' + ws].join('\n');
  const plan = await call(a, 'quest_plan', { ws, markdown, receipt: 'resume' });
  assert.equal(plan.owner, 'codex:' + a);
  fs.writeFileSync(path.join(ws, 'ok.js'), 'console.log("PASS_TEST")');
  const quick = await call(b, 'quest_run', { ws, cwd: ws, command: 'node ok.js', success: '"PASS_TEST"', receipt: 'pull' });
  const done = await call(b, 'quest_wait', { ws, node: quick.nodeId, seconds: 10 });
  assert.equal(done.status, 'completed');
  assert.equal(done.delivery, undefined);
  const gate = await call(b, 'quest_run', { ws, cwd: ws, command: 'echo gated', receipt: 'queue' });
  await sb.api('POST', '/api/gate/decide', { id: gate.gateId, approve: false });
  await call(a, 'quest_dispatch', { ws, node: 'first' });
  const next = await call(a, 'quest_wait', { ws, node: 'next', seconds: 10 });
  assert.equal(next.by, 'codex:' + a);
  assert.equal(next.status, 'failed');
  const list = async thread => (await call(thread, 'quest_receipts', { ws })).items;
  assert.ok(await waitFor(async () => (await list(a)).length === 3, 3000, 80));
  const items = await list(a);
  assert.deepEqual(items.map(i => i.event).sort(), ['node.completed', 'node.failed', 'node.frozen']);
  assert.ok(items.every(i => i.mode === 'resume' && i.ws === ws));
  assert.deepEqual((await list(b)).map(i => i.event), ['gate.rejected']);
  assert.ok(await waitFor(async () => (await list(a)).every(i => i.reason === 'cli-not-found'), 2500, 100));
  const snapshot = await call(a, 'quest_wait', { ws, node: 'next', jobId: next.jobId, seconds: 0 });
  assert.equal(snapshot.delivery.reason, 'cli-not-found');
  assert.equal(snapshot.delivery.receiptId, items.find(i => i.node === 'next').id);
  assert.deepEqual((await call(b, 'quest_receipts', { receiptId: items[0].id })).items, []);
  const receiptId = snapshot.delivery.receiptId;
  await call(b, 'quest_receipts', { receiptId });
  assert.ok(!(await list(a)).some(i => i.fetchedAt));
  const fetched = (await call(a, 'quest_receipts', { receiptId })).items[0];
  assert.ok(fetched.fetchedAt);
  assert.equal(fetched.reason, 'cli-not-found');
  assert.equal((await call(a, 'quest_receipts', { receiptId })).items[0].fetchedAt, fetched.fetchedAt);
  assert.equal(ledgerOf(sb.home,ws).filter(e=>e.t==='notify.codex' && e.fetchedAt).length,1);
  assert.ok(!ledgerOf(sb.home, ws).some(e => ['notify.escalate','notify.receipt'].includes(e.t)));
  console.log('PASS thread metadata, DAG isolation, gate rejection, batching, recovery, uncertain delivery, CLI warning');
} finally {
  await client.close();
  sb.stop();
}
