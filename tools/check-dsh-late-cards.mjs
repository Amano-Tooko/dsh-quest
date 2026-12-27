import assert from 'node:assert/strict';
import path from 'node:path';
import {apply} from '../dsh-plugin/index.js';
import {setImmediate} from 'node:timers/promises';
const rooms=['甲','乙'].map(n=>path.join(import.meta.dirname,n));
const exec=(i,id='A',header=id)=>({agent:{id,session:{header:{id:header,cwd:rooms[i]}}}});
const results=[];
for (const name of ['quest_verdicts','quest_status']){
 for(const transition of ['switch','mismatch','aba']){
  const promises=[],tools=new Map(), snapshots=[];
  let hook,dispose;
  const fetch0=globalThis.fetch;
  globalThis.fetch=(url,opts)=>new Promise(resolve=>{
    const u=new URL(url),ws=u.searchParams.get('ws'),active=rooms.indexOf(ws)+1;
    assert.equal(u.hostname,'127.0.0.1');
    assert.ok(active>0);
    const go={go:1,version:'v',active,waiting:0,errors:0,lastJudgment:'ok'};
    const reply=()=>resolve({ok:true,json:async()=>u.pathname==='/api/workbench'?go:{goSnapshot:go,plan:{workspace:ws,nodes:[{id:'jobtest',status:'running',title:'private marker'}]}}});
    if(u.pathname==='/api/workbench') {reply();return}
    assert.equal(u.pathname,'/api/status');
    assert.equal(u.searchParams.get('peek'),name==='quest_verdicts'?'1':null);
    promises.push({signal:opts.signal,reply});
  });
  try{
   apply({tools:{register:t=>tools.set(t.name,t)},inject:(deps,f)=>f({on:(_,cb)=>dispose=cb,dshGo:{strip(){},panel:(_,p)=>hook=p}})}, {baseUrl:'http://127.0.0.1:1',token:'test-only-no-network'});
   const close=hook.data({sessionId:'A'},v=>snapshots.push(v));
   const tool=tools.get(name);
   const capture=async promise=>{
     try{
       const data=await promise;
       const meta=tool.output.presentationMeta({},data);
       const count=meta['dsh-go/view']?.children?.[0].children[0].value;
       return count ?? 'suppressed';
     }catch(err){return 'threw '+err.name}
   };
   const stale=capture(tool.execute({},exec(0)));
   await setImmediate();
   assert.equal(snapshots.at(-1).active,'1');
   if(transition==='mismatch'){
    const revoke=await tools.get('quest_verdicts').execute({},exec(1,'B','A'));
    assert.deepEqual(revoke,{});
    assert.equal(snapshots.at(-1).active,'—');
   }
   const live=capture(tool.execute({},exec(1)));
   await setImmediate();
   promises[1].reply();
   assert.equal(await live,'2');
   let current='2';
   if(transition==='aba'){
     const liveAgain=capture(tool.execute({},exec(0)));
     await setImmediate();
     promises[2].reply();
     assert.equal(await liveAgain,'1');
     current='1';
   }
   promises[0].reply();
   const late=await stale;
   assert.equal(snapshots.at(-1).active,current);
   assert.equal(promises.length,transition==='aba'?3:2);
   assert.equal(promises[0].signal.aborted,name==='quest_verdicts');
   results.push({name,transition,current,late,aborted:promises[0].signal.aborted});
   close();dispose?.();
  }finally{globalThis.fetch=fetch0}
 }
}
for(const r of results)console.log(JSON.stringify(r));
assert.ok(results.every(r=>r.late==='suppressed'),'stale card still projected or raised');
console.log('PASS all old explicit tool cards suppressed after switch, invalidation and rebind');
