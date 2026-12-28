import assert from 'node:assert/strict';
import {createRuleHost} from 'dsh-quest-verifier/sdk';
import {rules} from './index.js';
const host=createRuleHost().load(rules);
const days=Array.from({length:1826},(_,i)=>[new Date(Date.UTC(2021,0,i+1)).toISOString().slice(0,10),1]);
const mm={unit:'mm'};
const cases=[
  ['complete',days,mm,'passed','COVERED'],
  ['91 missing',days.slice(91),mm,'passed','COVERED'],
  ['92 missing',days.slice(92),mm,'failed','GAPS'],
  ['duplicate',[...days.slice(1),days.at(-1)],mm,'failed','DUPLICATE'],
  ['unknown unit',days,{},'unverified','NO_UNIT'],
  ['wrong unit',days,{unit:'cm'},'failed','WRONG_UNIT'],
  ['bad row',[[1]],{},'unverified','MALFORMED'],
  ['failure plus unknown',days.slice(92),{},'failed','GAPS'],
  ['negative',[...days.slice(1),[days[0][0],-1]],mm,'failed','NEGATIVE'],
  ['invalid date',[['2025-02-29',1]],mm,'failed','INVALID_DATE'],
  ['leap day omitted',days.filter(([d])=>d!=='2024-02-29'),mm,'passed','COVERED'],
  ['unknown label',days,{unit:'unknown'},'unverified','NO_UNIT'],
];
for (const [name,rows,metadata,status,code] of cases) {
  const task={schemaVersion:1,task:'rain'};
  const ref={...task,run:host.begin(task).run};
  const cap=host.capture({...ref,evidence:{rows,metadata}});
  assert.equal(cap.status,'captured');
  const report=await host.verify(ref);
  assert.equal(report.status,status,name);
  assert.equal(host.canSubmit(report),status==='passed');
  assert(report.checks.some(c=>c.code===code));
  if (report.checks[0].measurements?.days) {
    assert.equal(report.checks[0].measurements.days,1826);
    assert.equal(report.checks[0].measurements.missing,1826-rows.length);
  }
  assert.deepEqual(await host.verify(ref),report);
  console.log(name,report.status,report.checks.map(c=>c.code).join(' + '),report.checks[0].measurements?.missing??'-');
  if (process.argv.includes('--json')) console.log(JSON.stringify(report));
}
