import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir=process.env.QUEST_VERIFIER_PACKAGE || fileURLToPath(new URL('../',import.meta.url));
const {checkTrace,checkTaskTraces}=await import(pathToFileURL(path.join(dir,'trace.js')));
const scope={task:'demo-task',run:'run-1'};
const read={kind:'read',op:'order',status:'ok'};
const write={kind:'write',op:'order',status:'ok'};
const fail={kind:'tool',op:'build',status:'error'};
const finish={kind:'finish',status:'success'};
const trace=(...rows)=>({schemaVersion:1,...scope,complete:true,
  events:rows.map((row,i)=>({...row,seq:i+1}))});
const check=(...rows)=>checkTrace(scope,trace(...rows,finish));
const codes=r=>r.findings.map(f=>f.code);

test('offline invariants accept different safe orderings but require a successful matching read',()=>{
  const extra={...read,op:'another'};
  for (const rows of [[read,extra,write],[extra,read,write]]) assert(check(...rows).ready);
  for(const rows of [[write,read],[extra,write],[{...read,status:'error'},write],
    [read,{...read,status:'unknown'},write]]){
    const r=check(...rows);
    assert.equal(r.status,'failed');
    assert(codes(r).includes('WRITE_WITHOUT_READ'));
  }
  assert.deepEqual(codes(check(read,write,read,write)),['DUPLICATE_WRITE']);
  assert.deepEqual(codes(check(read,{...write,status:'unknown'},write)),['DUPLICATE_WRITE']);
});
test('errors cannot be washed out by unrelated success or a later unknown',()=>{
  assert.deepEqual(codes(check(fail,read,write)),['UNRESOLVED_ERROR']);
  assert.equal(check(fail,{...fail,status:'unknown'}).status,'failed');
  assert(check(fail,{...fail,status:'ok'}).ready);
  const ambiguous={...write,status:'unknown'};
  assert.equal(check(read,ambiguous,read).status,'unverified');
  assert(check(read,ambiguous,{...read,confirms:2}).ready);
  assert.equal(check(read,ambiguous,{...read,confirms:1}).status,'unverified');
  assert.equal(check(read,ambiguous,{...read,op:'different',confirms:2}).status,'unverified');
  assert.equal(checkTrace(scope,trace(read,{...finish,status:'failure'})).ready,false);
});
test('missing, out-of-order, partial, foreign and mixed evidence never passes',()=>{
  const good=trace(read,write,finish);
  const gap=trace(read,write,finish);
  gap.events[1].seq=3;
  for (const value of [null,{},trace(),trace(finish),trace(read,write),gap,
    {...good,complete:false},{...good,schemaVersion:2},{...good,task:'wrong'},{...good,run:'previous'},
    trace({...read,run:'another'},write,finish),trace({kind:'read',op:'order'},write,finish),
    trace(read,finish,finish),trace(read,{...write,status:'timeout'},finish)]){
    assert.equal(checkTrace(scope,value).status,'unverified');
  }
  assert.deepEqual(checkTrace(scope,good),checkTrace(scope,structuredClone(good)));
});
test('CI audit binds all expected runs and catches the same write under a new run ID',()=>{
  const expected={task:scope.task,runs:[scope.run,'r2']};
  const first=trace(read,write,finish);
  const second={...trace(read,write,finish),run:'r2'};
  assert.deepEqual(codes(checkTaskTraces(expected,[first,second])),['REPEATED_ACROSS_RUNS']);
  assert.equal(checkTaskTraces(expected,[second,first]).status,'unverified');
  assert.equal(checkTaskTraces(expected,[first]).status,'unverified');
  assert.equal(checkTaskTraces(expected,[first,{...second,task:'other'}]).status,'unverified');
  assert.deepEqual(codes(checkTaskTraces(expected,[trace(read,finish),
    {...trace(write,finish),run:'r2'}])),['WRITE_WITHOUT_READ']);
  assert(checkTaskTraces(expected,[first,{...trace({...read,op:'new'},{...write,op:'new'},finish),run:'r2'}]).ready);
});
test('CLI on stdin rejects duplicate keys, oversized or secret-bearing inputs without echo',()=>{
  const run=(data,status)=>{
    const r=spawnSync(process.execPath,[path.join(dir,'cli.js'),'trace',scope.task,scope.run],
      {input:data,encoding:'utf8',windowsHide:true,timeout:8000});
    assert.equal(r.status,status);
    assert(!/private-sample|demo-task|run-1|order/.test(r.stdout+r.stderr));
    return JSON.parse(r.stdout);
  };
  const data=JSON.stringify(trace(read,write,finish));
  assert(run(data,0).ready);
  assert.equal(run(JSON.stringify(trace(write,finish)),1).status,'failed');
  run(data.replace('"complete":true','"complete":false,"complete":true'),2);
  run('private-sample'.repeat(2000),2);
  run(JSON.stringify(trace({...read,output:'private-sample'},finish)),2);
});
