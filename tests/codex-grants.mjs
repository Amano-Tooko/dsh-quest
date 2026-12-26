import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { governance } from '../lib/codex-governance.mjs';
import { prepareGrant } from '../lib/codex-grant.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, startSandbox, ledgerOf, waitFor } from './lib.mjs';

// Use a real service and MCP transport. Substitute only the CLI model turn.
// The fixture actually edits the disposable tree and runs its new program.
const fixture = `
  const fs = require('node:fs'), path = require('node:path');
  const assert = require('node:assert/strict');
  const args = process.argv.slice(1);
  const input = fs.readFileSync(0,'utf8');
  const mode = input.match(/TEST_([A-Z]+)/)[1];
  assert.equal(process.env.QUEST_TOKEN, undefined);
  assert.equal(process.env.CODEX_THREAD_ID, undefined);
  const emit = o => console.log(JSON.stringify(o));
  const cwd = args[args.indexOf('-C')+1];
  process.chdir(cwd);
  const readonly = mode === 'REVIEW';
  assert.equal(args[args.indexOf('--sandbox')+1],readonly?'read-only':'workspace-write');
  if (!readonly) {
    assert.ok(args.includes('--skip-git-repo-check') && args.includes('--ephemeral'));
    assert.ok(!fs.existsSync('private.txt'));
    assert.equal(path.dirname(process.env.TMP),path.dirname(cwd));
    if (mode === 'SECOND') fs.writeFileSync('b.txt','parallel');
    else if (mode !== 'SAME' && !mode.startsWith('PATCH')) {
      fs.writeFileSync('源码 集/a.js','console.log(42)');
      assert.equal(require('node:child_process').execFileSync(process.execPath,['源码 集/a.js'],{encoding:'utf8'}).trim(),'42');
    }
    if (mode === 'OUT') fs.writeFileSync('private.txt','forbidden');
    if (mode === 'SIBLING') fs.writeFileSync('源码 集/not-allowed.txt','no');
    if (mode === 'DELETE') fs.unlinkSync('源码 集/a.js');
    if (mode === 'TRUNCATE') fs.writeFileSync('源码 集/a.js','');
    if (mode === 'DENIED') console.error('client approval request failed');
    if (mode === 'SECRET') fs.writeFileSync('源码 集/.env','forbidden');
    if (mode === 'DIR') {
      fs.mkdirSync('源码 集/child');
      fs.writeFileSync('源码 集/child/result.txt','42');
    }
  }
  emit({type:'thread.started',thread_id:require('node:crypto').randomUUID()});
  if (mode === 'CHECKFAIL' || mode === 'CHECKPASS') {
    fs.writeFileSync('源码 集/a.js','require("node:assert/strict").equal(21*2,'+(mode === 'CHECKFAIL'?43:42)+')');
    const {status}=require('node:child_process').spawnSync(process.execPath,['源码 集/a.js']);
    emit({type:'item.completed',item:{type:'command_execution',command:'node "源码 集/a.js"',status:status===0?'completed':'failed',exit_code:status}});
  }
  if (mode.startsWith('GATE')) {
    if (mode!=='GATEMISSING') emit({type:'item.completed',item:{type:'command_execution',command:'node sample.cjs',status:'failed',exit_code:1}});
    if (mode==='GATERETRY') emit({type:'item.completed',item:{type:'command_execution',command:'node sample.cjs',status:'completed',exit_code:0}});
  }
  const result = {outcome:mode==='PARTIAL'?'partial':'completed', summary:'fixture', evidence:mode==='EMPTY'?[]:['observed'],remaining:[]};
  if (!readonly) {
    result.edits = [];
    const schema = JSON.parse(fs.readFileSync(args[args.indexOf('--output-schema')+1],'utf8'));
    assert.ok(schema.required.includes('edits'));
    if (mode.startsWith('PATCH') || mode === 'MIXED') {
      result.edits = [{path:'源码 集/a.js',before:mode==='PATCHBAD'?'absent':'original',after:'updated'}];
      if (mode === 'PATCHOUT') result.edits.push({path:'private.txt',before:'',after:'forbidden'});
      if (mode === 'PATCHNEW') result.edits = [{path:'new.txt',before:'',after:'new text'}];
      if (mode === 'PATCHMULTI') result.edits = [{path:'源码 集/a.js',before:'i',after:'X'}];
      if (mode === 'PATCHEMPTY') result.edits[0].after='';
    }
  }
  const done = () => {
    emit({type:'item.completed',item:{type:'agent_message',text:JSON.stringify(result)}});
    emit({type:'turn.completed'});
    if (mode==='EXIT') process.exitCode=1;
  };
  setTimeout(done,mode==='WAIT'?1400:mode==='HANG'?30000:mode==='TIMEOUT'?80000:0);
`;
const parent = randomUUID(), other = randomUUID();
const port = 32281;
const ws = fs.mkdtempSync(path.join(os.tmpdir(),'quest-grant 空间-'));
const sb = await startSandbox({name:'grants-'+randomUUID(),port,extraConfig:{
  workersEnabled:true,codexWorker:{command:[process.execPath,'-e',fixture,'--']},
  updateCheck:false,codexReceipts:{executable:'missing-'+randomUUID()},
}});
const configFile = path.join(sb.home,'quest-config.json');
const config = JSON.parse(fs.readFileSync(configFile,'utf8'));
const client = new Client({name:'codex',version:'1'});
const policy = governance(sb.home);
const sub = path.join(ws,'源码 集'), file = path.join(sub,'a.js');
const privateFile = path.join(ws,'private.txt');
const read = () => fs.readFileSync(file,'utf8');
const reset = () => fs.writeFileSync(file,'original');
const request = (mode,opts={}) => ({target:'codex',ws,title:'Scoped',handoff:'TEST_'+mode,
  sandbox:'scoped-write',role:'worker',verification:'parent',writePaths:['源码 集/a.js'],requestId:randomUUID(),receipt:'queue',...opts});
