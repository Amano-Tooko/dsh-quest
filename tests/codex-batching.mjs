import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createCodexReceipts } from '../lib/codex-receipts.mjs';

const thread = randomUUID();
const other = randomUUID();
const sent = [], ledger = [];
let box;
function restart() {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: clock });
  box = createCodexReceipts({
    append: (ws, e) => emit(e, ws),
    deliver: async items => {
      sent.push(items.map(i => i.node));
      return { status: 'queued' };
    },
  });
  for (const [ws, e] of ledger) box.observe(ws, e, true);
  box.recover();
}
function emit(event, ws = 'ws') {
  const e = { at: new Date().toISOString(), ...event };
  ledger.push([ws, e]);
  box.observe(ws, e);
}
function dispatch(node, id = thread, mode = 'resume', ws) {
  emit({ t: 'node.dispatched', node, jobId: randomUUID(), dispatchedBy: 'codex:' + id, codexReceipt: mode }, ws);
}
const finish = (node, ws) => emit({ t: 'node.completed', node }, ws);
async function tick(seconds) {
  clock += seconds * 1000;
  mock.timers.tick(seconds * 1000);
  await Promise.resolve();
}
let clock = Date.now();
restart();
const nodes = ['a','b','c','d','evaluate','report'];
emit({ t: 'plan.created', planId: randomUUID(), nodes });
dispatch('a'); dispatch('b');
finish('a'); await tick(1); dispatch('c');
await tick(25); finish('b'); dispatch('d');
emit({ t: 'plan.created', quick: true, nodes: ['quick-x'] });
restart();
await tick(214); finish('c'); await tick(21); finish('d');
await tick(1); dispatch('evaluate'); await tick(62); finish('evaluate');
dispatch('report'); await tick(18); finish('report');
assert.deepEqual(sent, []);
await tick(10);
assert.deepEqual(sent, [nodes]);
restart();
for (const item of box.list(thread)) {
  assert.deepEqual(box.list(thread, item.id).map(i => i.node), nodes);
  assert.deepEqual(box.list(other, item.id), []);
}
emit({ t: 'plan.reloaded', planId: randomUUID(), nodes: ['slow','done','error','manual'] });
dispatch('slow'); dispatch('done'); finish('done'); await tick(20);
dispatch('error'); emit({ t: 'node.failed', node: 'error' });
await tick(3);
assert.deepEqual(sent[1], ['done','error']);
dispatch('manual'); finish('manual'); await tick(1700);
restart(); await tick(100);
assert.deepEqual(sent[2], ['manual']);
finish('slow');
emit({ t: 'plan.reloaded', planId: randomUUID(), nodes: ['a','b','c'] });
dispatch('a'); finish('a');
dispatch('b', other); finish('b');
dispatch('c', thread, 'queue'); finish('c');
dispatch('q', thread, 'resume', 'elsewhere'); finish('q', 'elsewhere');
dispatch('q'); finish('q');
await tick(10);
assert.deepEqual(sent.slice(3), [['slow'],['a'],['b'],['c']]);
dispatch('q2'); finish('q2');
await tick(80);
assert.deepEqual(sent.slice(7), [['q'],['q','q2']]);
mock.timers.reset();
console.log('PASS plan aggregation, recovery, deadline, urgency, quick and route isolation');
