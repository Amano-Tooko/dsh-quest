import {checkHost} from './check-dsh-flow-host.mjs';
import {installGo} from '../dsh-plugin/go.js';
import {ROOT,sleep} from '../tests/lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function probeHub({origin,token,sid,ws,home,out}) {
  const cli=process.env.DSH_TEST_CLI || path.join(process.env.APPDATA,'npm/node_modules/@deepseek-ai/dsh/lib/bin.js');
  const upstream=process.env.DSH_TEST_SOURCE || path.join(ROOT,'qa/q2-upstream');
  await checkHost({cli,upstream,ws,token,baseUrl:origin,home,session:sid,async hub({api,view,list,pkg}){
    assert.ok(JSON.stringify(list).includes('members'));
    const get=async()=> (await view('members')).data;
    const panel=await view('members');
    assert.equal(panel.issues?.length||0,0);
    assert.equal(panel.data.active,'—');
    const run=await api('invoke',{v:1,pkg,surface:'panel',id:'members',
      action:'refresh',scope:{sessionId:sid},value:{ws:'untrusted',env:'codex'}});
    assert.equal(run.issues?.length||0,0);
    await sleep(550);
    const fields=await get();
    assert.deepEqual(fields,{registered:'2',active:'1',pending:'0',notice:'快照 · 主对话已登记'});
    const other=await view('members','session-no-binding');
    assert.equal(other.data.active,'—');
    fs.writeFileSync(path.join(out,'go-view.json'),JSON.stringify(panel.view,null,2));
    fs.writeFileSync(path.join(out,'go-data.json'),JSON.stringify(fields,null,2));
    console.log('PASS live local DSH web + original bridge HTTP contributions, members view, invoke and second-session isolation; synthetic caller');
  }});
  const scope={sessionId:sid};
  const exec=cwd=>({agent:{id:sid,session:{header:{id:sid,cwd}}}});
  let p,current,answer,signal;
  const bind=installGo({inject:(_,cb)=>cb({dshGo:{panel(id,d){if(id==='members')p=d}}})},
    (_,s)=>new Promise(r=>{signal=s;answer=r}));
  const off=p.data(scope,v=>current=v);
  bind(exec(ws));
  const late=p.actions.refresh(scope);
  bind(exec(path.join(ws,'other')));
  assert(signal.aborted);
  answer({v:1,registered:90,main:true,active:70,pending:4});
  await late;
  assert.equal(current.active,'—');
  for(const v of [{accessDenied:true},{error:'legacy'},null]){
    const request=p.actions.refresh(scope);
    answer(v);
    await request;
    assert.equal(current.registered,'—');
    assert.match(current.notice,/无权|不可用/);
  }
  off();
  console.log('PASS simulated fallback: denied, unsupported and delayed data after rebinding');
}
