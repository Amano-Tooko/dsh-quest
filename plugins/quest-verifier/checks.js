// Shared by Quest strict success and standalone verification. Keep this
// module pure so both tarballs can ship the same rules without dependencies.
const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
export function finite(s) {
  if (!number.test(s)) return;
  const value = Number(s);
  if (!Number.isFinite(value) || (value === 0 && /[1-9]/.test(s.split(/[eE]/)[0]))) return;
  return value;
}

const compare = new Map([
  ['<', (x,y) => x < y], ['<=', (x,y) => x <= y],
  ['>', (x,y) => x > y], ['>=', (x,y) => x >= y],
]);

export function compareMetric(value, op, threshold) {
  return compare.get(op)?.(value, threshold) === true;
}

export function parseMetric(s) {
  if (typeof s !== 'string' || s.length > 80 || /[\r\n]/.test(s)) return;
  const match = /^([a-z_][\w.]{0,30})[ \t]*(<=?|>=?)[ \t]*(\S+)$/i.exec(s);
  if (!match) return;
  const value = finite(match[3]);
  if (value !== undefined) return { key:match[1].toLowerCase(), op:match[2], value };
}

export function strictSamples(text, claims) {
  const samples = new Map(claims.map(c => [c.key ?? c.metric.toLowerCase(), undefined]));
  if (!samples.size) return samples;
  // Peek at the value so "INFO: loss=..." cannot swallow the inner key.
  // Leave ':' available as a boundary even without a space. Bound the
  // lookahead so a long chain of labels cannot cause quadratic scanning.
  const assignment = /(?:^|[\s,;|([{:])([a-z_][\w.]{0,30})[ \t]*(?=[:=][ \t]*([^\s,;|)\]}]{0,81})(,\d)?)/gi;
  for (const match of text.matchAll(assignment)) {
    const key = match[1].toLowerCase();
    if (samples.has(key)) samples.set(key, match[3] || match[2].length > 80 ? undefined : finite(match[2]));
  }
  return samples;
}

export function metricChecks(text, claims) {
  const samples = strictSamples(text, claims);
  return claims.map(({key, op, value}) => {
    const got = samples.get(key);
    if (got === undefined) return ['skipped', 'Metric missing or invalid'];
    return compareMetric(got, op, value)
      ? ['passed', 'Last sample meets threshold']
      : ['failed', 'Last sample outside threshold'];
  });
}

// Deliberately narrow subset of node --test --test-reporter=tap. Never
// treat a green-looking summary, partial stream or skipped test as a pass.
export function testCheck(text, expected) {
  const unknown = ['skipped', 'Need complete flat Node TAP with every test run'];
  const lines = text.replaceAll('\r\n', '\n').trimEnd().split('\n');
  if (lines[0] !== 'TAP version 13') return unknown;
  if (lines.some(line => /^(?:not ok\b|Bail out!|# fail [1-9])/.test(line)))
    return ['failed', 'Test failure or bailout'];
  if (!/^# duration_ms \d+(?:\.\d+)?$/.test(lines.pop())) return unknown;
  const end = lines.slice(-8);
  const n = Number(/^1\.\.([1-9]\d{0,4})$/.exec(end[0])?.[1]);
  if (!n || end[1] !== '# tests '+n || end[2] !== '# suites 0' || end[3] !== '# pass '+n ||
      end[4] !== '# fail 0' || end[5] !== '# cancelled 0' || end[6] !== '# skipped 0' ||
      end[7] !== '# todo 0') return unknown;
  const seen = new Set();
  let title;
  for (const line of lines.slice(1, -8)) {
    if (line.startsWith('# Subtest: ')) {
      if (title !== undefined) return unknown;
      title = line.slice('# Subtest: '.length);
    } else if (line.startsWith('ok ')) {
      if (!title || seen.has(title) || line !== 'ok '+(seen.size+1)+' - '+title ||
          /#\s*(?:skip|todo)\b/i.test(line)) return unknown;
      seen.add(title);
      title = undefined;
    } else if (!line.startsWith('# ') && !line.startsWith('  ')) return unknown;
  }
  if (title !== undefined || seen.size !== n) return unknown;
  if (!expected.every(name=>seen.has(name))) return ['skipped', 'Required test not observed'];
  return ['passed', n+' tests passed'];
}
