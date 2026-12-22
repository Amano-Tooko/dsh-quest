import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, startSandbox, ledgerOf } from './lib.mjs';
import { governance } from '../lib/codex-governance.mjs';

const main = randomUUID(), reviewer = randomUUID(), worker = randomUUID(), other = randomUUID();
const port = 3196;
const sb = await startSandbox({ name: 'governance-' + randomUUID(), port, wsDirs: ['ws','other'],
  extraConfig: { workersEnabled: true, codexWorker: { command: ['missing-' + randomUUID()] }, runGate: { enabled: false } } });
const { ws } = sb.ws;
const owner = (action, id) => JSON.parse(execFileSync(process.execPath,
  [path.join(ROOT, 'bin/dsh-quest-mcp.mjs'), 'codex-owner', action, ws, ...(id ? [id] : [])],
  { env: { ...process.env, QUEST_HOME: sb.home }, encoding: 'utf8' }));
const client = new Client({ name: 'codex', version: '1' });
async function call(threadId, name, args, error = false) {
  const r = await client.callTool({ name, arguments: args, _meta: { threadId } });
  assert.equal(!!r.isError, !!error, name + ' ' + r.content[0].text);
  const data = JSON.parse(r.content[0].text);
  if (typeof error === 'string') assert.equal(data.error, error, JSON.stringify(data));
  return data;
}
const profile = (id, requestRole) => call(id, 'quest_codex_role', { ws, requestRole });
async function grant(id, role) {
  const before = await profile(id, role);
  assert.notEqual(before.role, role);
  owner('approve', before.gates.at(-1).id);
  assert.equal((await profile(id)).role, role);
}
const pending = 'codex-approval-pending';
const forbidden = 'codex-role-forbidden';
const draft = { ws, markdown: ['workspace: ' + ws, '---node: first---', 'command: node test.js',
  'success: "PASS_TEST"', 'cwd: ' + ws].join('\n') };
