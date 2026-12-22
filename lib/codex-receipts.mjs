import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';

export const threadIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const outcomes = new Set(['node.completed', 'node.failed', 'node.timeout', 'node.cancelled',
  'node.preflight-failed', 'node.ready', 'node.frozen', 'node.skipped', 'fix.stopped',
  'gate.rejected', 'gate.expired']);
export function validRoute(body) {
  if (body.codexReceipt == null) return true;
  return ['queue', 'resume'].includes(body.codexReceipt) &&
    typeof body.dispatchedBy === 'string' && body.dispatchedBy.startsWith('codex:') &&
    threadIdPattern.test(body.dispatchedBy.slice(6));
}

// Never put model-generated logs, commands, node names or paths in a new user turn.
export function deliverToCodex(batch, config = {}, run = execFile) {
  const { threadId, mode, id } = batch[0];
  const message = '[Quest] 后台任务状态已更新（' + batch.length + ' 条）。请用 quest_receipts 查询 receiptId=' +
    id + ' 所在批次，核对工作区、jobId、判定和修复状态，按原任务授权继续。不要重复派单。';
  const args = ['queue', '--thread', threadId, '--message', message];
  if (mode === 'resume') args.push('--resume');
  // Optional pre-existing local App Server. Never start a daemon or expose a port.
  if (config.remote) {
    if (!/^ws:\/\/127\.0\.0\.1:\d{1,5}$/.test(config.remote)) {
      return Promise.resolve({ status: 'unavailable', reason: 'invalid-local-endpoint' });
    }
    args.push('--remote', config.remote);
  }
  return new Promise(resolve => {
    run(config.executable || 'codex', args, { windowsHide: true, shell: false, timeout: 30000, maxBuffer: 65536 },
      (err, stdout, stderr) => {
        // A timeout or lost process response may follow acceptance. Never blindly resend.
        if (err) return resolve({ status: ['ENOENT', 'EACCES'].includes(err.code) ? 'unavailable' : 'uncertain',
          reason: err.code === 'ENOENT' ? 'cli-not-found' : 'cli-error' });
        const result = String(stdout).match(/Queued message (\S+) for thread ([\da-f-]+)/i);
        if (!result || result[2].toLowerCase() !== threadId.toLowerCase()) {
          return resolve({ status: 'uncertain', reason: 'missing-ack' });
        }
        const warning = /could not resume|failed to resume/i.test(stderr);
        resolve({ status: 'queued', queueId: result[1],
          resume: mode !== 'resume' ? 'not-requested' : warning ? 'failed' : 'requested' });
      });
  });
}

// The ledger is the outbox. Rebuild pending work from dispatch + terminal events,
// never replay a submitted batch when the CLI acknowledgement was lost.
export function createCodexReceipts({ append, deliver = deliverToCodex, config = {}, log = console.warn }) {
  const all = new Map();
  const routes = new Map();
  const byJob = new Map();
  const timers = new Map();
  const key = (ws, node) => JSON.stringify([ws, node]);
  const group = item => JSON.stringify([item.wsKey, item.threadId, item.mode, item.batchId]);
  const batchMs = Math.min(60000, Math.max(50, Number(config.batchMs) || 3000));

  function record(items, update) {
    append(items[0].wsKey, { t: 'notify.codex', ids: items.map(i => i.id), ...update });
  }
  async function flush(bucket) {
    timers.delete(bucket);
    const batch = [...all.values()].filter(i => i.status === 'pending' && group(i) === bucket);
    if (!batch.length || config.enabled === false) return;
    record(batch, { status: 'sending', batchId: batch[0].id });
    let result;
    try { result = await deliver(batch, config); }
    catch { result = { status: 'uncertain', reason: 'adapter-error' }; }
    if (result.status === 'unavailable' && batch[0].attempt < 3) {
      record(batch, { status: 'pending', reason: result.reason });
      schedule(batch[0], batch[0].attempt * 15000);
    } else record(batch, result);
  }
  function schedule(item, delay = batchMs) {
    const bucket = group(item);
    if (config.enabled === false) return;
    if (!timers.has(bucket)) timers.set(bucket, setTimeout(() => {
      flush(bucket).catch(err => log('Codex receipt persistence failed', err.message));
    }, delay).unref());
  }

  function observe(wsKey, event, replay = false) {
    if (!event) return;
    const { t, node, at } = event;
    if (t === 'notify.codex') {
      for (const id of event.ids) {
        const item = all.get(id);
        if (!item || item.wsKey !== wsKey) continue;
        if (event.status === 'sending') item.attempt++;
        item.status = event.status;
        item.batchId = event.batchId || item.batchId;
        item.reason = event.reason;
        item.queueId = event.queueId;
        item.resume = event.resume;
      }
      return;
    }
    if (!node) return;
    if (!outcomes.has(t) && !['node.dispatched', 'gate.pending', 'quick.dispatched'].includes(t)) return;
    const k = key(wsKey, node);
    if (['node.dispatched', 'gate.pending', 'quick.dispatched', 'node.preflight-failed'].includes(t)) {
      if (t !== 'node.preflight-failed' || event.dispatchedBy) {
        routes.delete(k);
        if (event.codexReceipt && validRoute(event) && !event.quiet) {
          routes.set(k, { threadId: event.dispatchedBy.slice(6), mode: event.codexReceipt,
            jobId: event.jobId, gateId: event.gateId, requestId: event.requestId });
        }
      }
    }
    if (!outcomes.has(t)) return;
    const route = ['node.ready', 'node.frozen', 'node.skipped'].includes(t)
      ? (event.codexReceipt && validRoute(event) && !event.quiet
        ? { threadId: event.dispatchedBy.slice(6), mode: event.codexReceipt } : null)
      : routes.get(k);
    if (!route || (route.finished && t !== 'fix.stopped')) return;
    route.finished = true;
    const id = createHash('sha256').update(JSON.stringify([wsKey, node, route.jobId, at, t])).digest('hex').slice(0, 32);
    if (all.has(id)) return;
    const item = { id, wsKey, node, at, event: t, jobId: route.jobId, gateId: route.gateId,
      requestId: route.requestId, threadId: route.threadId, mode: route.mode,
      status: 'pending', attempt: 0 };
    all.set(id, item);
    if (item.jobId) byJob.set(key(wsKey, item.jobId), item);
    if (!replay) schedule(item);
  }
  function recover() {
    for (const item of all.values()) {
      if (item.status === 'sending') {
        item.status = 'uncertain';
        item.reason = 'interrupted-during-send';
      } else if (item.status === 'pending') schedule(item);
    }
  }
  function list(threadId, receiptId, wsKey) {
    const entry = receiptId && all.get(receiptId);
    if (receiptId && entry?.threadId !== threadId) return [];
    const result = [...all.values()].filter(i => i.threadId === threadId && (!wsKey || i.wsKey === wsKey) &&
      (!receiptId || i.id === receiptId || (entry.batchId && entry.batchId === i.batchId)));
    return receiptId ? result : result.slice(-25).reverse();
  }
  function delivery(wsKey, jobId) {
    const item = jobId && byJob.get(key(wsKey, jobId));
    if (!item) return;
    const { id, status, reason, resume, attempt } = item;
    return { receiptId: id, status, reason, resume, attempt };
  }
  return { observe, recover, list, delivery };
}
