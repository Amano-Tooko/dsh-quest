import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { startSandbox, ROOT } from './lib.mjs';
import { governance } from '../lib/codex-governance.mjs';

const port = 3195, origin = 'http://127.0.0.1:' + port;
const sb = await startSandbox({ name: 'dashboard-' + randomUUID(), port, wsDirs: ['alpha', 'beta'] });
const { alpha, beta } = sb.ws;
const policy = governance(sb.home);
const main = randomUUID(), reviewer = randomUUID();
const cli = action => JSON.parse(execFileSync(process.execPath, [path.join(ROOT,'bin/dsh-quest-mcp.mjs'),
  'codex-owner', action, alpha], { env: { ...process.env, QUEST_HOME: sb.home }, encoding:'utf8' }));
async function request(body = {}, key, headers = {}, ws = alpha) {
  const r = await fetch(origin + '/api/dashboard/codex?ws=' + encodeURIComponent(ws), {
    method:'POST', headers: { origin, 'content-type':'application/json', 'x-quest-token':sb.token,
      ...(key ? {'x-quest-dashboard-key':key} : {}), ...headers }, body:JSON.stringify(body) });
  return { code:r.status, data:await r.json() };
}
try {
  const gate = policy.profile(alpha,main,'main').gateId;
  const list = (await sb.api('GET','/api/workspaces?codex=1')).json.workspaces;
  assert.ok(list.some(w=>w.workspace===alpha && w.registrationOnly));
  const conv = '/api/converge?ws='+encodeURIComponent(alpha);
  await sb.api('POST',conv,{ action:'role',role:'reviewer',sessionId:'session-test' });
  const { data:view } = await request();
  assert.equal(view.dsh.roles.reviewer.holder,'session-test');
  assert.equal(view.gates[0].body,undefined);
  assert.equal(view.unlocked,false);
  const approval = { action:'approve', id:gate, revision:view.revision };
  const {key} = cli('dashboard-key');
  assert.equal((await request(approval)).code,403);
  assert.equal((await request(approval,sb.token)).code,403);
  assert.equal((await request(approval,key,{origin:'https://example.org'})).code,403);
  assert.equal((await request(approval,key,{'x-quest-codex-thread':main})).code,403);
  assert.equal((await request({},key,{},beta)).code,403);
  assert.equal((await request({ action:'dashboard-key',revision:view.revision },key)).code,403);
  assert.equal(policy.profile(alpha,main).enabled,false);
  const {data:active} = await request(approval,key);
  assert.equal(active.main,main);
  assert.equal(active.enabled,true);
  assert.equal((await request(approval,key)).code,409);
  const rg = policy.profile(alpha,reviewer,'reviewer');
  assert.equal((await request({},key)).data.gates.length,0);
  assert.equal((await request({ ...approval,id:rg.gateId,revision:active.revision },key)).code,403);
  policy.profile(alpha,main,undefined,{decision:'approve',gateId:rg.gateId});
  const {data:registered} = await request({},key);
  assert.equal(registered.roles[reviewer],'reviewer');
  assert.equal((await request({ action:'disable',revision:active.revision },key)).code,409);
  const cmd = { dispatchedBy:'codex:'+main, requestId:randomUUID(), command:'echo PRIVATE', cwd:alpha };
  assert.throws(()=>policy.check({ ws:alpha, actor:main, op:'run',body:cmd }).consume(),/pending/);
  assert.ok(!JSON.stringify((await request()).data).includes('PRIVATE'));
  const pending = (await request({},key)).data.gates[0];
  assert.equal(pending.body.command,cmd.command);
  await request({ action:'reject',id:pending.id,revision:registered.revision },key);
  assert.throws(()=>policy.check({ws:alpha, actor:main,op:'run',body:cmd}).consume(),/rejected/);
  const revoked = await request({action:'revoke',id:reviewer,revision:registered.revision},key);
  assert.equal(revoked.data.roles[reviewer],undefined);
  const off = await request({action:'disable',revision:revoked.data.revision},key);
  assert.equal(off.data.enabled,false);
  assert.deepEqual(off.data.dsh,view.dsh);
  const next = cli('dashboard-key').key;
  assert.equal((await request({},key)).code,403);
  assert.equal((await request({},next)).data.unlocked,true);
  cli('lock-dashboard');
  assert.equal((await request({},next)).code,403);
  console.log('PASS dashboard, first registration, separate keys, origin, redaction, stale actions, approvals and rollback');
} finally { sb.stop(); }
