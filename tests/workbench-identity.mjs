import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {startSandbox} from './lib.mjs';
import {createViews} from '../lib/workbench.mjs';
import {createCodexReceipts} from '../lib/codex-receipts.mjs';

const s=await startSandbox({name:'identity-'+process.pid,port:32923});
try {
 const dir=path.join(s.home,'ws');
 fs.writeFileSync(path.join(dir,'plan.md'),'workspace: ws\n---node: solve---\ncommand: echo x\nmanual: true\n---node: audit---\ncommand: echo y\nmanual: true\n');
 const add=(t,jobId,extra={})=>fs.appendFileSync(path.join(dir,'ledger.jsonl'),JSON.stringify({t,node:t.startsWith('plan.')?undefined:'solve',jobId,at:new Date().toISOString(),...extra})+'\n');
 const view=async(tray=false)=>(await s.api('GET','/api/workbench?ws=ws'+(tray?'&tray=1':''))).json;
 const tile=()=>view(true);
 const run=(id,ok,node='solve')=>{
   add('node.dispatched',id,{logTs:id,node});
   add('node.judged',undefined,{verdict:ok?'ok':'suspect',node});
   add(ok?'node.completed':'node.failed',undefined,{node});
 };
 add('plan.created',undefined,{planId:'one'});
 run('jobA',true);
 const a=await tile();
 assert.equal(a.recent[0].job,'jobA');
 run('jobB',false);
 let b=await tile();
 assert.equal(b.issues.find(n=>n.id==='solve').job,'jobB');
 assert.equal(b.recent[0].job,'jobA');
 assert.equal(b.recent[0].historical,true);
 assert.equal(b.recent[0].verdict,undefined);
 assert.equal(b.recent[0].status,'completed');
 assert.equal((await view()).events.find(e=>e.t==='node.completed').historical,true);
 fs.mkdirSync(path.join(dir,'logs'),{recursive:true});
 fs.writeFileSync(path.join(dir,'logs','solve-jobB.log'),'only-B');
 const log=job=>s.api('GET','/api/log?ws=ws&node=solve&ui=1&jobId='+job);
 assert.equal((await log('jobA')).status,409);
 assert.equal((await log('jobB')).json.log,'only-B');
 add('node.completed');
 const ambiguous=await tile();
 assert.equal(ambiguous.failed,1);assert.equal(ambiguous.recent[0].job,undefined);
 run('jobC',true);
 let c=await tile();
 assert.equal(c.failed,0);
 assert.equal(c.recent[0].job,'jobC');
 assert.equal(c.recent[0].historical,false);
 run('jobD',false);run('jobE',false);run('jobF',false);
 assert.equal((await view()).nodes.find(n=>n.id==='solve').retries,5);
 add('node.rejudged',undefined,{from:'suspect',to:'ok'});
 add('node.judged',undefined,{verdict:'ok'});
 add('node.completed',undefined,{verdict:'ok'});
 let f=await tile();
 assert.equal(f.recent[0].job,'jobF');assert.equal(f.failed,0);
 assert.equal((await view()).events.find(e=>e.t==='node.rejudged').job,'jobF');
 // Explicit late outcome must neither change jobF nor borrow its log.
 add('node.failed','jobE');
 assert.equal((await tile()).failed,0);
 add('plan.archived');add('plan.reloaded',undefined,{planId:'two'});
 run('jobG',false);
 const g=await tile();
 assert.notEqual(g.planKey,f.planKey);
 assert.equal(g.recent[0].job,'jobF');assert.equal(g.recent[0].historical,true);
 assert.equal(g.issues.find(n=>n.id==='solve').job,'jobG');
 add('node.dispatched');add('node.completed');
 const unknown=(await tile()).recent[0];
 assert.ok(!unknown.job && unknown.historical && unknown.reason.includes('批次未知'));
 run('jam',false);run('ok',true,'audit');
 const before=await tile();
 run('recover',true);run('break',false,'audit');
 const after=await tile();
 assert.equal(after.failed,before.failed);assert.equal(after.completed,before.completed);
 assert.equal(after.failures,before.failures+1);assert.equal(after.successes,before.successes+1);
 add('codex.reviewed','recover',{opinion:'changes'});
 const review=await tile();
 assert.equal(review.failures,after.failures+1);
 add('gate.pending',undefined,{gateId:'check'});
 assert.equal((await tile()).reviews,review.reviews+1);
 console.log('PASS A→B, failure→success, multiple retries, rejudge, stale outcomes, archive reuse, unknown ID, log guard, same-count transitions');
 // Inject a known delivery record without starting a client or consuming any real receipt.
 const events=[{t:'node.dispatched',node:'solve',jobId:'old',codexReceipt:'queue'},
   {t:'node.completed',node:'solve'},{t:'node.dispatched',node:'solve',jobId:'new'},
   {t:'node.failed',node:'solve'},{t:'notify.codex',ids:['old-id','unresolved'],status:'sent'}];
 const read=createViews({home:s.home,read:()=>events,
   parse:()=>({nodes:[{id:'solve'}]}),build:()=>({nodes:{solve:{status:'failed',jobId:'new'}}}),
   delivery:(_,job)=>job==='old'?{receiptId:'old-id',status:'sent'}:null});
 const page=read('ws'),delayed=page.events.at(-2);
 assert.equal(delayed.job,'old');assert.equal(delayed.historical,true);
 assert.equal(page.events.at(-1).historical,true);
 assert.equal(read.tray('ws').recent.find(r=>r.receipt==='sent'&&r.id==='solve').job,'old');
 assert.ok(read.tray('ws').recent.every(r=>r.historical&&r.job!=='new'));
 const inbox=createCodexReceipts({append:()=>assert.fail('must not deliver')});
 const d={t:'node.dispatched',node:'solve',at:new Date().toISOString(),dispatchedBy:'codex:aaaaaaaa-0000-0000-0000-000000000001',codexReceipt:'queue'};
 for(const event of [{...d,jobId:'prior'},{...d,jobId:'current'},{...d,t:'node.completed',jobId:'prior'}])inbox.observe('ws',event,true);
 assert.ok(!inbox.delivery('ws','current'));
 inbox.observe('ws',{...d,t:'node.failed',jobId:'current'},true);
 assert.ok(inbox.delivery('ws','current'));
 console.log('PASS delayed and unresolved receipt identities, current route retained');
} finally {s.stop();}