async function call(name,args,error=false,threadId=parent) {
  const r = await client.callTool({name,arguments:args,_meta:{threadId}});
  assert.equal(!!r.isError,error,r.content[0].text);
  return JSON.parse(r.content[0].text);
}
const spawn = (...a) => call('quest_spawn',...a);
const wait = r => call('quest_wait',{ws,node:r.nodeId,jobId:r.jobId,seconds:10});
const started = async r => assert.ok(await waitFor(()=>ledgerOf(sb.home,ws).some(e=>e.t==='codex.started'&&e.jobId===r.jobId),5000,30));
async function enable(value) {
  Object.assign(config.codexWorker,{allowScopedWrite:value,allowWrite:value});
  fs.writeFileSync(configFile,JSON.stringify(config));
  assert.equal((await sb.api('POST','/api/config/reload',{})).json.ok,true);
}
try {
  fs.mkdirSync(sub);
  reset();
  fs.writeFileSync(privateFile,'untouched');
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(ROOT,'mcp-server.mjs')],
    env:{QUEST_HOME:sb.home,QUEST_TOKEN:sb.token,QUEST_URL:'http://127.0.0.1:'+port}}));
  await spawn(request('OK'),true);
  await enable(true);
  const caps = (await call('quest_capabilities',{})).capabilities;
  assert.equal(caps.codexScopedWrite,true);
  assert.equal(caps.codexWorkerVerification,true);
  assert.equal(caps.codexWorkerWrite,false);
  await spawn(request('OK'),true); // no main
  policy.owner(ws,'approve',policy.profile(ws,parent,'main').gateId);
  await spawn(request('OK'),true,other);
  await spawn(request('OK',{sandbox:'workspace-write',writePaths:undefined}),true);
  await spawn(request('OK',{sandbox:'read-only'}),true);
  await spawn(request('OK',{writePaths:undefined}),true);
  assert.equal((await spawn(request('OK',{verification:undefined}),true)).error,'grant-verification-required');
  for (const role of ['reviewer','researcher','main-assistant']) await spawn(request('OK',{role}),true);
  const raw = {...request('OK'),dispatchedBy:'codex:'+parent};
  const endpoint = '/api/spawn/codex?ws='+encodeURIComponent(ws);
  assert.equal((await sb.api('POST',endpoint,raw)).status,403);
  const noScope = await fetch('http://127.0.0.1:'+port+endpoint,{method:'POST',
    headers:{'x-quest-token':sb.token,'x-quest-codex-thread':parent,'content-type':'application/json'},
    body:JSON.stringify({...raw,writePaths:[]})});
  assert.equal((await noScope.json()).error,'grant-paths-required');
  fs.symlinkSync(sub,path.join(ws,'alias'),process.platform==='win32'?'junction':'dir');
  fs.linkSync(privateFile,path.join(ws,'alias-file'));
  for (const name of ['../b','..\\b','/','./','C:/b','file:stream','sub//b','.git/config','.env','CON.txt',
    'test.','test ','a*','alias/a.js','alias-file','源码 集','源码 集/a.js/','a/.codex/config.toml'])
    await spawn(request('OK',{writePaths:[name]}),true);
  await spawn(request('OK',{writePaths:['源码 集/','源码 集/a.js']}),true);
  const nested = path.join(ws,'separate','workspace');
  fs.mkdirSync(nested,{recursive:true});
  policy.owner(nested,'approve',policy.profile(nested,other,'main').gateId);
  for (const name of ['separate/','separate/workspace/task.js'])
    assert.equal((await spawn(request('OK',{writePaths:[name]}),true)).error,'grant-revoked');
  assert.equal(ledgerOf(sb.home,ws).filter(e=>e.t==='node.dispatched').length,0);
  console.log('PASS opt-in, main, actor, read-only roles, no broad fallback, unsafe paths and links');
  // Start with exactly one patch and one unverified review in an empty workspace.
  const buckets = async () => (await call('quest_status',{ws,verbose:true})).line.verdictBuckets;
  const empty = await buckets();
  const patched = await wait(await spawn(request('PATCH')));
  assert.equal(patched.codexWorker.method,'patch',JSON.stringify(patched));
  assert.equal(patched.verdict,'delivered');
  assert.equal(patched.codexWorker.verification.state,'pending-parent');
  const delivered=(await call('quest_receipts',{ws})).items.find(e=>e.jobId===patched.jobId);
  assert.equal(delivered.verdict,'delivered');
  assert.equal(delivered.verificationState,'pending-parent');
  assert.equal(read(),'updated');
  const afterPatch = await buckets();
  const review = await wait(await spawn(request('REVIEW',{role:'reviewer',sandbox:undefined,writePaths:undefined,verification:undefined})));
  assert.equal(review.status,'completed',JSON.stringify(review));
  assert.equal(review.codexWorker.sandbox,'read-only');
  assert.equal(review.codexWorker.verification.state,'report-only');
  const afterReview = await buckets();
  const check = {verification:{checks:[{command:'node "源码 集/a.js"'}]}};
  const failed = await wait(await spawn(request('CHECKFAIL',check)));
  assert.equal(failed.codexWorker.verification.state,'failed');
  assert.equal(failed.codexWorker.verification.checks[0].actualExit,1);
  assert.equal(read(),'updated');
  const afterFail = await buckets();
  const passed = await wait(await spawn(request('CHECKPASS',check)));
  assert.equal(passed.codexWorker.verification.state,'passed');
  assert.equal(passed.codexWorker.verification.checks[0].actualExit,0);
  const afterPass = await buckets();
  const snapshots = [empty,afterPatch,afterReview,afterFail,afterPass];
  console.log('Q2 empty / patch / review / failed check / passed check', JSON.stringify(snapshots));
  assert.deepEqual(snapshots.map(b=>b.ok),[0,0,0,0,1]);
  assert.deepEqual(snapshots.map(b=>b.delivered),[0,1,1,1,1]);
  assert.deepEqual(snapshots.map(b=>b.reportOnly),[0,0,1,1,1]);
  assert.deepEqual(snapshots.map(b=>b.infra),[0,0,0,1,1]);
  const brief = await call('quest_status',{ws});
  assert.deepEqual(brief.line.verdictBuckets,afterPass);
  assert.equal(brief.totals.completed,3);
  assert.equal(brief.recent.find(n=>n.id===review.id).verificationState,'report-only');
  assert.equal(brief.recent.find(n=>n.id===patched.id).verificationState,'pending-parent');
  assert.equal(brief.recent.find(n=>n.id===passed.id).verificationState,'passed');
  const panel = '/api/workbench?ws='+encodeURIComponent(ws);
  const rows = (await sb.api('GET',panel)).json.nodes;
  assert.deepEqual(rows.filter(n=>n.first).map(n=>n.first).sort(),['failed','ok']);
  assert.deepEqual(rows.filter(n=>n.final).map(n=>n.final).sort(),['failed','ok']);
  const tray = (await sb.api('GET',panel+'&tray=1')).json;
  assert.equal(tray.completed,3);
  assert.equal(tray.successes,1);
  assert.equal(tray.failures,1);
  assert.equal(tray.recent.find(n=>n.id===review.id && !n.receipt).reason,'仅交回报告');
  const radar = (await sb.api('GET','/api/tech-radar?refresh=1')).json;
  assert.equal(radar.meta.totalNodes,4);
  assert.equal(radar.meta.okRate,50);
  assert.equal(radar.domains[0].okRate,0.5);
  console.log('PASS delivery, report and checked outcomes stay distinct in MCP, workbench, tray and radar');
  // A second, isolated legacy ledger, including a pre-verification Codex worker
  // and a completion without a judgment. Never infer verification from role.
  const legacy = [
    {t:'node.dispatched',node:'quick-old'},
    {t:'node.completed',node:'quick-old'},
    {t:'node.dispatched',node:'codex-old',codexWorker:true,role:'reviewer',jobId:'old'},
    {t:'node.judged',node:'codex-old',via:'codex-turn',verdict:'ok'},
    {t:'node.completed',node:'codex-old'},
    {t:'node.dispatched',node:'quick-suspect'},
    {t:'node.judged',node:'quick-suspect',verdict:'suspect'},
    {t:'node.failed',node:'quick-suspect'},
    {t:'node.dispatched',node:'quick-crash'},
    {t:'node.judged',node:'quick-crash',verdict:'crashed'},
    {t:'node.failed',node:'quick-crash'},
    {t:'node.dispatched',node:'quick-timeout'},
    {t:'node.timeout',node:'quick-timeout'},
  ];
  fs.writeFileSync(path.join(sb.home,'ws','plan.md'),'workspace: ws\n');
  fs.writeFileSync(path.join(sb.home,'ws','ledger.jsonl'),legacy.map(e=>JSON.stringify({...e,at:new Date().toISOString()})).join('\n')+'\n');
  const old = (await sb.api('GET','/api/status?ws=ws&peek=1&ui=1')).json;
  assert.deepEqual(old.line.verdictBuckets,{ok:2,suspect:1,crash:1,infra:1,delivered:0,reportOnly:0});
  assert.deepEqual(await buckets(),afterPass);
  console.log('PASS legacy ledger and workspace isolation',JSON.stringify(old.line.verdictBuckets));
  reset();
  const first = request('OK');
  const [one,two] = await Promise.all([spawn(first),spawn(request('SECOND',{role:'fixer',writePaths:['b.txt']}))]);
  const [a,b] = await Promise.all([wait(one),wait(two)]);
  assert.equal(a.status,'completed',JSON.stringify(a));
  assert.equal(b.status,'completed',JSON.stringify(b));
  assert.deepEqual(a.codexWorker.filesChanged,first.writePaths);
  assert.deepEqual(a.codexWorker.writePaths,first.writePaths);
  assert.equal(read(),'console.log(42)');
  assert.equal(fs.readFileSync(path.join(ws,'b.txt'),'utf8'),'parallel');
  assert.equal(policy.profile(ws,a.codexWorker.threadId).role,null);
  assert.deepEqual(await spawn(first),one);
  await spawn({...first,writePaths:['b.txt']},true);
  assert.equal(ledgerOf(sb.home,ws).filter(e=>e.jobId===one.jobId&&e.t==='codex.applied').length,1);
  const dir = await wait(await spawn(request('DIR',{writePaths:['源码 集/']})));
  assert.equal(dir.status,'completed',JSON.stringify(dir));
  assert.equal(fs.readFileSync(path.join(sub,'child','result.txt'),'utf8'),'42');
  console.log('PASS real edit and verification in disposable copy, disjoint grants, new files, nested directory, idempotency');
  reset();
  const created = await wait(await spawn(request('PATCHNEW',{writePaths:['new.txt']})));
  assert.equal(created.status,'completed');
  assert.equal(fs.readFileSync(path.join(ws,'new.txt'),'utf8'),'new text');
  reset();
  for (const [mode,detail] of Object.entries({PATCHBAD:'grant-anchor-mismatch',PATCHOUT:'grant-out-of-scope',
    MIXED:'grant-mixed-edits',PATCHMULTI:'grant-anchor-mismatch',PATCHEMPTY:'grant-invalid-edit',OUT:'grant-out-of-scope',SIBLING:'grant-out-of-scope',DELETE:'grant-deletion',
    TRUNCATE:'grant-truncation',DENIED:'cli-approval-failed',SECRET:'grant-invalid-path',PARTIAL:'worker-partial',EMPTY:'worker-no-evidence',SAME:'grant-no-changes',EXIT:'cli-exit'})) {
    const result = await wait(await spawn(request(mode)));
    assert.equal(result.status,'failed',JSON.stringify(result));
    assert.equal(result.detail,detail,JSON.stringify(result));
    assert.equal(result.codexWorker.filesChanged,undefined);
    assert.equal(read(),'original');
    assert.equal(fs.readFileSync(privateFile,'utf8'),'untouched');
  }
  const hang = await spawn(request('HANG'));
  await started(hang);
  await call('quest_cancel',{ws,node:hang.nodeId,jobId:randomUUID(),reason:'withdraw'},true);
  await call('quest_cancel',{ws,node:hang.nodeId,jobId:hang.jobId,reason:'withdraw'});
  assert.equal((await wait(hang)).status,'cancelled');
  assert.equal(read(),'original');
  console.log('PASS rejected out-of-scope, deletion, failed/partial/unverified/no-change reports, exact cancellation');
  if (process.env.QUEST_TEST_GRANT_DEADLINE === '1') {
    const overdue = await spawn(request('TIMEOUT',{deadline_minutes:1}));
    await started(overdue);
    assert.ok(await waitFor(()=>ledgerOf(sb.home,ws).some(e=>e.t==='node.timeout' && e.jobId===overdue.jobId),71000,500));
    assert.equal((await wait(overdue)).status,'timeout');
    assert.equal(read(),'original');
    console.log('PASS actual one-minute expiry and termination');
  }
  const conflict = await spawn(request('WAIT'));
  await started(conflict);
  fs.writeFileSync(file,'preserve local edit');
  assert.equal((await wait(conflict)).detail,'grant-conflict');
  assert.equal(read(),'preserve local edit');
  const stale = await spawn(request('WAIT'));
  await started(stale);
  await enable(false);
  await enable(true);
  assert.equal((await wait(stale)).detail,'grant-revoked');
  const revoked = await spawn(request('WAIT'));
  await started(revoked);
  policy.owner(ws,'revoke',parent);
  policy.owner(ws,'approve',policy.profile(ws,parent,'main').gateId);
  assert.equal((await wait(revoked)).detail,'grant-revoked');
  assert.equal(read(),'preserve local edit');
  assert.equal(policy.owner(ws,'list').gates.length,0);
  const events = ledgerOf(sb.home,ws);
  assert.equal(events.filter(e=>e.t==='codex.applied').length,6);
  assert.ok(!JSON.stringify(events).includes('preserve local edit'));
  console.log('PASS original edit conflict, service opt-out, revoke and reappoint, no permanent rights');
  const checked={verification:{checks:[{command:'node sample.cjs'}]}};
  for (const mode of ['GATEFAIL','GATEMISSING','GATERETRY']) {
    const req=request(mode,checked);
    const record=await spawn(req);
    await spawn({...req,verification:'parent'},true);
    const outcome=await wait(record);
    const receipt=(await call('quest_receipts',{ws})).items.find(e=>e.jobId===record.jobId);
    const passed=mode==='GATERETRY';
    assert.equal(outcome.verdict,passed?'ok':'failed',JSON.stringify(outcome));
    assert.equal(outcome.codexWorker.verification.checks[0].actualExit,passed?0:mode==='GATEFAIL'?1:null);
    assert.equal(receipt.verificationState,passed?'passed':'failed');
    assert.equal(receipt.event,passed?'node.completed':'node.failed');
    assert.equal(read(),passed?'console.log(42)':'preserve local edit');
  }
  const view=(await sb.api('GET','/api/workbench?ws='+encodeURIComponent(ws))).json;
  const pending=view.nodes.find(n=>n.job===patched.jobId);
  assert.equal(pending.verdict,'delivered');
  assert.equal(pending.final,undefined);
  assert.equal(pending.first,undefined);
  fs.writeFileSync(file,'preserve local edit');
  console.log('PASS mandatory checks and delivery-only states via MCP, receipts and workbench');
  // Also exercise fail-closed staging independently from service roles.
  const grant = prepareGrant(ws,['源码 集/a.js'],()=>{});
  try {
    fs.writeFileSync(path.join(grant.cwd,'源码 集/a.js'),'overwrite');
    const saved = path.join(ws,'moved');
    fs.renameSync(sub,saved);
    fs.symlinkSync(saved,sub,process.platform==='win32'?'junction':'dir');
    assert.throws(()=>grant.commit(),/grant-unsafe-path/);
    assert.equal(read(),'preserve local edit');
    assert.throws(()=>grant.commit(),/grant-expired/);
    fs.unlinkSync(sub);
    fs.renameSync(saved,sub);
  } finally { grant.dispose(); }
  assert.ok(await waitFor(()=>!fs.existsSync(grant.cwd),3000,30));
  console.log('PASS swapped parent directory, single-use grant, disposable copy removed');

  // Fail the final exclusive creation after two replacements and one creation.
  const rollback = prepareGrant(ws,['源码 集/a.js','b.txt','added.txt','busy.txt'],()=>{});
  const link = fs.linkSync;
  let observedPartialWrite = false;
  try {
    fs.linkSync = (from,to) => {
      if (to === path.join(ws,'busy.txt')) {
        observedPartialWrite = read()==='changed' && fs.existsSync(path.join(ws,'added.txt')) &&
          fs.readFileSync(path.join(ws,'b.txt'),'utf8')==='changed';
        throw new Error('busy-target');
      }
      return link(from,to);
    };
    assert.throws(()=>rollback.commit([
      {path:'added.txt',before:'',after:'new'},
      {path:'源码 集/a.js',before:'preserve local edit',after:'changed'},
      {path:'b.txt',before:'parallel',after:'changed'},
      {path:'busy.txt',before:'',after:'busy'},
    ]),/busy-target/);
    assert.ok(observedPartialWrite);
    assert.equal(read(),'preserve local edit');
    assert.equal(fs.readFileSync(path.join(ws,'b.txt'),'utf8'),'parallel');
    assert.equal(fs.existsSync(path.join(ws,'added.txt')),false);
  } finally { fs.linkSync = link; rollback.dispose(); }
  fs.writeFileSync(path.join(ws,'large'),Buffer.alloc(1048577,65));
  fs.writeFileSync(path.join(ws,'binary'),Buffer.from([0xff,0xfe]));
  assert.throws(()=>prepareGrant(ws,['large'],()=>{}),/grant-too-large/);
  assert.throws(()=>prepareGrant(ws,['binary'],()=>{}),/grant-text-only/);
  console.log('PASS multi-file rollback, binary and size limits');
  const store = path.join(sb.home,'codex-governance.json'), rename = fs.renameSync;
  let attempts = 0;
  try {
    fs.renameSync = (from,to) => {
      if (to===store && ++attempts <= 2) throw Object.assign(new Error('transient'),{code:'EPERM'});
      return rename(from,to);
    };
    if (process.platform==='win32') {
      assert.equal(policy.owner(ws,'list').main,parent);
      assert.equal(attempts,3);
    }
    const prior = fs.readFileSync(store);
    fs.renameSync = (from,to) => {
      if (to===store) throw Object.assign(new Error('busy'),{code:'EBUSY'});
      return rename(from,to);
    };
    assert.throws(()=>policy.owner(ws,'revoke',parent),/busy/);
    assert.deepEqual(fs.readFileSync(store),prior);
    assert.equal(fs.readdirSync(sb.home).filter(p=>p.startsWith('codex-governance.json.')).length,0);
  } finally { fs.renameSync = rename; }
  console.log('PASS governance store replacement retry and failure integrity');
} finally {
  await client.close();
  sb.stop();
  fs.rmSync(ws,{recursive:true,force:true});
}
