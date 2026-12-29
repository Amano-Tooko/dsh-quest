// Real Quest processes + installed bundle. No phone, model or production profile.
// Test sessions are bound to the temporary sandbox only.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import net from 'node:net';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {ROOT,SERVER,startSandbox,waitFor} from '../tests/lib.mjs';

const pkg=process.env.QUEST_GO_TEST_PACKAGE;
const load=f=>import(pathToFileURL(path.join(pkg,f)));
const {apply}=await load('index.js');
const {summarize}=await load('go.js');
const {project}=await load('flow.js');
const server=process.argv[2]?path.resolve(process.argv[2]):SERVER;
const name=server===SERVER?'candidate':JSON.parse(fs.readFileSync(path.join(path.dirname(server),'package.json'))).version;
const out=path.join(ROOT,'qa/go-q3','metrics');
fs.mkdirSync(out,{recursive:true});
const fixture=net.createServer();
await new Promise(resolve=>fixture.listen(0,'127.0.0.1',resolve));
const {port}=fixture.address();
await new Promise(resolve=>fixture.close(resolve));
const s=await startSandbox({name:'metric-'+randomUUID(),port,server,wsDirs:['missing','pass','fail','mixed'],
  extraConfig:{sweepSeconds:3600,updateCheck:false}});
const defs={}, clean=[], cases=[];
const fail='未通过 · 验收条件未满足', unknown='完成 · 未核实判据', yes='通过';
try {
  process.env.USERPROFILE=process.env.HOME=path.join(s.home,'isolated');
  const auth=path.join(process.env.HOME,'.dsh/quests');
  fs.mkdirSync(auth,{recursive:true});
  fs.writeFileSync(path.join(auth,'.token'),s.token);
  let tool;
  const register=(key,value)=>{defs[key]=value};
  apply({sandboxPolicy:{resolve:({session:s})=>({sessionId:s.id,workspaceRoot:s.header.cwd})},tools:{register(t){if(t.name==='quest_verdicts')tool=t}},inject:(_,cb)=>cb({on:(_,fn)=>clean.push(fn),
    dshGo:{panel:register,strip:register,dock:register,on(){}}})},{baseUrl:'http://127.0.0.1:'+port});
  async function run(group,steps) {
    const ws=s.ws[group],q='?ws='+encodeURIComponent(ws);
    const api=async(route,body)=>{
      const response=await s.api(body?'POST':'GET','/api/'+route+q+(body?'':'&peek=1&ui=1&go=1'),body);
      assert.equal(response.status,200,route);
      return response.json;
    };
    const ids=[...new Set(steps.map(([id])=>id))];
    const markdown=['title: Metric QA','workspace: '+ws,...ids.flatMap(id=>[
      '---node: '+id+'---','command: node '+id+'.cjs','cwd: '+ws,'success: val_loss < 0.1',
      'expect_minutes: 1','auto_fix: false','manual: true',
    ])].join('\n');
    await api('plan',{markdown});
    let i=0;
    for(const [node,value,passed] of steps) {
      const label=value==null?unknown:value<0.1?yes:fail;
      const target=label===fail?'failed':'completed';
      const output=value==null?'PROCESS_DONE':'val_loss: '+value;
      fs.writeFileSync(path.join(ws,node+'.cjs'),'console.log('+JSON.stringify(output)+')');
      const started=await api('dispatch',{node});
      let row;
      assert.ok(await waitFor(async()=>{
        row=(await api('status')).plan.nodes.find(n=>n.id===node);
        return row?.status===target && row.jobId===started.jobId;
      },18000,150),group+' '+node);
      assert.equal(row.exitCode,0);
      if (label===unknown) assert.match(row.via,/未核实:val_loss/);
      if (label===yes) assert.match(row.via,/^success-declared（1 项）$/);
      if (label===fail) assert.equal(row.verdict,'suspect');
      const id='session-'+group+(++i), scope={sessionId:id};
      let overview,flow,strip;
      const off=[defs.progress(scope,x=>strip=x.text),
        defs.overview.data(scope,x=>overview=x),defs.workflow.data(scope,x=>flow=x)];
      const got=await tool.execute({},{agent:{id,session:{id,header:{id,cwd:ws}}}});
      const expected='最近验收 · '+label;
      assert.equal(got.summary.result,expected,group+' '+node+' summary');
      assert.equal(got.flow.passed,passed);
      const text=tool.output.render({},got)[0].text;
      assert.ok(text.includes(expected));
      const view=tool.output.presentationMeta({},got)['dsh-go/view'];
      assert.equal(view.children.at(-1).text,expected);
      const ix=[...ids].sort().indexOf(node);
      const result=label===yes?'验收通过':label===fail?'未满足验收条件':unknown;
      assert.equal(got.flow.rows[ix].trailing,result);
      const selected=flow.rows[ix];
      assert.equal(selected.trailing,result);
      defs.workflow.actions.detail(scope,{value:selected.action.args});
      assert.ok(flow.detail.includes(result));
      assert.ok(text.includes(result));
      assert.ok(await waitFor(()=>overview?.result===expected || strip?.includes('quest_verdicts'),2500,25));
      if (server===SERVER) {
        assert.equal(overview.result,expected);
        assert.ok(strip.endsWith('最近'+(label===yes?'通过':label===fail?'未通过':'未核实')),strip);
        assert.ok(strip.length<=24);
      } else assert.match(strip,/quest_verdicts/);
      if (label!==yes) assert.ok(!JSON.stringify([got,view,text,strip,overview]).includes('最近验收 · 通过'));
      assert.ok(!JSON.stringify([got,view,text,strip,overview]).includes('val_loss'));
      for(const stop of off) stop();
      cases.push({group,node,output,status:row.status,exit:row.exitCode,via:row.via,summary:got.summary.result,
        row:result,passed,strip,overview:overview.result});
      console.log('PASS',name,group,node,label,passed+'/'+ids.length);
    }
  }
  await run('missing',[['solve',null,0]]);
  await run('pass',[['solve',0.04,1]]);
  await run('fail',[['solve',0.23,0]]);
  await run('mixed',[['prep',0.04,1],['solve',null,1],['report',0.23,1],['solve',0.03,2],['prep',null,1]]);
  const ws=s.ws.mixed;
  const n={id:'check',inPlan:true,after:[],status:'completed',endedAt:2,verdict:'ok',exitCode:0,via:'success-declared（1 项）'};
  function result(nodes,goSnapshot) {return summarize({plan:{workspace:ws,nodes},goSnapshot},ws).result}
  const coarse={go:1,active:0,waiting:0,errors:0,lastJudgment:'ok'};
  assert.notEqual(result([n],coarse),'最近验收 · 通过');
  for (const changed of [{endedAt:null},{endedAt:2}])
    assert.equal(result([n,{...n,id:'another',...changed}]),'最近验收 · 暂无可确认结论');
  for(const [change,match,passed] of [
    [{via:'codex-turn'},/仅报告/,0],[{via:'codex-delivery',verdict:'delivered'},/待主/,0],
    [{via:'exit-code-0'},/未核实/,0],[{via:undefined},/未核实/,0],[{exitCode:1},/未核实/,0],
    [{via:'codex-checks',verificationState:'passed'},/通过/,1],
    [{via:'codex-checks'},/未核实/,0],[{via:'success-declared（0 项）'},/未核实/,0],
  ]) {
    const nodes=[{...n,...change}],flow=project({nodes});
    assert.match(result(nodes),match);assert.equal(flow.passed,passed);assert.match(flow.rows[0].trailing,match);
  }
  fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify({name,cases,caller:'synthetic',phone:false},null,2)+'\n');
  console.log('PASS coarse snapshot, ties, missing dates, reports, delivery, exit-only and Codex checks');
} finally {for(const f of clean)f();s.stop()}
