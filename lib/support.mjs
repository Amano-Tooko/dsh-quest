import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const prompt = 'Quest 帮你节省了一些时间吗？如果喜欢这个项目，欢迎在 GitHub 上点一颗 Star。';
const hour = 3600000;
export function support(home, repo, version, { clock = Date.now, request = fetch } = {}) {
  const file = path.join(home, '.support-v1.json');
  let state, flight;
  function read() {
    if (state) return state;
    try {
      state = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      state = {};
    }
    return state;
  }
  function save(delta) {
    const next = { ...read(), ...delta },
      tmp = file + '.' + randomUUID();
    fs.writeFileSync(tmp, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
    state = next;
  }
  async function stars() {
    const s = read(),
      now = clock();
    if (flight) return flight;
    if ((s.checked && now - s.checked < 6 * hour) || s.retry > now) return s.stars;
    flight = (async () => {
      try {
        const r = await request('https://api.github.com/repos/' + repo, {
          headers: { 'user-agent': 'dsh-quest', accept: 'application/vnd.github+json' },
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(4500),
        });
        if (!r.ok) throw Error('unavailable');
        const n = (await r.json()).stargazers_count;
        if (!Number.isSafeInteger(n) || n < 0) throw Error('invalid');
        save({ stars: n, checked: now, retry: 0 });
      } catch {
        save({ retry: now + hour });
      }
      return read().stars;
    })();
    try {
      return await flight;
    } finally {
      flight = null;
    }
  }
  function action(op, snapshot = {}) {
    const s = read(),
      now = clock();
    let show = false;
    if (op === 'open') {
      const { failed, completed, successes, total, done, planCompletions } = snapshot;
      const eligible =
        !failed &&
        ((successes ?? completed) >= 20 ||
          (total >= 2 && done === total && planCompletions > 0) ||
          s.days >= 8);
      show = !!(
        eligible &&
        s.opened &&
        !s.never &&
        (s.shown || 0) < 2 &&
        (!s.shown || (s.later && s.later <= now))
      );
      if (show) save({ shown: (s.shown || 0) + 1, later: null });
      else if (!s.opened) save({ opened: true });
    } else if (op === 'later' && !s.never && s.shown) save({ later: now + 30 * 24 * hour });
    else if (op === 'never') save({ never: true });
    else if (/^rate[1-5]$/.test(op)) save({ rating: Number(op.at(-1)) });
    else if (op !== 'info') throw Error('invalid support action');
    const { rating, stars } = read();
    return { version, rating, stars, prompt: show ? prompt : null };
  }
  // Count distinct local usage days on actual foreground views only.
  let last = '';
  function visit() {
    const day = new Date(clock()).toDateString();
    if (last === day) return;
    last = day;
    try {
      const s = read();
      if ((s.days || 0) < 8 && !s.never && s.day !== day) save({ day, days: (s.days || 0) + 1 });
    } catch {} // Support preferences must never interrupt a task.
  }
  return { action, stars, visit };
}
