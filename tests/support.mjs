import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { support } from '../lib/support.mjs';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-support-'));
const hour = 3600000;
let now = 1e12,
  calls = 0,
  mode = 200;
const create = () =>
  support(home, 'Amano-Tooko/dsh-quest', 'test', {
    clock: () => now,
    request: async (url, init) => {
      assert.equal(url, 'https://api.github.com/repos/Amano-Tooko/dsh-quest');
      assert.equal(init.credentials, 'omit');
      assert.deepEqual(Object.keys(init.headers).sort(), ['accept', 'user-agent']);
      calls++;
      if (mode === 0) throw Error('offline');
      return new Response(JSON.stringify({ stargazers_count: 42 }), { status: mode });
    },
  });
try {
  const a = create();
  a.visit();
  a.visit();
  assert.equal(calls, 0);
  const done = { total: 2, done: 2, planCompletions: 1 };
  assert.equal(a.action('open', done).prompt, null);
  assert.equal(a.action('open', { completed: 20, failed: 1 }).prompt, null);
  assert.equal(a.action('open', { completed: 19 }).prompt, null);
  assert.ok(a.action('open', done).prompt);
  a.action('rate5');
  a.action('later');
  now += 29 * 24 * hour;
  const b = create();
  assert.equal(b.action('info').rating, 5);
  assert.equal(b.action('open', done).prompt, null);
  now += 24 * hour;
  assert.ok(b.action('open', { completed: 2, successes: 20 }).prompt);
  b.action('later');
  now += 31 * 24 * hour;
  assert.equal(create().action('open', done).prompt, null);
  assert.deepEqual(await Promise.all([b.stars(), b.stars()]), [42, 42]);
  now += 5 * hour;
  assert.equal(await create().stars(), 42);
  assert.equal(calls, 1);
  now += hour;
  mode = 429;
  assert.equal(await b.stars(), 42);
  assert.equal(calls, 2);
  assert.equal(await create().stars(), 42);
  assert.equal(calls, 2);
  now += 2 * hour;
  mode = 0;
  assert.equal(await create().stars(), 42);
  assert.equal(calls, 3);
  fs.unlinkSync(path.join(home, '.support-v1.json'));
  const c = create();
  assert.equal(await c.stars(), undefined);
  c.action('open');
  for (let i = 1; i <= 8; i++) {
    now += 24 * hour;
    c.visit();
    c.visit();
    if (i < 8) assert.equal(c.action('open').prompt, null);
  }
  assert.ok(c.action('open').prompt);
  c.action('never');
  now += 60 * 24 * hour;
  assert.equal(create().action('open', done).prompt, null);
  console.log(
    'PASS support cache, offline, 429, deduplication, rating, three milestones, failure suppression, 30 days, cap, never',
  );
} finally {
  fs.rmSync(home, { recursive: true });
}
