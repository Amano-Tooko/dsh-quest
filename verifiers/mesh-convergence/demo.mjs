import assert from 'node:assert/strict';
import {createRuleHost} from 'dsh-quest-verifier/sdk';
import {rule} from './index.js';
const host=createRuleHost().register(rule);
for (const [levels,status,code] of [
  [[[4,90],[2,99],[1,100]],'passed','STABLE'],
  [[[4,90],[2,98],[1,100]],'failed','UNSTABLE'],
  [[[4,90],[2,91],[1,100]],'failed','INCREASING'],
  [[[4,90],[1,99],[2,100]],'failed','ORDER'],
  [[[4,90],[1,100]],'unverified','INCOMPLETE'],
  [[[4,5],[2,1],[1,0]],'unverified','INCOMPLETE'],
]) {
  const task={schemaVersion:1,task:'mesh'};
  const ref={...task,run:host.begin(task).run};
  host.capture({...ref,evidence:{levels}});
  const result=await host.verify(ref);
  assert.equal(result.status,status);
  assert.equal(result.checks[0].code,code);
  assert.equal(host.canSubmit(result),status==='passed');
  console.log(code,status);
}
