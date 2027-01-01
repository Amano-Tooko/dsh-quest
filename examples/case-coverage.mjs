// Run with Node.js 22+ from a checkout. Uses synthetic case IDs only.
import assert from 'node:assert/strict';
import {createRuleHost, defineRule} from '../plugins/quest-verifier/sdk.js';

const expected = Array.from({length: 50}, (_, i) => i + 1);
function compare(ids) {
  const seen = new Set(), repeated = new Set();
  for (const id of ids) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return {
    missing: expected.filter(id => !seen.has(id)),
    repeated: [...repeated],
    unexpected: [...seen].filter(id => !expected.includes(id)),
  };
}

const rule = defineRule({
  sdkVersion: 1, id: 'example.case.coverage', version: '1.0.0',
  criterion: 'Each case ID from 1 to 50 occurs exactly once',
  refs: ['ids'],
  outcomes: {
    COMPLETE: {status: 'passed', reason: 'Every case appears once'},
    MISMATCH: {status: 'failed', reason: 'Case IDs do not match the plan'},
    UNKNOWN: {status: 'unverified', reason: 'Need an array of integer case IDs'},
  },
  evaluate({evidence: {ids}}) {
    if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger))
      return {status: 'unverified', code: 'UNKNOWN'};
    const mismatch = Object.values(compare(ids)).some(list => list.length);
    return mismatch ? {status: 'failed', code: 'MISMATCH'} : {status: 'passed', code: 'COMPLETE'};
  },
});

async function check(ids, expectedStatus) {
  const host = createRuleHost().register(rule);
  const task = {schemaVersion: 1, task: 'case-coverage'};
  const start = host.begin(task);
  assert.equal(start.status, 'begun');
  const ref = {...task, run: start.run};
  assert.equal(host.capture({...ref, evidence: {ids}}).status, 'captured');
  const report = await host.verify(ref);
  assert.equal(report.status, expectedStatus);
  assert.equal(host.canSubmit(report), expectedStatus === 'passed');
  console.log(report.status, ids.length, JSON.stringify(compare(ids)));
}

await check(expected.map(id => id === 23 ? 17 : id), 'failed');
await check(expected, 'passed');
await check([...expected, 51], 'failed');
await check(expected.slice(1), 'failed');
await check([...expected, 1], 'failed');
