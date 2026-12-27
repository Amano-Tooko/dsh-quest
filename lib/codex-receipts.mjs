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

const starting = new Map();
async function ensureDaemon(exe, options, run) {
  if (starting.has(exe)) return starting.get(exe);
  const attempt = new Promise(resolve => {
    run(exe, ['app-server','daemon','start'], options, (err, stdout, stderr) => {
      if (!err) return resolve();
      // Never persist raw CLI output. It can include user paths and account information.
      resolve(/no complete local package/i.test(stderr) ? 'daemon-package-missing' : 'daemon-start-failed');
    });
  }).catch(() => 'daemon-start-failed');
  starting.set(exe, attempt);
  try { return await attempt; }
  finally { starting.delete(exe); }
}

// Never put model-generated logs, commands, node names or paths in a new user turn.
export async function deliverToCodex(batch, config = {}, run = execFile) {
  const { threadId, mode, id } = batch[0];
  const message = '[Quest] 后台任务状态已更新（' + batch.length + ' 条）。请用 quest_receipts 查询 receiptId=' +
    id + ' 所在批次，核对工作区、jobId、判定和修复状态，按原任务授权继续。整批只汇总一次，突出异常和待办，不要重复派单。';
  const args = ['queue', '--thread', threadId, '--message', message];
  if (mode === 'resume') args.push('--resume');
  // An explicit remote always takes precedence over local startup.
  if (config.remote) {
    if (!/^ws:\/\/127\.0\.0\.1:\d{1,5}$/.test(config.remote)) {
      return Promise.resolve({ status: 'unavailable', reason: 'invalid-local-endpoint' });
    }
    args.push('--remote', config.remote);
  }
  const exe = config.executable || 'codex';
  const options = { windowsHide: true, shell: false, timeout: 30000, maxBuffer: 65536 };
  // Only an operator can enable this. CLI start is idempotent and uses the local
  // control socket. A startup error must never prevent queueing or cause a resend.
  let startupError;
  if (mode === 'resume' && !config.remote && config.autoStartDaemon === true) {
    startupError = await ensureDaemon(exe, options, run);
  }
  return new Promise(resolve => {
    run(exe, args, options,
      (err, stdout, stderr) => {
        // A timeout or lost process response may follow acceptance. Never blindly resend.
        if (err) return resolve({ status: ['ENOENT', 'EACCES'].includes(err.code) ? 'unavailable' : 'uncertain',
          reason: err.code === 'ENOENT' ? 'cli-not-found' : 'cli-error' });
        const result = String(stdout).match(/Queued message (\S+) for thread ([\da-f-]+)/i);
        if (!result || result[2].toLowerCase() !== threadId.toLowerCase()) {
          return resolve({ status: 'uncertain', reason: 'missing-ack' });
        }
        const warning = mode === 'resume' && /could not resume|failed to resume/i.test(stderr);
        // A second writer must not take over an open desktop thread.
        const owned = warning && /already has an active writer/i.test(stderr);
        const reason = owned ? 'active-writer' : startupError ||
          (/failed to connect|connection refused|app-server-control\.sock/i.test(stderr) ? 'daemon-unreachable' : 'resume-warning');
        resolve({ status: 'queued', queueId: result[1],
          ...(warning ? { reason } : {}),
          resume: mode !== 'resume' ? 'not-requested' : owned ? 'owner-active' : warning ? 'failed' : 'requested' });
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
  const plans = new Map();
  // Once attempted, the original batch is immutable, including on replay.
  const group = item => JSON.stringify([item.wsKey, item.threadId, item.mode,
    item.batchId ? ['retry', item.batchId] : item.planId]);
  const quietMs = Math.min(600000, Math.max(50, Number(config.planQuietMs ?? config.batchMs) || 10000));
  const quickMs = Math.min(600000, Math.max(50, Number(config.quickBatchMs ?? config.batchMs) || 90000));
  const maxMs = Math.min(86400000, Math.max(50, Number(config.maxBatchMs) || 1800000));
  const batchMs = Math.min(60000, Math.max(50, Number(config.batchMs) || 3000));

  function record(items, update) {
    append(items[0].wsKey, { t: 'notify.codex', ids: items.map(i => i.id), ...update });
  }
  async function flush(bucket, window) {
    // An automatic successor may have started during the quiet period.
    // Its outcome will re-arm this window. Never wait for undeployed drafts.
    if (window.planId && !window.urgent && Date.now() < window.limit) {
      for (const route of routes.values()) {
        if (route.running && !route.finished && group(route) === bucket) {
          return arm(bucket, window, window.limit);
        }
      }
    }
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
  function arm(bucket, window, deadline) {
    clearTimeout(window.timer);
    window.timer = setTimeout(() => {
      flush(bucket, window).catch(err => log('Codex receipt persistence failed', err.message));
    }, Math.max(0, deadline - Date.now())).unref();
    timers.set(bucket, window);
  }
  function schedule(item, delay = batchMs) {
    if (config.enabled === false) return;
    const bucket = group(item);
    const current = timers.get(bucket);
    if (item.batchId) {
      if (!current) arm(bucket, {}, Date.now() + delay);
      return;
    }
    // Ledger time keeps a restart from extending a pending batch indefinitely.
    const at = Math.min(Date.now(), Date.parse(item.at) || Date.now());
    const window = current || { planId: item.planId, limit: at + maxMs, first: at };
    if (!['node.completed', 'node.skipped'].includes(item.event)) {
      window.urgent ??= at + batchMs;
    }
    const deadline = window.urgent ?? (item.planId ? at + quietMs : window.first + quickMs);
    arm(bucket, window, Math.min(window.limit, deadline));
  }

  function observe(wsKey, event, replay = false) {
    if (!event) return;
    const { t, node, at } = event;
    if (t === 'notify.codex') {
      for (const id of event.ids) {
        const item = all.get(id);
        if (!item || item.wsKey !== wsKey) continue;
        if (event.fetchedAt) {
          item.fetchedAt = event.fetchedAt;
          continue;
        }
        if (event.status === 'sending') item.attempt++;
        item.status = event.status;
        item.batchId = event.batchId || item.batchId;
        item.reason = event.reason;
        item.queueId = event.queueId;
        item.resume = event.resume;
      }
      return;
    }
    if (t === 'plan.reloaded' || (t === 'plan.created' && !event.quick &&
        !(event.nodes?.length === 1 && event.nodes[0]?.startsWith('quick-') && !event.planId))) {
      plans.set(wsKey, { id: event.planId || at, nodes: new Set(event.nodes || []) });
      return;
    }
    if (!node) return;
    if (!outcomes.has(t) && !['node.dispatched', 'gate.pending', 'quick.dispatched'].includes(t)) return;
    const k = key(wsKey, node);
    const plan = plans.get(wsKey);
    const planId = plan?.nodes.has(node) ? plan.id : undefined;
    if (['node.dispatched', 'gate.pending', 'quick.dispatched', 'node.preflight-failed'].includes(t)) {
      if (t !== 'node.preflight-failed' || event.dispatchedBy) {
        routes.delete(k);
        if (event.codexReceipt && validRoute(event) && !event.quiet) {
          routes.set(k, { wsKey, planId, running: t === 'node.dispatched',
            threadId: event.dispatchedBy.slice(6), mode: event.codexReceipt,
            jobId: event.jobId, gateId: event.gateId, requestId: event.requestId });
        }
      }
    }
    if (!outcomes.has(t)) return;
    const route = ['node.ready', 'node.frozen', 'node.skipped'].includes(t)
      ? (event.codexReceipt && validRoute(event) && !event.quiet
        ? { planId, threadId: event.dispatchedBy.slice(6), mode: event.codexReceipt } : null)
      : routes.get(k);
    if (!route || (route.finished && t !== 'fix.stopped')) return;
    // A delayed terminal event must not close another dispatch's route.
    if (event.jobId && route.jobId && event.jobId !== route.jobId) return;
    route.finished = true;
    const id = createHash('sha256').update(JSON.stringify([wsKey, node, route.jobId, at, t])).digest('hex').slice(0, 32);
    if (all.has(id)) return;
    const item = { id, wsKey, node, planId: route.planId, at, event: t, jobId: route.jobId, gateId: route.gateId,
      requestId: route.requestId, threadId: route.threadId, mode: route.mode,
      ...(['strict-unverified','strict-unmet'].includes(event.acceptance)
        ? {acceptance:event.acceptance,verdict:event.verdict} : {}),
      ...(event.verificationState ? {verificationState:event.verificationState,verdict:event.verdict} : {}),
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
  // Explicit lookup by the originating thread is stronger evidence than a CLI
  // acknowledgement. Don't infer a completed turn from a read or a list poll.
  function fetched(threadId, receiptId, wsKey) {
    const items = list(threadId, receiptId, wsKey);
    if (!receiptId || !items.length) return;
    const fresh = items.filter(i => !i.fetchedAt);
    if (fresh.length) record(fresh, { fetchedAt: new Date().toISOString() });
  }
  function delivery(wsKey, jobId) {
    const item = jobId && byJob.get(key(wsKey, jobId));
    if (!item) return;
    const { id, status, reason, resume, attempt, fetchedAt } = item;
    return { receiptId: id, status, reason, resume, attempt, fetchedAt };
  }
  return { observe, recover, list, delivery, fetched };
}
