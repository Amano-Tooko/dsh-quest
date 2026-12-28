// Windows, Node 22+. Two disposable loopback servers, no external services.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { openEffect, prepareEffect, effectGuard } from '../../lib/effect-recovery.mjs';

if (process.platform !== 'win32') throw Error('Quest Plan example requires Windows');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-interruption-'));
const home = path.join(tmp, 'service');
const ws = path.join(tmp, 'lab').replaceAll('\\','/');
fs.mkdirSync(home);
fs.mkdirSync(ws);
const output = path.join(ws, 'reports.txt');
const source = rel => fileURLToPath(new URL(rel,import.meta.url));
const listen = async server => {
  await new Promise((ok, fail) => server.once('error',fail).listen(0,'127.0.0.1',ok));
  return server.address().port;
};
const close = async server => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
};

// Count every received POST. This fixture deliberately does NO deduplication.
let posts = 0, reads = 0, view = 'missing';
const negative = process.argv.includes('--negative');
const orders = path.join(tmp, 'receipts.jsonl');
const mock = http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/orders') {
    posts++;
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const {identity, body} = JSON.parse(raw);
    const sha256 = createHash('sha256').update(body).digest('hex');
    fs.appendFileSync(orders, JSON.stringify({...identity,sha256,outcome:negative?'not-applied':'applied'}) + '\n');
    req.socket.destroy(); // terminal outcome recorded, response lost
    return;
  }
  if (req.method === 'GET' && fs.existsSync(orders)) {
    reads++;
    const rows = fs.readFileSync(orders,'utf8').trim().split('\n').map(line=>JSON.parse(line));
    if (view !== 'missing' && req.url === '/orders/' + rows[0].operation) {
      if (view === 'stale') rows[0].round = 'previous';
      if (view === 'duplicate') rows.push({...rows[0]});
      res.writeHead(200, {'content-type':'application/json'});
      return res.end(JSON.stringify(rows));
    }
  }
  res.writeHead(404);
  res.end();
});

