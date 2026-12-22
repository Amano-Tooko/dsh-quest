import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { threadIdPattern, validRoute } from './codex-receipts.mjs';
import { personas, childRoles } from './codex-governance.mjs';

// A single independent CLI turn. Only the server config can select an executable.
// No shell, user-supplied flags, inherited Quest identity or raw JSONL in task logs.
export function runCodexWorker({ ws, wsKey, dir, body, config, append, activeJobs, kill, reply }) {
  const { requestId, dispatchedBy, codexReceipt, title, handoff, sandbox = 'read-only', deadlineMinutes = 30 } = body;
  const invalid = error => reply(400, { ok: false, error });
  const role = body.role ?? 'worker';
  if (!childRoles.includes(role)) return invalid('invalid-worker-role');
  if (sandbox !== 'read-only' && !['worker', 'fixer'].includes(role)) return invalid('role-read-only');
  if (!validRoute(body) || typeof dispatchedBy !== 'string' || !dispatchedBy.startsWith('codex:') ||
      !threadIdPattern.test(dispatchedBy.slice(6))) return invalid('invalid-codex-parent');
  if (typeof title !== 'string' || !title.trim() || title.length > 100 ||
      typeof handoff !== 'string' || !handoff.trim() || handoff.length > 16000) return invalid('invalid-codex-handoff');
  if (!Number.isInteger(deadlineMinutes) || deadlineMinutes < 1 || deadlineMinutes > 240) return invalid('invalid-deadline');
  if (!['read-only', 'workspace-write'].includes(sandbox)) return invalid('invalid-sandbox');
  if (sandbox === 'workspace-write' && config.allowWrite !== true) return invalid('codex-worker-write-disabled');
  if (!fs.statSync(ws, { throwIfNoEntry: false })?.isDirectory() || /[\r\n]/.test(ws)) return invalid('invalid-workspace');
  const plan = path.join(dir, 'plan.md');
  if (!fs.existsSync(plan)) fs.writeFileSync(plan, 'workspace: ' + ws + '\n', { flag: 'wx' });

  const jobId = randomUUID(), node = 'codex-' + jobId;
  const key = wsKey + '|' + node;
  const started = Date.now(), logTs = new Date(started).toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, 'logs', node + '-' + logTs + '.log');
  const args = ['exec', '--json', '--no-subagents', '--ignore-user-config', '--sandbox', sandbox, '-C', ws, '-'];
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (/^(QUEST_|DSH_|CODEX_THREAD_ID$)/i.test(name)) delete env[name];
  const command = config.command ?? ['codex'];
  if (!Array.isArray(command) || !command[0] || command.some(arg => typeof arg !== 'string')) return invalid('invalid-codex-command');
  const [exe, ...prefix] = command;
  // Keep executable lookup outside the submitted workspace. CLI -C selects the worker root.
  const child = spawn(exe, [...prefix, ...args], { env, windowsHide: true, shell: false, stdio: 'pipe' });
  const job = { child, timers: [], cancelledByHuman: null };
  activeJobs.set(key, job);
  const emit = (t, fields = {}) => append(wsKey, { t, node, ...fields });
  let pending = '', workerThreadId, report = '', failed, completed = false, timedOut = false;
  const stop = () => {
    if (child.pid && child.exitCode === null && child.signalCode === null) kill(job, child.pid);
  };
  job.timers.push(setTimeout(() => { timedOut = true; stop(); }, deadlineMinutes * 60000));
  function event(line) {
    if (!line.trim() || failed) return;
    let e;
    try { e = JSON.parse(line); } catch { failed = 'invalid-jsonl'; return; }
    if (e?.type === 'thread.started') {
      if (typeof e.thread_id !== 'string' || !threadIdPattern.test(e.thread_id) ||
          ('codex:' + e.thread_id).toLowerCase() === dispatchedBy.toLowerCase() || workerThreadId) {
        failed = 'invalid-worker-thread';
        stop();
        return;
      }
      workerThreadId = e.thread_id;
      emit('codex.started', { workerThreadId, role, parent: dispatchedBy, jobId });
    }
    if (e?.type === 'item.completed' && e.item?.type === 'agent_message' && typeof e.item.text === 'string') {
      report = e.item.text.trim().slice(0, 32000);
    }
    if (e?.type === 'turn.completed') completed = true;
    if (e?.type === 'turn.failed') failed = 'turn-failed';
  }
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    if (failed) return;
    const lines = (pending + chunk).split('\n');
    pending = lines.pop();
    if (pending.length > 4 * 1024 * 1024) { failed = 'oversized-event'; stop(); return; }
    for (const line of lines) event(line);
  });
  child.stderr.resume();
  child.on('error', err => { failed = err.code === 'ENOENT' ? 'cli-not-found' : 'cli-start-failed'; });
  child.stdin.on('error', () => { failed ||= 'stdin-failed'; });
  child.on('close', code => {
    clearTimeout(job.timers[0]);
    activeJobs.delete(key);
    if (pending) event(pending);
    emit('node.exited', { code, runSec: Math.round((Date.now() - started) / 1000) });
    if (job.cancelledByHuman) return emit('node.cancelled', { reason: job.cancelledByHuman });
    if (timedOut) return emit('node.timeout');
    if (!failed && (code !== 0 || !workerThreadId || !completed || !report)) failed = code !== 0 ? 'cli-exit' : 'incomplete-turn';
    try { fs.writeFileSync(file, failed || report, { mode: 0o600 }); }
    catch { failed = 'report-write-failed'; }
    if (!failed) emit('worker.reported', { summary: report.slice(0, 1000) });
    emit('node.judged', { verdict: failed ? 'failed' : 'ok', via: 'codex-turn', detail: failed || '工人已交回报告，产物需另行验收' });
    emit(failed ? 'node.failed' : 'node.completed');
  });
  emit('node.dispatched', { jobId, pid: child.pid, logTs, requestId, dispatchedBy, codexReceipt,
    codexWorker: true, sandbox, title, role });
  child.stdin.end('你是独立的 Codex 工人。仅处理本次交接，不再派单或发送通知。最终简报列出结果、验证证据和未完成项。\n' +
    personas[role] + '\n' + title + '\n' + handoff + '\n');
  return reply(200, { ok: true, target: 'codex', nodeId: node, jobId, sandbox, role, dispatchedBy });
}
