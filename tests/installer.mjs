import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'Quest 中文 '));
process.env.QUEST_INSTALL_ROOT = tmp;
const { install, components, run, fallback, mirrors } = await import('../install/engine.mjs');
const c = components().find((c) => c.id === 'cae');
const legacy = path.join(tmp, c.name);
fs.mkdirSync(legacy);
const keep = path.join(legacy, 'keep.txt');
fs.writeFileSync(keep, 'keep');
try {
  const tray = components().find((x) => x.id === 'quest-tray');
  const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
  assert.ok(Object.values(tray.links).length >= 2);
  for (const link of Object.values(tray.links)) {
    assert.ok(link.startsWith('https://github.com/Amano-Tooko/dsh-quest/releases/'));
    if (version.includes('-')) assert.ok(!link.includes(version) && !link.includes('/v' + version.split('-')[0]));
  }
  const seen = [];
  await fallback(
    async (url) => {
      seen.push(url);
      if (seen.length < 3) throw Error('network failure');
    },
    () => {},
  );
  assert.deepEqual(seen, mirrors);
  assert.equal(new Set(seen).size, 3);
  await assert.rejects(run('missing-quest-executable-0131', []), /无法启动/);
  await assert.rejects(
    install(c, [], {}, () => {}),
    /Python/,
  );
  await assert.rejects(
    install(c, ['foreign'], {}, () => {}),
    /未知/,
  );
  const base = path.join(tmp, '.quest-cae-v1');
  fs.mkdirSync(base);
  const sub = path.join(base, 'env-abc123');
  fs.mkdirSync(sub);
  const manifest = path.join(base, 'current.json');
  const write = (dir) =>
    fs.writeFileSync(manifest, JSON.stringify({ id: 'cae', version: '0.5.0', extras: [], dir }));
  write('../../cae-lanes');
  assert.equal(components().find((x) => x.id === c.id).kind, 'blocked');
  write('env-abc123');
  const before = fs.readFileSync(manifest);
  // Synthetic Python executable, version probe succeeds, environment creation fails.
  let attempts = 0;
  const fake = async (cmd, args) => {
    if (args.includes('-c')) return '313';
    if (args.includes('venv')) {
      fs.writeFileSync(path.join(args.at(-1), 'partial'), 'temp');
      return;
    }
    attempts++;
    throw Error('offline');
  };
  await assert.rejects(
    install(c, [], { cmd: 'python' }, () => {}, fake),
    /offline/,
  );
  assert.equal(attempts, 3);
  assert.deepEqual(fs.readFileSync(manifest), before);
  assert.deepEqual(fs.readdirSync(base).sort(), ['current.json', 'env-abc123']);
  assert.equal(fs.readFileSync(keep, 'utf8'), 'keep');
  console.log('PASS installer paths, mirrors, missing commands, invalid options, existing files and records');
} finally {
  fs.rmSync(tmp, { recursive: true });
}