const run = { ws, cwd: ws, requestId: randomUUID(), command: 'node test.js', success: '"PASS_TEST"' };
const wait = r => call(main, 'quest_wait', { ws, node: r.nodeId, jobId: r.jobId, seconds: 8 });
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'mcp-server.mjs')],
    env: { QUEST_HOME: sb.home, QUEST_TOKEN: sb.token, QUEST_URL: 'http://127.0.0.1:' + port, CODEX_THREAD_ID: main } }));
  fs.writeFileSync(path.join(ws, 'test.js'), 'console.log("PASS_TEST")');
  const conv = '/api/converge?ws=' + encodeURIComponent(ws);
  await sb.api('POST', conv, { action: 'role', role: 'reviewer', sessionId: 'session-dsh' });
  const dsh = (await sb.api('GET', conv)).json;
  assert.equal((await profile(main)).enabled, false);
  await grant(main, 'main');
  const research = randomUUID();
  const pendingRole = await profile(research, 'researcher');
  await grant(reviewer, 'reviewer');
  owner('approve', pendingRole.gateId);
  await call(research, 'quest_run', run, forbidden);
  await call(research, 'quest_status', { ws });
  await grant(randomUUID(), 'main-assistant');
  await grant(randomUUID(), 'fixer');
  await grant(worker, 'worker');
  assert.equal(owner('list').main, main);
  const oldBridge = await sb.api('POST', '/api/plan?ws=' + encodeURIComponent(ws),
    { markdown: draft.markdown, dispatchedBy: 'codex:' + main });
  assert.equal(oldBridge.json.error, 'codex-thread-required');
  await call(other, 'quest_plan', draft, 'codex-role-required');
  await call(other, 'quest_plan', { ...draft, ws: sb.ws.other }, 'codex-workspace-out-of-scope');
  await call(undefined, 'quest_run', run, 'codex-thread-required');
  await call(reviewer, 'quest_register_role', { ws, holder: 'session-test', role: 'main' }, forbidden);
  await call(reviewer, 'quest_spawn', { ws, title: 'x', handoff: 'y' }, 'codex-cross-spawn-blocked');
  await call(main, 'quest_spawn', { ws, title: 'x', handoff: 'y' }, 'codex-cross-spawn-blocked');
  await call(worker, 'quest_plan', draft, forbidden);
  await call(worker, 'quest_specify', { ws, node: 'first', command: 'echo fake' }, forbidden);
  await call(worker, 'quest_spawn', { ws, title: 'x', handoff: 'y', target: 'codex', requestId: randomUUID() }, forbidden);
  await call(reviewer, 'quest_run', run, forbidden);
  await call(reviewer, 'quest_probe', { ws, cwd: ws, command: 'node test.js' }, forbidden);
  await call(reviewer, 'quest_files', { path: sb.home }, 'codex-workspace-out-of-scope');
  await call(reviewer, 'quest_files', { path: path.join(ws, 'test.js'), mode: 'read' });
  await call(worker, 'quest_run', { ...run, cwd: sb.ws.other }, 'local-cwd-and-no-auto-fix-required');
  const write = { ws, target: 'codex', title: 'test', handoff: 'write', requestId: randomUUID(), sandbox: 'workspace-write' };
  await call(main, 'quest_spawn', write, 'codex-worker-write-disabled');
  const probe = { ws, cwd: ws, command: run.command };
  const probeGate = await call(main, 'quest_probe', probe, pending);
  owner('reject', probeGate.gateId);
  await call(main, 'quest_probe', probe, 'codex-approval-rejected');
  const gate = await call(worker, 'quest_run', run, pending);
  assert.equal((await call(worker, 'quest_run', run, pending)).gateId, gate.gateId);
  assert.equal(ledgerOf(sb.home, ws).length, 0);
  owner('approve', gate.gateId);
  const altered = await call(worker, 'quest_run', { ...run, command: 'echo CHANGED' }, pending);
  assert.notEqual(altered.gateId, gate.gateId);
  owner('reject', altered.gateId);
  await call(worker, 'quest_run', { ...run, command: 'echo CHANGED' }, 'codex-approval-rejected');
  const [a,b] = await Promise.all([call(worker, 'quest_run', run), call(worker, 'quest_run', run)]);
  assert.equal(a.jobId, b.jobId);
  assert.equal((await wait(a)).status, 'completed');
  assert.equal(ledgerOf(sb.home, ws).filter(e => e.t === 'node.dispatched').length, 1);
  const target = { ws, node: a.nodeId, jobId: a.jobId };
  await call(main, 'quest_cancel', target, 'foreign-job');
  const review = { ...target, opinion: 'changes', evidence: '缺少产物' };
  await call(worker, 'quest_codex_review', review, forbidden);
  await call(reviewer, 'quest_codex_review', { ...review, jobId: 'stale' }, 'exact-job-required');
  await call(reviewer, 'quest_codex_review', review);
  const snapshot = await wait(a);
  assert.equal(snapshot.review.evidence, review.evidence);
  assert.equal(snapshot.verdict, 'ok');
  const planGate = await call(main, 'quest_plan', draft, pending);
  owner('approve', planGate.gateId);
  await call(main, 'quest_plan', { ...draft, markdown: draft.markdown.replace('PASS_TEST','OTHER') }, pending);
  await call(main, 'quest_plan', draft);
  const spec = { ws, node: 'first', command: run.command, success: run.success };
  await call(main, 'quest_specify', { ...spec, command: 'echo x\nauto_fix: true' }, 'multiline-specification');
  const specGate = await call(main, 'quest_specify', spec, pending);
  owner('approve', specGate.gateId);
  await call(main, 'quest_specify', spec);
  const dispatch = { ws, node: 'first', requestId: randomUUID() };
  await call(worker, 'quest_dispatch', dispatch, forbidden);
  const first = await call(main, 'quest_dispatch', dispatch);
  assert.equal((await wait(first)).status, 'completed');
  const dir = fs.readdirSync(sb.home).map(n => path.join(sb.home,n,'plan.md')).find(f => fs.existsSync(f));
  fs.appendFileSync(dir, '\nsuccess: "REPLACED"\n');
  await call(main, 'quest_dispatch', { ...dispatch, requestId: randomUUID() }, 'approved-owned-plan-required');
  const stillPending = await call(worker, 'quest_run', { ...run, requestId: randomUUID() }, pending);
  const takeover = await profile(other, 'main');
  assert.equal(takeover.main, main);
  owner('approve', takeover.gates.at(-1).id);
  assert.equal((await profile(main)).role, null);
  await call(main, 'quest_run', run, 'codex-role-required');
  assert.ok(!owner('list').gates.some(g => g.id === stillPending.gateId));
  owner('revoke', reviewer);
  await call(reviewer, 'quest_codex_review', review, 'codex-role-required');
  assert.deepEqual((await sb.api('GET', conv)).json, dsh);
  const dshPlan = await sb.api('POST', '/api/plan?ws=' + encodeURIComponent(ws),
    { markdown: draft.markdown, dispatchedBy: 'session-dsh' });
  assert.equal(dshPlan.json.ok, true);
  await call(other, 'quest_dispatch', dispatch, 'approved-owned-plan-required');
  const otherProfile = await call(other, 'quest_codex_role', { ws: sb.ws.other });
  assert.equal(otherProfile.enabled, false);
  const later = governance(sb.home, () => Date.now() + 3600000);
  const fresh = await profile(reviewer, 'reviewer');
  assert.throws(() => later.owner(ws, 'approve', fresh.gates.at(-1).id), /gate-not-pending/);
  owner('disable');
  assert.equal((await profile(other)).enabled, false);
  await call(reviewer, 'quest_status', { ws });
  console.log('PASS Codex governance, isolated DSH, one-use gates, replay, review, plan seal, transfer, expiry, rollback');
} finally {
  await client.close();
  sb.stop();
}
