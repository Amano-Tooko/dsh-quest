import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { permitReadOnlyNonGit } from '../lib/codex-worker.mjs';
import { governance } from '../lib/codex-governance.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, startSandbox, ledgerOf } from './lib.mjs';

const parent = randomUUID(), other = randomUUID(), worker = randomUUID();
const fixture = `
  const assert = require('node:assert/strict');
  const args = process.argv.slice(1);
  assert.equal(args[0], 'exec');
  const sandbox = args[args.indexOf('--sandbox') + 1];
  assert.equal(process.env.QUEST_TOKEN, undefined);
  assert.equal(process.env.CODEX_THREAD_ID, undefined);
  assert.ok(!args.join(' ').includes('PRIVATE'));
  const prompt = require('node:fs').readFileSync(0, 'utf8');
  assert.ok(prompt.includes('PRIVATE'));
  assert.equal(args.includes('--skip-git-repo-check'),prompt.includes('ALLOW_ROOT'));
  assert.equal(sandbox, prompt.includes('WRITE_TEST') ? 'workspace-write' : 'read-only');
  if (prompt.includes('ROLE_TEST')) assert.ok(prompt.includes('只读核对'));
  if (prompt.includes('UNTRUSTED')) {
    console.error('PRIVATE Not inside a trusted directory and --skip-git-repo-check was not specified.');
    process.exit(1);
  }
  const emit = o => console.log(JSON.stringify(o));
  emit({type:'thread.started',thread_id:'${worker}'});
  if (prompt.includes('HANG')) setTimeout(() => {}, 30000);
  else if (prompt.includes('FAIL')) emit({type:'turn.failed'});
  else if (!prompt.includes('EMPTY')) {
    const schema = JSON.parse(require('node:fs').readFileSync(args[args.indexOf('--output-schema')+1], 'utf8'));
    assert.deepEqual(schema.required,['outcome','summary','evidence','remaining']);
    const result = { outcome:'completed', summary:'verified fixture result', evidence:['source:12'], remaining:[] };
    if (prompt.includes('DENIED')) Object.assign(result,{outcome:'blocked', summary:'approval request failed',remaining:['读取源码']});
    if (prompt.includes('PARTIAL')) result.remaining.push('未能写入');
    if (prompt.includes('NO_PROOF')) result.evidence=[];
    if (prompt.includes('NOT_DONE')) result.summary='任务未完成，只提供建议';
    const text=prompt.includes('PLAIN')?'未能读取文件，任务未完成':JSON.stringify(result);
    emit({type:'item.completed',item:{type:'agent_message',text}});
    process.stdout.write(JSON.stringify({type:'turn.completed'}));
  }
`;
const port = 3198;
const sb = await startSandbox({ name: 'worker-' + randomUUID(), port, extraConfig: {
  workersEnabled: true, codexWorker: { command: [process.execPath, '-e', fixture, '--'] },
  codexReceipts: { executable: 'missing-' + randomUUID() },
} });
const ws = sb.ws.ws;
const client = new Client({ name: 'codex', version: '1' });
async function call(name, args, error = false, threadId = parent) {
  const r = await client.callTool({ name, arguments: args, _meta: { threadId } });
  assert.equal(!!r.isError, error, r.content[0].text);
  return JSON.parse(r.content[0].text);
}
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(ROOT, 'mcp-server.mjs')],
    env: { QUEST_HOME: sb.home, QUEST_TOKEN: sb.token, QUEST_URL: 'http://127.0.0.1:' + port } }));
  const caps = await call('quest_capabilities', {});
  assert.deepEqual(caps.spawnTargets, ['codex']);
  assert.equal(caps.spawnTarget, 'codex');
  for (const target of [undefined, 'dsh']) {
    const denied = await call('quest_spawn', { ws, title:'review', handoff:'do not send', target }, true);
    assert.equal(denied.error, 'codex-cross-spawn-blocked');
  }
  assert.deepEqual(ledgerOf(sb.home, ws), []);
  const req = { target: 'codex', ws, title: 'Verify', handoff: 'PRIVATE & echo test', requestId: randomUUID(), receipt: 'queue' };
  await call('quest_spawn', { ...req, requestId: undefined }, true);
  await call('quest_spawn', req, true, null);
  await call('quest_spawn', { ...req, dispatchedBy: 'codex:' + other }, true);
  await call('quest_spawn', { ...req, sandbox: 'workspace-write', requestId: randomUUID() }, true);
  const run = await call('quest_spawn', req);
  assert.deepEqual(await call('quest_spawn', req), run);
  await call('quest_spawn', req, true, other);
  const wait = r => call('quest_wait', { ws, node: r.nodeId, jobId: r.jobId, seconds: 10 });
  const done = await wait(run);
  assert.equal(done.status, 'completed', JSON.stringify(done));
  assert.equal(done.codexWorker.threadId, worker);
  assert.equal(done.by, 'codex:' + parent);
  assert.equal(done.summary, 'verified fixture result');
  assert.match(JSON.stringify(await call('quest_log', { ws, node: run.nodeId })), /verified fixture result/);
  assert.equal((await call('quest_receipts', { ws })).items[0].jobId, run.jobId);
  assert.deepEqual((await call('quest_receipts', { ws }, false, worker)).items, []);
  for (const mode of ['FAIL', 'EMPTY', 'HANG']) {
    const r = await call('quest_spawn', { ...req, handoff: 'PRIVATE ' + mode, requestId: randomUUID() });
    if (mode === 'HANG') await call('quest_cancel', { ws, node: r.nodeId, jobId: r.jobId, reason: 'test' });
    assert.equal((await wait(r)).status, mode === 'HANG' ? 'cancelled' : 'failed');
  }
  const blocked = await wait(await call('quest_spawn', { ...req, handoff:'PRIVATE UNTRUSTED', requestId:randomUUID() }));
  assert.equal(blocked.status,'failed');
  assert.equal(blocked.detail,'cli-workspace-untrusted');
  assert.equal(blocked.codexWorker.threadId,undefined);
  const cases = {DENIED:'cli-approval-failed',PARTIAL:'worker-partial',NO_PROOF:'worker-no-evidence',NOT_DONE:'worker-partial',PLAIN:'invalid-worker-report'};
  for (const [mode,detail] of Object.entries(cases)) {
    const r = await call('quest_spawn', { ...req, handoff:'PRIVATE '+mode, requestId:randomUUID() });
    const result = await wait(r);
    assert.equal(result.status,'failed');
    assert.equal(result.verdict,'failed');
    assert.equal(result.detail,detail);
    assert.equal(result.exitCode,0);
    const receipt=(await call('quest_receipts',{ws})).items.find(e=>e.jobId===r.jobId);
    assert.equal(receipt.event,'node.failed');
    assert.equal(receipt.status,'pending'); // Delivery state, independent of execution failure.
    assert.ok(!ledgerOf(sb.home,ws).some(e=>e.jobId===r.jobId && e.t==='node.completed'));
  }
  const review = { ...req, role: 'reviewer', handoff: 'PRIVATE ROLE_TEST', requestId: randomUUID() };
  await call('quest_spawn', { ...review, sandbox: 'workspace-write', requestId: randomUUID() }, true);
  const report = await wait(await call('quest_spawn', review));
  assert.equal(report.status, 'completed');
  assert.equal(report.codexWorker.role, 'reviewer');
  // Only the test double accepts workspace-write. No real Codex process is started.
  const cfgPath = path.join(sb.home,'quest-config.json');
  const config = JSON.parse(fs.readFileSync(cfgPath,'utf8'));
  config.codexWorker.allowWrite = true;
  const root = fs.realpathSync.native(ws);
  const sub = path.join(root,'nested');
  fs.mkdirSync(sub);
  const link = path.join(root,'alias');
  fs.symlinkSync(sub,link,process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(permitReadOnlyNonGit(link,'read-only',[link]),false);
  assert.equal(permitReadOnlyNonGit(root,'read-only',undefined),false);
  assert.equal(permitReadOnlyNonGit(root,'read-only',['.']),false);
  assert.equal(permitReadOnlyNonGit(root,'read-only',[root]),true);
  assert.equal(permitReadOnlyNonGit(sub,'read-only',[root]),false);
  assert.equal(permitReadOnlyNonGit(root,'read-only',[sub]),false);
  assert.equal(permitReadOnlyNonGit(root,'workspace-write',[root]),false);
  config.codexWorker.readOnlyNonGitRoots = [root];
  fs.writeFileSync(cfgPath, JSON.stringify(config));
  assert.equal((await sb.api('POST','/api/config/reload',{})).json.ok,true);
  const allowed = await wait(await call('quest_spawn',{...review,ws:root,handoff:'PRIVATE ALLOW_ROOT',requestId:randomUUID()}));
  assert.equal(allowed.status,'completed');
  const policy = governance(sb.home);
  policy.owner(ws,'approve',policy.profile(ws,parent,'main').gateId);
  const write = { ...req, sandbox:'workspace-write', handoff:'PRIVATE WRITE_TEST', requestId:randomUUID() };
  await call('quest_spawn',{...write,role:'reviewer'},true);
  const job = await call('quest_spawn',{...write,role:'fixer'});
  assert.equal((await wait(job)).status,'completed');
  assert.equal(policy.owner(ws,'list').gates.length,0);
  assert.equal(policy.profile(ws,worker).role,null);
  const history = ledgerOf(sb.home, ws);
  assert.equal(history.filter(e => e.t === 'node.dispatched').length, 8 + Object.keys(cases).length);
  assert.doesNotMatch(JSON.stringify(history), /PRIVATE|spawn.created|notify.escalate/);
  console.log('PASS independent worker, parent routing, report, read-only, retry, error, cancellation');
} finally {
  await client.close();
  sb.stop();
}
