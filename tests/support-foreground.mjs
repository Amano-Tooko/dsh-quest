import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startSandbox } from './lib.mjs';

const sb = await startSandbox({ name: 'support-visible-' + process.pid, port: 32928,
  extraConfig: { updateCheck: false } });
try {
  const dir = path.join(sb.home, 'bench');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'plan.md'), 'workspace: bench\n');
  const file = path.join(sb.home, '.support-v1.json');
  // Seed yesterday as if the tray had already been running before midnight.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const saved = JSON.stringify({ day: yesterday.toDateString(), days: 3, rating: 4 });
  fs.writeFileSync(file, saved);
  const get = async (suffix) => {
    const r = await sb.api('GET', '/api/workbench?ws=bench' + suffix);
    assert.equal(r.status, 200);
    return r.json;
  };
  const {version} = await get('&tray=1');
  assert.ok(version);
  const since = '&since=' + encodeURIComponent(version);
  await get('&tray=1' + since);
  await get('&preview=0&tray=1' + since);
  await get('&revision=1&preview=1');
  await get('');
  assert.equal(fs.readFileSync(file, 'utf8'), saved);
  await get('&tray=1&preview=1' + since);
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const today = { day: new Date().toDateString(), days: 4, rating: 4 };
  assert.deepEqual(read(), today);
  await get('&preview=1' + since);
  await get('&tray=1&preview=1' + since);
  assert.deepEqual(read(), today);
  console.log('PASS first visible incremental tray request after midnight, same-day web deduplication, hidden probes');
} finally { sb.stop(); }