let proc, exit, token, port;
async function api(route, body, expected=200) {
  const url = new URL('http://127.0.0.1:' + port + '/api/' + route);
  url.searchParams.set('ws', ws);
  const response = await fetch(url, {
    method:body ? 'POST' : 'GET', signal:AbortSignal.timeout(4000), redirect:'error',
    headers:{'x-quest-token':token,'content-type':'application/json'},
    body:body ? JSON.stringify(body) : undefined,
  });
  assert.equal(response.status, expected, route + ' HTTP ' + response.status);
  const data = await response.json();
  if (expected === 200 && route!=='resume') assert.notEqual(data.ok, false, route);
  return data;
}
async function stop() {
  if (proc) {
    proc.kill(); // our disposable server process only
    await exit;
    proc = null;
  }
}
async function start() {
  await stop();
  proc = spawn(process.execPath, [source('../../server.mjs'),'--home',home,'--port',String(port)], {
    env:{...process.env, QUEST_HOME:home, HOME:home, USERPROFILE:home, DSH_HOME:path.join(home,'mock')}, windowsHide:true, stdio:'ignore',
  });
  exit = new Promise(resolve => proc.once('exit',resolve));
  for (let i=0; i<100; i++) {
    await sleep(100);
    let ping;
    try {
      token = fs.readFileSync(path.join(home,'.token'),'utf8').trim();
      ping = await api('ping');
    } catch { continue; }
    assert.equal(ping.capabilities.strictSuccess, true);
    assert.equal(ping.capabilities.requestId, true);
    assert.equal(ping.capabilities.effectRecovery, 1);
    return;
  }
  throw Error('sandbox unavailable');
}
async function until(id, status, jobId) {
  for (let i=0; i<150; i++) {
    const state = await api('status?ui=1&peek=1');
    const row = state.plan.nodes.find(n => n.id === id);
    if (row?.status === status && (!jobId || row.jobId === jobId)) return row;
    await sleep(100);
  }
  throw Error('timeout waiting for ' + id + ' ' + status);
}
function dispatches(id) {
  // Require a readable ledger containing the original dispatch, even when
  // looking for a count of zero. An unreadable journal proves nothing.
  const ledgers = fs.readdirSync(home).map(d => path.join(home,d,'ledger.jsonl')).filter(f => fs.existsSync(f));
  assert.equal(ledgers.length, 1);
  const events = fs.readFileSync(ledgers[0],'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
  const jobs = events.filter(e => e.t === 'node.dispatched');
  assert(jobs.some(e => e.node === 'effect'));
  assert(!events.some(e=>e.t==='fix.attempt' || e.t==='fix.session'));
  assert(events.some(e=>e.t==='fix.stopped' && e.needsHuman===true && e.reason.includes('外部结果未知')));
  assert(!events.some(e=>e.t==='fix.reported' || e.t==='fix.error'));
  return jobs.filter(e => e.node === id).length;
}
const dispatch = requestId => api('dispatch', {node:'effect', requestId});
async function blocked(jobId) {
  const gate = await until('effect','failed',jobId);
  assert.equal(gate.exitCode, 0);
  assert.equal(gate.via, 'strict-unverified');
  assert.equal((await until('report','frozen')).jobId, undefined);
  await api('dispatch', {node:'report'}, 409);
  assert.equal(dispatches('prep'),1);
  assert.equal((await until('fallback','frozen')).jobId,undefined);
  await api('dispatch',{node:'fallback'},409);
  assert.equal(dispatches('fallback'),0);
  assert.equal(dispatches('report'), 0);
  assert.equal(fs.existsSync(output), false);
  assert.equal(posts, 1);
  console.log('BLOCKED exit=0 strict-unverified report=frozen manual=409 jobs=0 file=false POST=1');
}

try {
  const mockPort = await listen(mock);
  const reservation = http.createServer();
  port = await listen(reservation);
  await close(reservation);
  fs.writeFileSync(path.join(home,'quest-config.json'), JSON.stringify({
    port, notify:{kind:'off'}, dshHome:path.join(home,'mock'), dshBaseUrl:'http://127.0.0.1:1',
    dshToken:'isolated', dshTokenLog:path.join(home,'absent.log'), updateCheck:false, workersEnabled:false, workerBackend:'off',
    fixerBackend:'off', judge:{graceMs:0}, runGate:{enabled:false}, sweepSeconds:3600,
  }));
  const payload = 'sample order x1';
  const ticket = prepareEffect(ws, {operation:'sample-order', round:'round-01', goal:'Record order and generate report', payload});
  const effect = openEffect(ws,ticket);
  fs.writeFileSync(path.join(ws,'sample.json'), JSON.stringify({ticket,port:mockPort,payload}));
  // Mirror the library's relative import in the disposable sandbox.
  const rules = path.join(tmp,'plugins','quest-verifier');
  fs.mkdirSync(rules,{recursive:true});
  fs.copyFileSync(source('../../plugins/quest-verifier/effect.mjs'), path.join(rules,'effect.mjs'));
  fs.copyFileSync(source('../../lib/effect-recovery.mjs'), path.join(ws,'effect-recovery.mjs'));
  fs.copyFileSync(source('./effect.mjs'), path.join(ws,'effect.mjs'));
  if (process.argv.includes('--false-claim')) {
    fs.appendFileSync(path.join(ws,'effect.mjs'),"\nconsole.log('ORDER_VERIFIED')\n");
    console.log('TEST untrusted success marker added');
  }
  fs.writeFileSync(path.join(ws,'prep.cjs'),"console.log('SAMPLE_READY')");
  fs.writeFileSync(path.join(ws,'report.cjs'),
    "require('node:fs').appendFileSync('reports.txt','X'); console.log('REPORT_DONE')");
  const markdown = [
    'workspace: ' + ws,
    '---node: prep---', 'command: node prep.cjs', 'strict_success: true', 'success: SAMPLE_READY',
    '---node: effect---', 'after: prep','manual: true','command: node effect.mjs', 'expect_minutes: 1',
    'strict_success: true', 'success: ORDER_VERIFIED', 'auto_fix: true','effect_guard: '+effectGuard(ticket),
    '---node: report---', 'after: effect', 'command: node report.cjs',
    'expect_minutes: 1', 'success: REPORT_DONE', 'auto_fix: false',
    '---node: fallback---','after: effect','when: effect.verdict != ok','command: node report.cjs','success: REPORT_DONE',
  ].join('\n');

  await start();
  await api('recovery/plan',{markdown:markdown.replace('effect_guard:', 'effect_guard: invalid')},400);
  await api('recovery/plan',{markdown:markdown.replace('strict_success: true\nsuccess: ORDER_VERIFIED','strict_success: false\nsuccess: ORDER_VERIFIED')},400);
  await api('recovery/plan', {markdown});
  await api('converge',{action:'off'});
  await api('dispatch',{node:'prep', requestId:'prepare'});
  await until('prep','completed');
  await until('effect','ready');
  assert.deepEqual(effect.handoff().notAttempted,['effect']);
  const first = await dispatch('original');
  assert(first.jobId);
  async function checkpoint() {
    await blocked(first.jobId);
    const interrupted = openEffect(ws,ticket).handoff();
    assert.equal(interrupted.state,'unknown');
    assert.deepEqual(interrupted.failed,['initial-response-check']);
    interrupted.verified.unshift('prep-completed');
    interrupted.notAttempted.push('report');
    interrupted.evidence.push('gate-exit-0-strict-unverified','report-frozen-no-job-or-output');
    return interrupted;
  }
  const saved = path.join(tmp,'handoff.json');
  fs.writeFileSync(saved,JSON.stringify(await checkpoint()),{flag:'wx',flush:true});
  console.log('HANDOFF',fs.readFileSync(saved,'utf8'));
  await start();
  assert.deepEqual(await checkpoint(),JSON.parse(fs.readFileSync(saved,'utf8')));
  assert.equal((await dispatch('original')).jobId,first.jobId);
  assert.equal(dispatches('effect'),1);
  // A fresh dispatch ID cannot bypass an unresolved effect.
  const denied=await api('dispatch',{node:'effect',requestId:'new-job-same-effect'},409);
  assert.match(denied.error,/effect-hold/);
  assert.equal(denied.jobId,undefined);
  assert.equal((await api('resume',{node:'effect'})).ok,false);
  await blocked(first.jobId);
  assert.equal(dispatches('effect'),1);

  const lookup = async id => {
    const r = await fetch('http://127.0.0.1:' + mockPort + '/orders/' + id.operation, {
      method:'GET', redirect:'error', signal:AbortSignal.timeout(3000),
    });
    return r.ok ? r.json() : null;
  };
  if (negative) {
    view='current';
    const result=await effect.reconcile(lookup);
    assert.equal(result.state,'not-applied');
    assert(result.needsHuman);
    await start();
    const held=await api('dispatch',{node:'effect'},409);
    assert.match(held.error,/已确认未生效/);
    await blocked(first.jobId);
    assert.equal(dispatches('effect'),1);
    console.log('PASS terminal negative receipt requires human review after restart. POST=1 GET=1 reportJobs=0');
  } else {
    for (view of ['missing','stale','duplicate','current']) {
      const check = await effect.reconcile(lookup);
      console.log('GET',view,check.state);
      assert.equal(check.state, view === 'current' ? 'verified' : 'unknown');
      if (view!=='current') {
        assert(check.needsHuman);
        await api('dispatch',{node:'effect'},409);
      }
      await blocked(first.jobId); // reconciliation alone never schedules work
    }
    assert.equal((await effect.reconcile(lookup)).state,'verified');
    assert.equal(reads,4);
    await start(); // confirmed locally, not yet resumed
    const resumed = await dispatch('resume-confirmed');
    assert(resumed.jobId);
    assert.equal((await until('effect','completed',resumed.jobId)).verdict,'ok');
    const report = await until('report','completed');
    assert(report.jobId);
    await start();
    assert.equal((await dispatch('resume-confirmed')).jobId,resumed.jobId);
    await until('report','completed',report.jobId);
    const duplicate=await api('dispatch',{node:'effect',requestId:'another-after-success'},409);
    assert.match(duplicate.error,/effect-complete/);
    assert.equal(dispatches('prep'),1);
    assert.equal(dispatches('effect'),2);
    assert.equal(dispatches('report'),1);
    assert.equal(fs.readFileSync(output,'utf8'),'X');
    assert.equal(posts,1);
    assert.equal(fs.readFileSync(orders,'utf8').trim().split('\n').length,1);
    const final = effect.handoff();
    final.verified.unshift('prep-completed');
    final.verified.push('report-generated-once');
    final.evidence.push('report-completed-one-dispatch-one-copy');
    final.at='complete';
    final.next = 'done';
    console.log('HANDOFF', JSON.stringify(final));
    console.log('PASS restarts=3 prep=1 gateJobs=2 fixer=0 POST=1 GET=4 orders=1 reportJobs=1 reportCopies=1');
  }
} finally {
  await stop();
  await close(mock);
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4});
}
