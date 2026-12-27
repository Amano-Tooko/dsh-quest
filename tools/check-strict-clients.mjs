// Actual stdio MCP client/server and real DSH tool functions. No external
// host, device, message delivery or owner/role mutation. Optional old server.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {pathToFileURL} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {ROOT,SERVER,startSandbox,waitFor} from '../tests/lib.mjs';
import {apply} from '../dsh-plugin/index.js';
const {validateJsonSchemaValue}=createRequire(new URL('../dsh-plugin/index.js',import.meta.url))('@deepseek-ai/dsh-tools');
// Optional installed read-only tarball, with a synthetic bridge. Never uses
// the default home, tokens, DSH process, device or any network beyond loopback.
async function mobile(s,baseUrl,ctx,expected,reason) {
  const dir=process.env.QUEST_GO_TEST_PACKAGE;
  if (!dir) return;
  const home=path.join(s.home,'mobile-user');
  const auth=path.join(home,'.dsh','quests');
  fs.mkdirSync(auth,{recursive:true});
  fs.writeFileSync(path.join(auth,'.token'),s.token);
  const old={HOME:process.env.HOME,USERPROFILE:process.env.USERPROFILE};
  const defs={}, cleanup=[], register=(k,v)=>defs[k]=v;
  let strip,overview,flow,tool;
  try {
    process.env.USERPROFILE=process.env.HOME=home;
    const plugin=await import(pathToFileURL(path.join(dir,'index.js')));
    plugin.apply({tools:{register:t=>tool=t},inject:(_,cb)=>cb({on:(_,fn)=>cleanup.push(fn),
      dshGo:{panel:register,strip:register,dock:register,on(){}}})},{baseUrl});
    const sessionId='session-'+randomUUID(), scope={sessionId};
    cleanup.push(defs.progress(scope,x=>strip=x.text),defs.overview.data(scope,x=>overview=x),defs.workflow.data(scope,x=>flow=x));
    const result=await tool.execute({},{agent:{id:sessionId,session:{header:{id:sessionId,cwd:ctx.agent.session.header.cwd}}}});
    assert.deepEqual(result,expected);
    assert.ok(tool.output.render({},result)[0].text.includes(reason));
    const card=tool.output.presentationMeta({},result)['dsh-go/view'];
    assert.equal(card.children.at(-1).text,expected.summary.result);
    assert.ok(await waitFor(()=>overview?.result===expected.summary.result,3000,50));
    assert.ok(strip.endsWith('最近'+({'证据未核实':'缺证据','实测不达标':'不达标','通过':'通过'})[reason]),strip);
    assert.ok(strip.length<=24);
    defs.workflow.actions.detail(scope,{value:flow.rows[0].action.args});
    assert.ok(flow.detail.includes(reason));
    assert.ok(!JSON.stringify([card,strip,flow,overview]).includes('val_loss'));
    console.log('PASS packed mobile card, sheet, details and strip',strip);
  } finally {
    for(const off of cleanup.reverse()) off?.();
    for(const [key,value] of Object.entries(old)) if (value==null) delete process.env[key]; else process.env[key]=value;
  }
}
async function check(server,legacy){
  const socket=net.createServer();
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
  const {port}=socket.address();
  await new Promise(resolve=>socket.close(resolve));
  const s=await startSandbox({name:'strict-clients-'+randomUUID(),port,server,wsDirs:['dsh','mcp'],
    extraConfig:{codexReceipts:{executable:'no-cli-'+randomUUID(),batchMs:60000},runGate:{enabled:false},updateCheck:false,sweepSeconds:3600}});
  const baseUrl='http://127.0.0.1:'+port;
  const client=new Client({name:'codex',version:'1'});
  const threadId=randomUUID(), id='session-'+randomUUID();
  const tools=new Map();
  try {
    const ws=s.ws.mcp, cwd=s.ws.dsh;
    await client.connect(new StdioClientTransport({command:process.execPath,args:[path.join(ROOT,'mcp-server.mjs')],
      env:{QUEST_HOME:s.home,QUEST_URL:baseUrl,QUEST_TOKEN:s.token,QUEST_CLIENT:'codex',CODEX_THREAD_ID:threadId}}));
    async function mcp(name,args={},error=false){
      const r=await client.callTool({name:'quest_'+name,arguments:args,_meta:{threadId}});
      assert.equal(!!r.isError,error,r.content[0].text.slice(0,120));
      return error?r.content[0].text:JSON.parse(r.content[0].text);
    }
    const caps=await mcp('capabilities');
    console.log('MCP service',caps.serviceVersion,'strictSuccess',caps.strictSuccess);
    assert.equal(caps.strictSuccess,!legacy);
    const ctx={agent:{id,session:{header:{id,cwd}}}};
    apply({tools:{register:t=>tools.set(t.name,t)}},{baseUrl,token:s.token});
    async function dsh(name,args={}){
      const t=tools.get('quest_'+name);
      const result=await t.execute(args,ctx);
      assert.deepEqual(validateJsonSchemaValue(t.output.schema,result),[]);
      return result;
    }
    const markdown=dir=>['workspace: '+dir,'---node: solve---','command: node solve.cjs','strict_success: true','success: val_loss < 0.1',
      '---node: report---','after: solve','command: node report.cjs','success: REPORT_DONE'].join('\n');
    const quick=dir=>({ws:dir,cwd:dir,command:'node solve.cjs',success:'val_loss < 0.1',strict_success:true});
    function script(dir,text) { fs.writeFileSync(path.join(dir,'solve.cjs'),'console.log('+JSON.stringify(text)+')'); }
    for(const dir of [ws,cwd]){
      script(dir,'PROCESS_DONE');
      fs.writeFileSync(path.join(dir,'report.cjs'),'console.log("REPORT_DONE")');
    }
    if (legacy) {
      for (const [tool,args] of [['plan',{ws,markdown:markdown(ws)}],['run',quick(ws)]]) {
        assert.match(await mcp(tool,args,true),/strict_success/);
        assert.match((await dsh(tool,tool==='run'?quick(cwd):{ws:cwd,markdown:markdown(cwd)})).error,/strict_success/);
        assert.equal((await s.api('POST','/api/strict/'+tool+'?ws='+encodeURIComponent(ws),args)).status,404);
      }
      assert.equal((await s.status(ws)).length,0);
      assert.equal((await s.status(cwd)).length,0);
      console.log('PASS legacy service rejected by both adapters, no plan/run, strict URLs 404');
      return;
    }
    const invalid=quick(ws);
    delete invalid.strict_success;
    await mcp('run',{...invalid,strictSuccess:true},true);
    assert.match((await dsh('run',{...invalid,cwd,ws:cwd,strictSuccess:true})).error,/strict_success/);
    const oldBridge=new Client({name:'bridge-check',version:'1'});
    try {
      await oldBridge.connect(new StdioClientTransport({command:process.execPath,args:[path.join(ROOT,'packages/mcp/mcp-server.mjs')],
        env:{QUEST_HOME:s.home,QUEST_URL:baseUrl,QUEST_TOKEN:s.token}}));
      for (const [name,args] of [['quest_run',quick(ws)],['quest_plan',{ws,markdown:markdown(ws)}]]) {
        const r=await oldBridge.callTool({name,arguments:args});
        assert.ok(r.isError);
        assert.match(r.content[0].text,/strict_success/);
      }
      console.log('PASS historical bridge blocked both strict requests');
    } finally { await oldBridge.close(); }
    await mcp('run',{...invalid,strict_success:true,success:'do great work'},true);
    const plan=await mcp('plan',{ws,markdown:markdown(ws),receipt:'pull'});
    assert.ok(plan.ok);
    const checkReceipt=async(node,jobId,via)=>{
      const r=await mcp('wait',{ws,node,jobId,seconds:10});
      assert.equal(r.status,'failed'); assert.equal(r.via,via); assert.equal(r.exitCode,0);
      const rows=(await mcp('receipts',{ws})).items;
      const receipt=rows.find(i=>i.jobId===jobId);
      assert.equal(receipt?.acceptance,via);
      assert.equal(receipt.verdict,'suspect');
      assert.equal(receipt.event,'node.failed');
      assert.ok((await mcp('status',{ws})).bad.some(n=>n.id===node&&n.via===via));
    };
    // pull uses quest_wait only. Exercise stored receipts separately, with no CLI installed.
    const a=await mcp('dispatch',{ws,node:'solve',receipt:'queue'});
    await checkReceipt('solve',a.jobId,'strict-unverified');
    const board=(await s.api('GET','/api/workbench?ws='+encodeURIComponent(ws))).json;
    assert.equal(board.nodes.find(n=>n.id==='solve').via,'strict-unverified');
    assert.equal(board.nodes.find(n=>n.id==='report').status,'frozen');
    script(ws,'val_loss=0.23');
    const b=await mcp('run',{...quick(ws),receipt:'pull'});
    const polled=await mcp('wait',{ws,node:b.nodeId,jobId:b.jobId,seconds:10});
    assert.equal(polled.via,'strict-unmet');
    assert.equal(polled.status,'failed');
    assert.ok(!(await mcp('receipts',{ws})).items.some(n=>n.jobId===b.jobId));
    console.log('PASS stdio MCP plan/run/wait/status, pull, queue record (no delivery) and workbench');
    assert.ok((await dsh('plan',{markdown:markdown(cwd).replace('strict_success: true','strict_success: false')})).ok);
    assert.ok((await dsh('plan',{markdown:markdown(cwd)})).ok);
    for (const [text,reason] of [['PROCESS_DONE','证据未核实'],['val_loss=0.23','实测不达标'],['val_loss=0.04','通过']]){
      script(cwd,text);
      const r=await dsh('dispatch',{node:'solve'});
      assert.ok(r.jobId);
      const passed=reason==='通过';
      assert.ok(await waitFor(async()=>{
        const nodes=(await s.api('GET','/api/status?ui=1&peek=1&ws='+encodeURIComponent(cwd))).json.plan.nodes;
        return nodes.some(n=>n.jobId===r.jobId && n.status===(passed?'completed':'failed')) &&
          nodes.find(n=>n.id==='report')?.status===(passed?'completed':'frozen');
      },9000,100));
      const view=await dsh('verdicts');
      assert.ok(view.summary.result.includes(reason),view.summary.result);
      assert.ok(view.flow.rows[0].trailing.includes(reason));
      assert.equal(view.flow.passed,passed?2:0);
      assert.ok(!JSON.stringify(view).includes(cwd));
      await mobile(s,baseUrl,ctx,view,reason);
      console.log('PASS DSH projection',view.summary.result,view.flow.rows.map(r=>r.trailing));
    }
    script(cwd,'PROCESS_DONE');
    const run=await dsh('run',quick(cwd));
    assert.ok(await waitFor(async()=> (await s.status(cwd)).some(n=>n.jobId===run.jobId && n.via==='strict-unverified'),9000,100));
    console.log('PASS DSH Quick strict');
  } finally { await client.close(); s.stop(); }
}
await check(process.env.QUEST_TEST_SERVER || SERVER,false);
if (process.argv[2]) await check(path.resolve(process.argv[2]),true);
