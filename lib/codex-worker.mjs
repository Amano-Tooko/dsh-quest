import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { threadIdPattern, validRoute } from './codex-receipts.mjs';
import { personas, childRoles } from './codex-governance.mjs';

// Only an exact, canonical root in the service configuration can opt in.
// Never follow a junction substituted for an authorized directory.
export function permitReadOnlyNonGit(ws, sandbox, roots) {
  if (sandbox !== 'read-only' || !Array.isArray(roots) || !path.isAbsolute(ws)) return false;
  const root = path.resolve(ws);
  if (root === path.parse(root).root ||
      !roots.some(p => typeof p === 'string' && path.isAbsolute(p) && path.resolve(p) === root)) return false;
  try { return fs.realpathSync.native(root) === root && fs.statSync(root).isDirectory(); }
  catch { return false; }
}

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
  const skipGit = permitReadOnlyNonGit(ws, sandbox, config.readOnlyNonGitRoots);
  const args = ['exec', '--json', '--no-subagents', '--ignore-user-config',
    ...(skipGit ? ['--skip-git-repo-check'] : []), '--sandbox', sandbox, '-C', skipGit ? path.resolve(ws) : ws, '-'];
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (/^(QUEST_|DSH_|CODEX_THREAD_ID$)/i.test(name)) delete env[name];
  const command = config.command ?? ['codex'];
  if (!Array.isArray(command) || !command[0] || command.some(arg => typeof arg !== 'string')) return invalid('invalid-codex-command');
  const [exe, ...prefix] = command;
  // Keep executable lookup outside the submitted workspace. CLI -C selects the worker root.
  const child = spawn(exe, [...prefix, ...args], { env, windowsHide: true, shell: false, stdio: 'pipe' });
  const job = { child, timers: [], cancelledByHuman: null };
  activeJobs.set(key, job);
  const emit = (t, fields = {}) => append(wsKey, { t, node, jobId, ...fields });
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
  // Keep only a diagnostic category. CLI stderr can include credentials and prompts.
  let tail = '', diagnostic;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => {
    const text = tail + chunk;
    if (/not inside a trusted directory|--skip-git-repo-check was not specified/i.test(text)) diagnostic = 'cli-workspace-untrusted';
    else if (/unexpected argument|unrecognized (?:option|subcommand)/i.test(text)) diagnostic ||= 'cli-unsupported';
    else if (/not logged in|authentication required|please (?:run .{0,12})?login|401 unauthorized/i.test(text)) diagnostic ||= 'cli-login-required';
    tail = text.slice(-128);
  });
  child.on('error', err => { failed = err.code === 'ENOENT' ? 'cli-not-found' : 'cli-start-failed'; });
  child.stdin.on('error', () => { failed ||= 'stdin-failed'; });
  child.on('close', code => {
    clearTimeout(job.timers[0]);
    activeJobs.delete(key);
    if (pending) event(pending);
    emit('node.exited', { code, runSec: Math.round((Date.now() - started) / 1000) });
    if (job.cancelledByHuman) return emit('node.cancelled', { reason: job.cancelledByHuman });
    if (timedOut) return emit('node.timeout');
    if (!failed && (code !== 0 || !workerThreadId || !completed || !report)) failed = code !== 0 ? (diagnostic || 'cli-exit') : 'incomplete-turn';
    const reason = {
      'cli-workspace-untrusted': 'Codex 拒绝启动：工作目录未受信任，请检查 Git 仓库和只读目录授权。',
      'cli-not-found': '找不到 Codex CLI，请检查服务账户的 PATH 和 codexWorker.command。',
      'cli-unsupported': '当前 CLI 不支持启动参数，请检查 codex exec --help。',
      'cli-login-required': '请检查运行 Quest 服务的账户是否已登录 Codex。',
      'cli-exit': 'CLI 退出，未识别原因。退出码 ' + code,
    }[failed];
    try { fs.writeFileSync(file, reason || failed || report, { mode: 0o600 }); }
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
