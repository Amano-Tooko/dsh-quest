// Optional, single-node export for DSH Super Kanban's v1 job-receipts.json.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { nonAcceptanceBucket } from './codex-verification.mjs';

const limit = 256 * 1024;
const validTime = s => typeof s === 'string' && s.length === 24 &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
const id = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/.test(s);
const ref = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:@-]{0,199}$/.test(s);
const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).every(k => keys.includes(k));
const linkKeys = ['taskId', 'taskCreatedAt', 'sessionId'];
const validLink = o => ref(o.taskId) && validTime(o.taskCreatedAt) && ref(o.sessionId);
const states = ['planned', 'running', 'passed', 'failed'];
const short = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

function check(ok, message = 'Invalid receipt file. Existing data left untouched.') {
  if (!ok) throw new Error(message);
}

// Read the ledger in dispatch order. An exit code, delivery or report alone is not acceptance.
export async function latestRun(ledger, node) {
  const stream = fs.createReadStream(ledger, { encoding: 'utf8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let run;
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      let e;
      try { e = JSON.parse(line); } catch { throw new Error('Unreadable ledger line. Retry after the writer finishes.'); }
      check(e && typeof e.t === 'string', 'Invalid ledger event.');
      const planned = (e.t === 'plan.created' || e.t === 'plan.reloaded') &&
        Array.isArray(e.nodes) && e.nodes.includes(node);
      if (!planned && e.node !== node) continue;
      check(validTime(e.at), 'Invalid event timestamp.');
      if (planned || e.t === 'node.preflight-failed' || e.t === 'node.dispatched') {
        const dispatched = e.t === 'node.dispatched';
        if (dispatched) check(typeof e.jobId === 'string' && e.jobId, 'Dispatch without job ID.');
        run = { job: dispatched ? e.jobId : null, start: e.at, at: e.at,
          status: planned ? 'planned' : dispatched ? 'running' : 'failed', worker: !!e.codexWorker };
        continue;
      }
      if (!run) continue;
      if (e.t === 'node.frozen' || e.t === 'node.skipped' || e.t === 'node.interrupted') {
        if (e.at >= run.at && (!e.jobId || e.jobId === run.job)) { run.status = null; run.at = e.at; }
        continue;
      }
      if ((e.t === 'node.ready' || e.t === 'node.unfrozen') && !run.job && e.at >= run.at) {
        run.status = 'planned';
        run.at = e.at;
        continue;
      }
      if (!run.job || e.jobId !== run.job || e.at < run.at) continue;
      let status;
      if (e.t === 'node.failed' || e.t === 'node.timeout') status = 'failed';
      else if (e.t === 'node.completed') {
        status = e.verdict === 'ok' && !nonAcceptanceBucket(e.verdict, e.verificationState) &&
          (e.verificationState === 'passed' || (!run.worker && e.verificationState === undefined)) ? 'passed' : null;
      } else if (e.t === 'node.cancelled' || e.t === 'node.rejudged') status = null;
      else continue;
      if (run.at === e.at && ['failed', 'passed'].includes(run.status) && status !== run.status) run.conflict = e.at;
      if (run.conflict === e.at) status = null;
      run.status = status;
      run.at = e.at;
    }
  } finally { stream.destroy(); }
  check(run, 'No matching plan or dispatch in this ledger.');
  return run;
}

function regular(file, max) {
  const st = fs.lstatSync(file, { throwIfNoEntry: false });
  if (st) check(st.isFile() && st.nlink === 1 && st.size <= max, 'Expected a regular file with one link within the size limit.');
  return st;
}

export function readJson(file, max = limit) {
  check(regular(file, max), 'File not found.');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const st = fs.fstatSync(fd);
    check(st.isFile() && st.nlink === 1 && st.size <= max);
    try { return JSON.parse(fs.readFileSync(fd, 'utf8').replace(/^\uFEFF/, '')); }
    catch { throw new Error('Invalid JSON. Existing data left untouched.'); }
  } finally { fs.closeSync(fd); }
}

function validate(data) {
  check(only(data, ['version', 'jobs']) && data.version === 1 &&
    Array.isArray(data.jobs) && data.jobs.length <= 256);
  const seen = new Set();
  for (const j of data.jobs) {
    check(only(j, [...linkKeys, 'nodeId', 'runId', 'updatedAt', 'receipts']) &&
      validLink(j) && id(j.nodeId) && id(j.runId) && validTime(j.updatedAt));
    const key = JSON.stringify([...linkKeys.map(k => j[k]), j.nodeId]);
    check(!seen.has(key));
    seen.add(key);
    if (j.receipts === undefined) continue;
    check(Array.isArray(j.receipts) && j.receipts.length <= 32);
    for (const r of j.receipts) check(only(r, ['runId', 'status', 'updatedAt']) &&
      id(r.runId) && states.includes(r.status) && validTime(r.updatedAt));
  }
}

export async function exportReceipt({ ledger, node, alias, link, dir }) {
  check(only(link, linkKeys) && validLink(link), 'Use the three fields copied from the task drawer.');
  check(id(alias) && typeof node === 'string' && node.trim(), 'Use a non-sensitive node alias (1–48 ASCII characters).');
  check(fs.lstatSync(dir).isDirectory(), 'Use an existing board storage directory.');
  check(regular(ledger, Infinity), 'Ledger not found.');
  const file = path.join(dir, 'job-receipts.json');
  const lock = file + '.lock';
  const tmp = file + '.' + randomUUID() + '.tmp';
  // Acquire before inspecting the source, so a delayed export cannot publish a cached snapshot.
  const lease = fs.openSync(lock, 'wx', 0o600);
  try {
    const run = await latestRun(ledger, node);
    const data = regular(file, limit) ? readJson(file) : { version: 1, jobs: [] };
    validate(data);
    const index = data.jobs.findIndex(j => j.nodeId === alias && linkKeys.every(k => j[k] === link[k]));
    const old = data.jobs[index];
    const owner = 'q-' + short([fs.realpathSync(ledger), node, ...linkKeys.map(k => link[k])]) + '-';
    const runId = owner + short([run.start, run.job]);
    if (old) {
      check(old.runId.startsWith(owner), 'Alias already used by another source. Choose a different alias.');
      check(run.start > old.updatedAt || (run.start === old.updatedAt && runId === old.runId),
        'Older or ambiguous run refused.');
      if (runId === old.runId) {
        const active = (old.receipts || []).filter(r => r.runId === runId);
        check(!active.some(r => r.updatedAt > run.at), 'Older snapshot refused.');
        if (active.some(r => r.updatedAt === run.at && r.status !== run.status &&
            (r.status === 'passed' || r.status === 'failed'))) run.status = null;
      }
    }
    const row = { ...link, nodeId: alias, runId, updatedAt: run.start,
      receipts: run.status ? [{ runId, status: run.status, updatedAt: run.at }] : [] };
    if (index === -1) data.jobs.push(row);
    else data.jobs[index] = row;
    validate(data);
    const bytes = Buffer.from(JSON.stringify(data) + '\n');
    check(bytes.length <= limit, 'Receipt file would exceed 256 KiB.');
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, file);
    } catch (err) { fs.unlinkSync(tmp); throw err; }
    return { nodeId: alias, runId, status: run.status || 'unknown' };
  } finally {
    fs.closeSync(lease);
    fs.unlinkSync(lock);
  }
}
