import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, startSandbox, ledgerOf } from './lib.mjs';
import { governance, deletionReason } from '../lib/codex-governance.mjs';

const main = randomUUID(), reviewer = randomUUID(), worker = randomUUID(), other = randomUUID();
// The sandbox runs its own node --test command. Do not inherit the outer runner's recursion guard.
delete process.env.NODE_TEST_CONTEXT;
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
const decide = (gateId, decision='approve', actor=main, error=false) =>
  call(actor, 'quest_codex_role', { ws, gateId, decision }, error);
for (const cmd of ['rm -rf out','Remove-Item -Recurse out','node a.js && del x','git clean -fd',
  'python -c "import os; os.remove(path)"','node -e "fs.rmSync(path)"','rd /s test','find . -delete'])
  assert.ok(deletionReason(cmd),cmd);
for (const cmd of ['C:\\demo\\venv\\Scripts\\python.exe -B -u -X utf8 sample.py',
  'python -c "print(1)"','node test.js && echo ok','python run.py --model delta'])
  assert.equal(deletionReason(cmd), null,cmd);
async function grant(id, role) {
  const before = await profile(id, role);
  assert.notEqual(before.role, role);
  if (role === 'main') owner('approve', before.gateId);
  else await decide(before.gateId);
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
  assert.equal(pendingRole.approval, 'main');
  assert.equal(owner('list').gates.length, 0);
  await decide(pendingRole.gateId, 'approve', research, 'codex-main-required');
  await decide(pendingRole.gateId, 'approve', reviewer, 'codex-main-required');
  assert.equal((await profile(main)).delegations[0].actor, research);
  assert.equal((await call(main,'quest_status',{ws})).pendingDelegations,1);
  assert.equal((await call(reviewer,'quest_status',{ws})).pendingDelegations,undefined);
  await decide(pendingRole.gateId);
  await decide(pendingRole.gateId, 'approve', main, 'gate-not-pending');
  await call(research, 'quest_run', run, forbidden);
  await call(research, 'quest_status', { ws });
  const assistant = randomUUID();
  await grant(assistant, 'main-assistant');
  await call(main, 'quest_codex_role', { ws, revokeThread:main }, 'child-role-required');
  await call(main, 'quest_codex_role', { ws, revokeThread:assistant });
  assert.equal((await profile(assistant)).role,null);
  await grant(randomUUID(), 'fixer');
  await grant(worker, 'worker');
  const team = (actor, action, args = {}, error) => call(actor, 'quest_team', { ws, action, ...args }, error);
  {
    assert.deepEqual((await team(main, 'list')).teams, []);
    const groups = path.join(ws, '.quest', 'groups');
    assert.ok(!fs.existsSync(groups));
    const spec = { name: '临时试验', purpose: '验证工作流' };
    await team(worker, 'create', spec, 'codex-main-required');
    await team(main, 'create', { ...spec, ws: sb.ws.other }, 'codex-main-required');
    await team(other, 'list', {}, 'codex-role-required');
    assert.ok(!fs.existsSync(groups));
    const link = path.dirname(groups);
    fs.symlinkSync(sb.ws.other, link, 'junction');
    try {
      await team(main, 'create', spec, 'unsafe-team-directory');
      assert.ok(!fs.existsSync(path.join(sb.ws.other, 'groups')));
    } finally { fs.unlinkSync(link); }
    const { team: first } = await team(main, 'create', spec);
    const teamId = first.id;
    const policy = governance(sb.home);
    assert.equal(policy.dashboard(ws).teams, undefined);
    assert.equal(policy.dashboard(ws, owner('dashboard-key').key).teams[0].id, teamId);
    assert.ok(fs.statSync(first.output).isDirectory());
    assert.ok(fs.existsSync(first.memory));
    fs.appendFileSync(first.memory, 'remember');
    await team(main, 'create', spec, 'duplicate-team-name');
    await team(main, 'assign', { teamId, threadId: other }, 'child-role-required');
    await team(main, 'assign', { teamId, threadId: reviewer, persona: '独立审核' });
    await team(main, 'assign', { teamId, threadId: worker, persona: '试验员' });
    assert.equal((await profile(worker)).teams[0].assignment.persona, '试验员');
    assert.equal((await profile(reviewer)).teams[0].assignment.role, 'reviewer');
    assert.equal((await team(worker, 'list')).teams[0].members, undefined);
    await team(reviewer, 'archive', { teamId }, 'codex-main-required');
    await team(main, 'remove', { teamId, threadId: reviewer });
    assert.deepEqual((await team(reviewer, 'list')).teams, []);
    const renamed = await team(main, 'update', { teamId, name: '整合组' });
    assert.equal(renamed.team.memory, first.memory);
    const targetId = (await team(main, 'create', spec)).team.id;
    await team(main, 'merge', { teamId, targetId });
    assert.equal((await profile(worker)).teams[0].id, targetId);
    await team(main, 'update', { teamId, name: 'closed' }, 'active-team-required');
    assert.ok(fs.readFileSync(first.memory, 'utf8').endsWith('remember'));
    await team(main, 'archive', { teamId: targetId });
    assert.deepEqual((await profile(worker)).teams, []);
    const last = (await team(main, 'create', spec)).team;
    await team(main, 'assign', { teamId: last.id, threadId: worker });
    await team(main, 'assign', { teamId: last.id, threadId: research });
    await call(main, 'quest_codex_role', { ws, revokeThread: research });
    assert.equal((await team(main, 'list')).teams.at(-1).members[research], undefined);
  }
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
  await call(main, 'quest_probe', probe);
  await call(main,'quest_probe',{ ...probe, command:'python -c "print(1)"' });
  const testJob = await call(main,'quest_run',{ ...run, command:'node --test test.js', requestId: randomUUID() });
  assert.equal(testJob.gate,'codex-main');
  assert.equal((await wait(testJob)).status,'completed');
  assert.equal(ledgerOf(sb.home,ws).find(e=>e.t==='probe.run').authority,'codex-main');
  const direct = await call(main, 'quest_run', { ...run, requestId: randomUUID() });
  assert.equal(direct.gate, 'codex-main');
  assert.equal((await wait(direct)).status,'completed');
  const risk = { ...run, requestId:randomUUID(), command:'node -e "require(\'fs\').unlinkSync(\'absent.tmp\')"' };
  const gateRisk = await call(main, 'quest_run', risk, pending);
  await decide(gateRisk.gateId, 'approve', main, 'delegation-forbidden');
  owner('reject', gateRisk.gateId);
  await call(main, 'quest_run', risk, 'codex-approval-rejected');
  await call(worker, 'quest_run', risk, 'refer-risk-to-main');
  assert.equal(owner('list').gates.length, 0);
  const inline = await call(main,'quest_run',{ ...run, requestId:randomUUID(), command:'node -e "console.log(123)"', success:'"123"' });
  assert.equal(inline.gate,'codex-main');
  await wait(inline);
  const [a,b] = await Promise.all([call(worker, 'quest_run', run), call(worker, 'quest_run', run)]);
  assert.equal(a.gate, 'codex-worker');
  assert.deepEqual((await profile(main)).delegations, []);
  assert.equal(a.jobId, b.jobId);
  assert.equal((await wait(a)).status, 'completed');
  assert.equal(ledgerOf(sb.home, ws).filter(e => e.t === 'node.dispatched' && e.jobId === a.jobId).length, 1);
  const target = { ws, node: a.nodeId, jobId: a.jobId };
  await call(main, 'quest_cancel', target, 'foreign-job');
  const review = { ...target, opinion: 'changes', evidence: '缺少产物' };
  await call(worker, 'quest_codex_review', review, forbidden);
  await call(reviewer, 'quest_codex_review', { ...review, jobId: 'stale' }, 'exact-job-required');
  await call(reviewer, 'quest_codex_review', review);
  const snapshot = await wait(a);
  assert.equal(snapshot.review.evidence, review.evidence);
  assert.equal(snapshot.verdict, 'ok');
  const dangerousPlan = { ...draft, markdown: draft.markdown.replace('node test.js','node test.js && del file') };
  assert.equal(owner('list').gates.length,0);
  const planGate = await call(main,'quest_plan',dangerousPlan,pending);
  owner('reject',planGate.gateId);
  await call(main, 'quest_plan', draft);
  await call(main, 'quest_plan', { ...draft,force:true });
  const extended = { ws, markdown: draft.markdown + '\n---node: extra---\ncommand: C:\\demo\\venv\\Scripts\\python.exe -B -u -X utf8 sample.py\ncwd: '+ws+'\nsuccess: "OK"' };
  await call(main,'quest_plan',extended);
  const conflict = await call(main,'quest_plan',draft,true);
  assert.deepEqual(conflict.dropped.map(n=>n.id),['extra']);
  assert.equal(owner('list').gates.length,0);
  const drop = await call(main,'quest_plan',{...draft,force:true},pending);
  assert.match(drop.reason,/extra/);
  owner('approve',drop.gateId);
  await call(main,'quest_plan',{...draft,force:true});
  const spec = { ws, node: 'first', command: run.command, success: run.success };
  await call(main, 'quest_specify', { ...spec, command: 'echo x\nauto_fix: true' }, 'multiline-specification');
  await call(main, 'quest_specify', { ...spec, command:'node -e 123' });
  await call(main, 'quest_specify', spec);
  const dispatch = { ws, node: 'first', requestId: randomUUID() };
  await call(worker, 'quest_dispatch', dispatch, forbidden);
  const first = await call(main, 'quest_dispatch', dispatch);
  assert.equal((await wait(first)).status, 'completed');
  const dir = fs.readdirSync(sb.home).map(n => path.join(sb.home,n,'plan.md')).find(f => fs.existsSync(f));
  // Independent round, no template boilerplate. Archive errors must leave first intact.
  const next = { ws, markdown: draft.markdown.replace('first---','second---').replace('node test.js','node slow.js') };
  const archiveDir = path.join(path.dirname(dir), 'plans');
  const planSnapshot = fs.readFileSync(dir, 'utf8');
  fs.renameSync(archiveDir, archiveDir + '.saved');
  try {
    fs.writeFileSync(archiveDir, 'blocked');
    await call(main, 'quest_plan', next, 'plan-archive-failed');
    assert.equal(fs.readFileSync(dir, 'utf8'), planSnapshot);
  } finally {
    fs.unlinkSync(archiveDir);
    fs.renameSync(archiveDir + '.saved', archiveDir);
  }
  fs.writeFileSync(path.join(ws,'slow.js'), 'setTimeout(()=>console.log("PASS_TEST"),2200)');
  assert.equal((await call(main,'quest_capabilities',{})).capabilities.codexCompletedArchive,true);
  const changed = await call(main, 'quest_plan', next);
  assert.equal(fs.readFileSync(path.join(archiveDir,changed.archived),'utf8'),planSnapshot);
  assert.deepEqual(changed.nodes,['second']);
  assert.equal(owner('list').gates.length,0);
  const second = await call(main,'quest_dispatch',{ws,node:'second',requestId:randomUUID()});
  await call(main,'quest_plan',{...draft,force:true},'plan-node-running');
  assert.equal((await wait(second)).status,'completed');
  const light = await call(main,'quest_plan',{ws,markdown:draft.markdown.replace('success: "PASS_TEST"','')});
  assert.ok(light.warnings.some(w=>w.includes('success')));
  assert.equal(owner('list').gates.length,0);
  fs.appendFileSync(dir, '\nsuccess: "REPLACED"\n');
  await call(main, 'quest_dispatch', { ...dispatch, requestId: randomUUID() }, 'approved-owned-plan-required');
  const stillPending = await call(main, 'quest_run', { ...risk, requestId: randomUUID() }, pending);
  const takeover = await profile(other, 'main');
  assert.equal(takeover.main, main);
  await decide(takeover.gateId, 'approve', main, 'delegation-forbidden');
  owner('approve', takeover.gates.at(-1).id);
  assert.equal((await profile(main)).role, null);
  await call(main, 'quest_run', run, 'codex-role-required');
  assert.ok(!owner('list').gates.some(g => g.id === stillPending.gateId));
  assert.equal((await profile(reviewer)).role,null);
  assert.equal((await profile(worker)).role,null);
  assert.deepEqual((await profile(other)).delegations,[]);
  assert.deepEqual((await team(other, 'list')).teams.at(-1).members, {});
  assert.throws(() => governance(sb.home).owner(ws, 'approve', stillPending.gateId), /gate-not-pending/);
  await call(reviewer, 'quest_codex_review', review, 'codex-role-required');
  assert.deepEqual((await sb.api('GET', conv)).json, dsh);
  const dshPlan = await sb.api('POST', '/api/plan?ws=' + encodeURIComponent(ws),
    { markdown: draft.markdown, dispatchedBy: 'session-dsh' });
  assert.equal(dshPlan.json.ok, true);
  await call(other, 'quest_dispatch', dispatch, 'approved-owned-plan-required');
  await call(other,'quest_plan',draft);
  assert.equal(owner('list').gates.length, 0);
  const otherProfile = await call(other, 'quest_codex_role', { ws: sb.ws.other });
  assert.equal(otherProfile.enabled, false);
  const later = governance(sb.home, () => Date.now() + 3600000);
  const fresh = await profile(reviewer, 'main');
  assert.throws(() => later.owner(ws, 'approve', fresh.gates.at(-1).id), /gate-not-pending/);
  owner('disable');
  assert.equal((await profile(other)).enabled, false);
  await call(reviewer, 'quest_status', { ws });
  console.log('PASS Codex governance, isolated DSH, one-use gates, replay, review, plan seal, transfer, expiry, rollback');
} finally {
  await client.close();
  sb.stop();
}
