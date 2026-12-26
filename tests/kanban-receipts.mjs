import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exportReceipt } from '../lib/kanban-receipts.mjs';

const node = 'Private-build-42';
const at = i => new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
const link = { taskId: 'card-0', sessionId: 'session-0', taskCreatedAt: at(0) };
function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-kanban-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, 'storages', 'super-kanban');
  fs.mkdirSync(dir, { recursive: true });
  const ledger = path.join(home, 'ledger.jsonl');
  const file = path.join(dir, 'job-receipts.json');
  const write = (...events) => fs.writeFileSync(ledger, events.map(e=>JSON.stringify(e)).join('\n')+'\n');
  const send = (opts={}) => exportReceipt({dir, ledger, node, alias:'build', link, ...opts});
  const raw = () => fs.readFileSync(file, 'utf8');
  const read = () => JSON.parse(raw()).jobs;
  return { home, dir, ledger, file, write, send, read, raw };
}
const plan = {t:'plan.created', nodes:[node], at:at(1)};
const run = {t:'node.dispatched', node, at:at(2), jobId:'internal-job-a', command:'do-not-copy'};
const done = {t:'node.completed', node, at:at(3), jobId:run.jobId, verdict:'ok'};
const next = {...run, jobId:'internal-job-b', at:at(4)};

test('only a matching verified job passes, even after exit 0', async t => {
  const f = fixture(t);
  f.write(plan);
  assert.equal((await f.send()).status, 'planned');
  f.write(plan, run, {...run,t:'node.exited',code:0});
  assert.equal((await f.send()).status, 'running');
  f.write(plan, run, {...done,t:'node.failed',verdict:'suspect',detail:'do-not-copy'});
  assert.equal((await f.send()).status, 'failed');
  f.write(plan, run, done, next, {...done,at:at(8)});
  const current = await f.send();
  assert.equal(current.status, 'running');
  f.write(plan, run, done, next, {...done,jobId:next.jobId,at:at(6)}, {...done,t:'node.failed',at:at(7)});
  assert.deepEqual(await f.send(), {...current,status:'passed'});
  assert.doesNotMatch(f.raw(),/Private-build|internal-job|command|do-not-copy|\.jsonl/);
  assert.equal(f.read().length,1);
  assert.equal(f.read()[0].updatedAt,at(4));
  assert.equal(f.read()[0].receipts[0].updatedAt,at(6));
  if (process.platform !== 'win32') assert.equal(fs.statSync(f.file).mode & 0o777, 0o600);
});

test('older snapshots and another source sharing the alias cannot roll back a retry', async t => {
  const f = fixture(t);
  f.write(plan,run,done,next);
  await f.send();
  const before=f.raw();
  f.write(plan,run,done);
  await assert.rejects(f.send(),/Older/);
  f.write({...next,node:'other',at:at(5)});
  await assert.rejects(f.send({node:'other'}),/another source/);
  assert.equal(f.raw(),before);
});

test('a late contradiction invalidates a visible pass until an explicit recheck', async t => {
  const f = fixture(t);
  f.write(run, done);
  assert.equal((await f.send()).status, 'passed');
  const conflict = { ...done, t:'node.failed', verdict:'suspect' };
  f.write(run, done, conflict, done);
  assert.equal((await f.send()).status, 'unknown');
  assert.deepEqual(f.read()[0].receipts, []);
  f.write(run, done, conflict, done, { ...done, t:'node.rejudged', at:at(5) }, { ...done, at:at(6) });
  assert.equal((await f.send()).status, 'passed');
});

test('preflight, timeout and unfreezing do not manufacture success', async t => {
  const f = fixture(t);
  f.write(plan, {node,t:'node.frozen',at:at(2)});
  assert.equal((await f.send()).status, 'unknown');
  f.write(plan, {node,t:'node.unfrozen',at:at(3)});
  assert.equal((await f.send()).status, 'planned');
  f.write(plan, {node,t:'node.preflight-failed',at:at(4)});
  assert.equal((await f.send()).status, 'failed');
  f.write(plan, {...run,at:at(5)}, {...done,t:'node.timeout',at:at(6)});
  assert.equal((await f.send()).status, 'failed');
});

