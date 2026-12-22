import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, SERVER, startSandbox, killTree, waitFor, ledgerOf } from './lib.mjs';

const port = 3198;
const sb = await startSandbox({ name: 'codex-retry-' + process.pid, port, wsDirs: ['a','b'],
  extraConfig: { dshBaseUrl: 'http://127.0.0.1:1' } });
const { a, b } = sb.ws;
let service = sb.proc;
const clients = [];
async function connect(name) {
  const c = new Client({ name, version: '1' });
  clients.push(c);
  await c.connect(new StdioClientTransport({
    command: process.execPath, args: [path.join(ROOT, 'mcp-server.mjs')],
    env: { QUEST_HOME: sb.home, QUEST_TOKEN: sb.token, QUEST_URL: 'http://127.0.0.1:' + port },
  }));
  return async (name, args, error = false) => {
    const r = await c.callTool({ name, arguments: args });
    assert.equal(!!r.isError, error, r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
}
try {
  const [codex, other, dsh] = await Promise.all(['codex', 'codex-test', 'dsh'].map(connect));
  const info = await codex('quest_capabilities', {});
  assert.equal(info.capabilities.requestId, true);
  assert.equal(info.defaultBy, 'codex:local');
  assert.equal((await dsh('quest_capabilities', {})).defaultBy, undefined);
  await codex('quest_dispatch', { node: 'train' }, true);
  for (const ws of [a, b]) {
    fs.writeFileSync(path.join(ws, 'train.js'), ws === a ? 'process.exit(7)' : 'console.log("PASS_B")');
    const markdown = ['workspace: ' + ws, '---node: train---', 'manual: true', 'command: node train.js',
      'cwd: ' + ws, 'success: "PASS_B"'].join('\n');
    await codex('quest_plan', { ws, markdown });
  }
  const dispatch = (ws, requestId, by) => ({ ws, node: 'train', requestId, by });
  const first = dispatch(a, 'run1', 'codex:A');
  const [one, duplicate, two] = await Promise.all([
    codex('quest_dispatch', first), other('quest_dispatch', first),
    codex('quest_dispatch', dispatch(b, 'run1', 'codex:B')),
  ]);
  assert.deepEqual(duplicate, one);
  assert.ok(one.jobId && two.jobId && one.jobId !== two.jobId);
  const wait = (ws, jobId, seconds = 8) => codex('quest_wait', { ws, node: 'train', seconds, jobId });
  const [failed, passed] = await Promise.all([wait(a, one.jobId), wait(b, two.jobId)]);
  assert.equal(failed.by, 'codex:A');
  assert.equal(failed.exitCode, 7);
  assert.equal(passed.by, 'codex:B');
  assert.equal(passed.status, 'completed');
  assert.equal(ledgerOf(sb.home, a).filter(e => e.t === 'node.dispatched').length, 1);
  await codex('quest_status', { ws: a });
  const unread = (await dsh('quest_status', { ws: a })).unread;
  assert.ok(unread.some(e => e.node === 'train'));
  assert.ok(unread.every(e => !e.wsKey || !e.wsKey.endsWith('-b')));
  assert.ok((await dsh('quest_status', { ws: b })).unread.some(e => e.node === 'train'));
  fs.writeFileSync(path.join(a, 'train.js'), 'setTimeout(()=>console.log("PASS_B"),1200)');
  const rerun = await codex('quest_dispatch', dispatch(a, 'run2', 'codex:A'));
  assert.notEqual(one.jobId, rerun.jobId);
  const stale = await codex('quest_wait', { ws: a, node: 'train', jobId: one.jobId }, true);
  assert.equal(stale.error, 'job-changed');
  const wrongCancel = await codex('quest_cancel', { ws: a, node: 'train', jobId: one.jobId }, true);
  assert.equal(wrongCancel.error, 'job-changed');
  const live = await wait(a, rerun.jobId, 0);
  assert.equal(live.status, 'running');
  for (const key of ['endedAt','exitCode','detail','verdict','summary']) assert.equal(live[key], undefined);
  assert.equal((await wait(a, rerun.jobId)).status, 'completed');
  const gated = { ws: a, cwd: a, command: 'echo APPROVAL', requestId: 'gate1' };
  const gate = await codex('quest_run', gated);
  assert.equal(gate.gate, 'pending-confirm');
  assert.deepEqual(await other('quest_run', gated), gate);
  assert.equal((await other('quest_run', { ...gated, title: 'changed' }, true)).status, 409);
  await sb.api('POST', '/api/gate/decide', { id: gate.gateId, approve: false });
  assert.equal((await codex('quest_wait', { ws: a, node: gate.nodeId })).status, 'gate-rejected');
  const args = { ws: a, cwd: a, command: 'node train.js', success: '"PASS_B"', requestId: 'quick1' };
  const quick = await other('quest_run', args);
  const disconnected = other('quest_wait', { ws: a, node: quick.nodeId }).catch(() => null);
  await new Promise(resolve => setTimeout(resolve, 120));
  await clients[1].close();
  await disconnected;
  const done = await codex('quest_wait', { ws: a, node: quick.nodeId });
  assert.equal(done.status, 'completed');
  assert.equal(done.jobId, quick.jobId);
  fs.writeFileSync(path.join(a, 'slow.js'), 'setTimeout(()=>{},20000)');
  const slow = await codex('quest_run', { ws: a, cwd: a, command: 'node slow.js', requestId: 'slow' });
  const target = { ws: a, node: slow.nodeId, jobId: slow.jobId };
  const waiting = codex('quest_wait', target);
  await codex('quest_cancel', target);
  assert.equal((await waiting).status, 'cancelled');
  assert.equal((await codex('quest_cancel', target, true)).error, 'job-not-active');
  // Retry with no client-side state after restarting the service on the same ledger.
  sb.stop();
  service = spawn(process.execPath, [SERVER, '--home', sb.home, '--port', String(port)], { stdio: 'ignore' });
  assert.ok(await waitFor(async () => (await sb.api('GET', '/api/ping').catch(() => null))?.status === 200, 8000));
  assert.deepEqual(await codex('quest_run', args), quick);
  assert.deepEqual(await codex('quest_dispatch', first), one);
  assert.equal((await codex('quest_wait', { ws: a, node: quick.nodeId })).jobId, quick.jobId);
  assert.equal(ledgerOf(sb.home, a).filter(e => e.t === 'node.dispatched' && e.node === quick.nodeId).length, 1);
  console.log('PASS Codex retry, concurrent clients, DSH inbox, job isolation, gate, disconnect and restart');
} finally {
  await Promise.allSettled(clients.map(c => c.close()));
  if (service.exitCode == null) killTree(service.pid);
}
