// Deterministic substitute for codex exec. Only emit JSONL, never launch a model.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
assert.equal(args[0], 'exec');
const cwd = args[args.indexOf('-C') + 1];
const read = name => fs.readFileSync(path.join(cwd, name), 'utf8');
const prompt = fs.readFileSync(0, 'utf8');
const emit = event => console.log(JSON.stringify(event));
emit({ type: 'thread.started', thread_id: randomUUID() });
const report = { outcome: 'completed', summary: '', evidence: [], remaining: [] };
if (prompt.includes('REVIEW_BOTH')) {
  assert.equal(args[args.indexOf('--sandbox') + 1], 'read-only');
  assert.ok(read('name.cjs').includes('trim()'));
  assert.ok(read('greet.cjs').includes("require('./name.cjs')"));
  report.summary = 'Review complete';
  report.evidence = ['Name trimming and import checked by inspection'];
} else {
  assert.equal(args[args.indexOf('--sandbox') + 1], 'workspace-write');
  const name = prompt.includes('NORMALIZE_NAME');
  const file = name ? 'name.cjs' : 'greet.cjs';
  assert.deepEqual(fs.readdirSync(cwd), [file]);
  const after = name ? "module.exports = value => value.trim() || 'Guest';" :
    "module.exports = value => 'Hello, ' + require('./name.cjs')(value) + '!';";
  report.edits = [{ path: file, before: read(file), after }];
  report.summary = 'Patch for ' + file;
  report.evidence = ['Matched original file in scoped copy'];
}
emit({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(report) } });
emit({ type: 'turn.completed' });