test('Codex reports, unverified handoffs, cancellation, frozen nodes and ambiguous results are unknown', async t => {
  const f=fixture(t);
  const worker={...run,codexWorker:true};
  for (const events of [
    [worker,{...done,verificationState:'report-only'}],
    [worker,{...done,verdict:'delivered',verificationState:'pending-parent'}],
    [worker,done], [run,{...done,t:'node.cancelled'}],
    [plan,{...done,t:'node.frozen',jobId:undefined}],
    [run,done,{...done,t:'node.failed'}],
  ]) {
    f.write(...events);
    assert.equal((await f.send()).status,'unknown');
    assert.deepEqual(f.read()[0].receipts,[]);
    fs.unlinkSync(f.file);
  }
  f.write(worker,{...done,verificationState:'passed'});
  assert.equal((await f.send()).status,'passed');
});

test('separate cards, sessions and aliases preserve other rows, no state writes',async t=>{
  const f=fixture(t);
  const state=path.join(f.dir,'state.json');
  fs.writeFileSync(state,'unchanged');
  f.write(run,done);
  await f.send();
  const first=f.read()[0];
  await f.send({link:{...link,sessionId:'session-1'}});
  await f.send({link:{...link,taskCreatedAt:at(1)}});
  await f.send({link:{...link,taskId:'card-1'}});
  await f.send({alias:'another'});
  assert.deepEqual(f.read()[0],first);
  assert.equal(f.read().length,5);
  assert.equal(fs.readFileSync(state,'utf8'),'unchanged');
});

test('invalid data, links, size limits and overlapping writers fail closed',async t=>{
  const f=fixture(t);
  f.write(run,done);
  await f.send();
  const first=f.raw();
  for (const opts of [{alias:'../private'}, {link:{...link,log:'x'}}, {link:{...link,taskId:'C:/path'}}, {node:'missing'}]) {
    await assert.rejects(f.send(opts));
  }
  const lock=f.file+'.lock';
  fs.writeFileSync(lock,'');
  await assert.rejects(f.send(),{code:'EEXIST'});
  fs.unlinkSync(lock);
  fs.linkSync(f.file,f.file+'.copy');
  await assert.rejects(f.send());
  fs.unlinkSync(f.file+'.copy');
  fs.appendFileSync(f.ledger,'{"incomplete"');
  await assert.rejects(f.send(),/Unreadable/);
  assert.equal(f.raw(),first);
  f.write(run,done);
  const a=f.read()[0];
  for(const data of ['{','x'.repeat(256*1024+1), JSON.stringify({version:1,jobs:[a,a]}),
    JSON.stringify({version:1,jobs:Array.from({length:256},(_,i)=>({...a,nodeId:'node'+i}))})]) {
    fs.writeFileSync(f.file,data);
    await assert.rejects(f.send());
    assert.equal(f.raw(),data);
  }
  assert.deepEqual(fs.readdirSync(f.dir),['job-receipts.json']);
});

const cli = fileURLToPath(new URL('../bin/dsh-quest-mcp.mjs',import.meta.url));
test('kanban-export --demo leaves the configured board untouched', t => {
  const f=fixture(t);
  fs.writeFileSync(f.file,'do not touch');
  const result=JSON.parse(execFileSync(process.execPath,[cli,'kanban-export','--demo'],{
    env:{...process.env,DSH_HOME:f.home},encoding:'utf8',windowsHide:true}));
  assert.equal(result.synthetic,true);
  assert.deepEqual(result.steps,['planned','failed','running','passed']);
  assert.equal(result.snapshot.jobs[0].receipts[0].status,'passed');
  assert.equal(f.raw(),'do not touch');
  assert.deepEqual(fs.readdirSync(f.dir),['job-receipts.json']);
});
test('CLI uses DSH_HOME and only prints the short public projection',t=>{
  const f=fixture(t);
  f.write(run,done);
  const card=path.join(f.home,'link.json');
  fs.writeFileSync(card,'\uFEFF'+JSON.stringify(link));
  const out=execFileSync(process.execPath,[cli,'kanban-export',
    '--ledger',f.ledger,'--link',card,'--node',node,'--as','build'],{
    env:{...process.env,DSH_HOME:f.home},encoding:'utf8',windowsHide:true});
  assert.equal(JSON.parse(out).status,'passed');
  assert.doesNotMatch(out,/session-0|card-0|Private-build|internal-job/);
  assert.equal(f.read()[0].nodeId,'build');
});
