import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, startSandbox } from './lib.mjs';

const port = 3197;
const sb = await startSandbox({ name: 'codex-' + process.pid, port, extraConfig: { dshBaseUrl: 'http://127.0.0.1:1' } });
const ws = sb.ws.ws;
const client = new Client({ name: 'codex-test', version: '1' });
async function call(name, args, error = false) {
  const r = await client.callTool({ name, arguments: { ws, ...args } });
  const text = r.content[0].text;
  assert.equal(!!r.isError, error, text);
  return JSON.parse(text);
}
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [path.join(ROOT, 'mcp-server.mjs')],
    env: { CODEX_THREAD_ID: 'test-1', QUEST_HOME: sb.home,
      QUEST_TOKEN: sb.token, QUEST_URL: 'http://127.0.0.1:' + port },
  }));
  const wait = (node, seconds) => call('quest_wait', { node, seconds });
  assert.equal((await call('quest_wait', { node: 'missing' }, true)).error, 'node-not-found');
  fs.writeFileSync(path.join(ws, 'ok.js'), 'setTimeout(() => console.log("PASS_TEST"), 2100)');
  const run = await call('quest_run', { cwd: ws, command: 'node ok.js', success: '"PASS_TEST"', auto_fix: false });
  assert.equal(run.gate, 'whitelist', JSON.stringify(run));
  const early = await wait(run.nodeId, 1);
  assert.equal(early.waitExpired, true, JSON.stringify(early));
  const [done, concurrent] = await Promise.all([wait(run.nodeId, 15), wait(run.nodeId, 15)]);
  assert.equal(concurrent.status, 'completed');
  assert.equal(done.by, 'codex:test-1');
  assert.equal(done.status, 'completed', JSON.stringify(done));
  assert.equal(done.terminal, true);
  assert.equal(done.exitCode, 0);
  assert.equal((await wait(run.nodeId, 0)).status, 'completed');
  const peek = await call('quest_status', {});
  assert.equal(peek.recent[0].id, run.nodeId);
  const again = await call('quest_status', {});
  assert.ok(peek.unread.length);
  assert.deepEqual(again.unread, peek.unread);
  const status = () => sb.api('GET', '/api/status?ws=' + encodeURIComponent(ws));
  assert.ok((await status()).json.unread.length);
  assert.equal((await status()).json.unread.length, 0);
  fs.writeFileSync(path.join(ws, 'fail.js'), 'process.exit(3)');
  const bad = await call('quest_run', { cwd: ws, command: 'node fail.js', by: 'codex:other', auto_fix: false });
  const failed = await wait(bad.nodeId, 15);
  assert.equal(failed.by, 'codex:other');
  assert.equal(failed.status, 'failed');
  assert.equal(failed.exitCode, 3);
  const sub = path.join(ws, 'nested');
  fs.mkdirSync(sub);
  const gated = await call('quest_run', { cwd: sub, command: 'echo PASS_APPROVED', success: '"PASS_APPROVED"', auto_fix: false });
  assert.equal((await wait(gated.nodeId, 0)).status, 'gate-pending');
  const decision = await sb.api('POST', '/api/gate/decide', { id: gated.gateId, approve: true });
  assert.equal(decision.json.ok, true, JSON.stringify(decision.json));
  const approved = await wait(gated.nodeId, 10);
  assert.equal(approved.by, 'codex:test-1');
  assert.equal(approved.status, 'completed', JSON.stringify(approved));
  const plan = ['workspace: ' + ws, '---node: manual-test---', 'manual: true',
    'command: node ok.js', 'cwd: ' + ws, 'success: "PASS_TEST"'].join('\n');
  await call('quest_plan', { markdown: plan });
  await call('quest_dispatch', { node: 'manual-test' });
  const dispatched = await wait('manual-test', 12);
  assert.equal(dispatched.by, 'codex:test-1');
  assert.equal(dispatched.status, 'completed');
  console.log('PASS Codex MCP: concurrent waits, expiry, verdicts, attribution, inbox, approval, nested cwd, plan dispatch');
} finally {
  await client.close();
  sb.stop();
}
