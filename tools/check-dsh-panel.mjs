import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import path from 'node:path';
import {installGo} from '../dsh-plugin/go.js';
import {adapterData,taskData,panelView} from '../dsh-plugin/panel.js';

const scope={sessionId:'test'};
const requests=[], events=[], changes=[];
let panel,strip;
const bridge={
  panel:(_,def)=>panel=def, strip:(_,def)=>strip=def,
  refresh:(id,s)=>{changes.push([id,s.sessionId])},
};
const bind=installGo({inject:(_,cb)=>cb({dshGo:bridge})},(url,signal)=>
  new Promise(resolve=>requests.push({url,signal,resolve})));
const use=dir=>bind({agent:{id:'test',session:{header:{id:'test'},cwd:path.resolve(dir)}}});
const release=strip(scope,()=>{});
use('synthetic');
const snapshot={go:1,version:'1',active:1,waiting:2,errors:1,lastJudgment:'preflight-failed',
  panel:{adapters:['resource','summary'],verify:1,completed:7,
    running:[{name:'Demo',started:Date.now()}],issues:[{name:'C:/private',reason:'失败'}],
    recent:[{name:'secret token',historical:true,receipt:true}]}};
requests[0].resolve(snapshot);
await sleep(0);
assert.equal(requests.length,1);
const show=()=>panel.data(scope,d=>events.push(d));
const tabs=()=>panel.view(scope,{}).children.find(c=>c.type==='tabs')?.items.map(p=>p.label);
assert.equal(tabs(),undefined);
const close=show();
assert.equal(requests.length,3);
assert.equal(events.at(-1).running[0].title,'Demo');
assert.equal(events.at(-1).recent[0].trailing,'历史 · 回执更新');
assert.ok(requests[2].url.includes('/summary?go=1&ws='));
requests[2].resolve({tasks:[{title:'检查参数',next:'token=abc',status:'进行中'}]});
await sleep(0);
assert.equal(events.at(-1).todo[0].title,'检查参数');
assert.deepEqual(changes,[['overview','test']]);
await sleep(1650);
assert.equal(changes.length,2);
assert.deepEqual(tabs(),['任务','待办']);
requests[1].resolve({matchStatus:'matched',tasks:[{name:'secret',pid:99999,cpu:9,mem:32,sec:120}],cpu:9,gpu:55,used:100,total:500});
await sleep(0);
assert.deepEqual(tabs(),['任务','资源','待办']);
assert.equal(events.at(-1).ram,'32 MB');
assert.equal(events.at(-1).gpu,'55%');
assert.doesNotMatch(JSON.stringify(events),/secret|private|99999|token=|abc/);
assert.doesNotMatch(JSON.stringify(panel.view(scope,{components:['list']})),/"tabs"|书签/);
close();
assert.ok(requests[1].signal.aborted);
const off=show();
use('another');
assert.ok(requests[3].signal.aborted && requests[4].signal.aborted);
requests[4].resolve({tasks:[{title:'迟到数据'}]});
await sleep(0);
assert.equal(tabs(),undefined);
assert.equal(events.at(-1).todo,undefined);
assert.equal(events.at(-1).running,undefined);
assert.doesNotMatch(JSON.stringify(events),/迟到数据/);
off(); release();
assert.equal(adapterData('resource',{message:'offline'}),undefined);
assert.equal(adapterData('resource',{tasks:[],cpu:0,matchStatus:'unconfirmed'}).cpu,'—');
assert.equal(taskData({running:Array(12).fill({})}).running.length,5);
assert.doesNotMatch(JSON.stringify(panelView()),/书签|资源|待办|打开工作台/);
console.log('PASS native tabs, late subscription, optional sources, redaction, close, workspace switch');
