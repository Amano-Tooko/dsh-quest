import { validVerification, trackVerification } from './codex-verification.mjs';
import { prepareGrant } from './codex-grant.mjs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { threadIdPattern, validRoute } from './codex-receipts.mjs';
import { personas, childRoles } from './codex-governance.mjs';

const schema = fileURLToPath(new URL('./codex-worker-result.schema.json', import.meta.url));
function outputSchema(grant) {
  if (!grant) return schema;
  const base = JSON.parse(fs.readFileSync(schema,'utf8'));
  base.required.push('edits');
  base.properties.edits = { type:'array', items:{
    type:'object', additionalProperties:false, required:['path','before','after'],
    properties:{path:{type:'string'},before:{type:'string'},after:{type:'string'}},
  }};
  const target = path.join(grant.tmp,'report.schema.json');
  fs.writeFileSync(target,JSON.stringify(base),{flag:'wx',mode:0o600});
  return target;
}
const denied = /approval request failed|approval (?:was )?denied|rejected by policy|审批(?:请求)?失败/i;

// A completed turn says nothing about whether the assigned work was done.
export function workerResult(text,scoped = false) {
  const invalid = { error: denied.test(text) ? 'cli-approval-failed' : 'invalid-worker-report' };
  if (text.length > 32000) return {error:'oversized-worker-report'};
  let r;
  try { r = JSON.parse(text); } catch { return invalid; }
  let edits;
  if (scoped) {
    if (!Array.isArray(r?.edits)) return invalid;
    edits = r.edits;
    delete r.edits;
  }
  const validText = s => typeof s === 'string' && !!s.trim();
  const list = a => Array.isArray(a) && a.every(validText);
  if (!r || Object.keys(r).length !== 4 || !validText(r.summary) ||
      !['completed','partial','blocked','failed'].includes(r.outcome) ||
      !list(r.evidence) || !list(r.remaining)) return invalid;
  const message = [r.summary, ...r.evidence, ...r.remaining].join('\n');
  const report = [r.summary, ...r.evidence.map(s=>'证据 · '+s), ...r.remaining.map(s=>'未完成 · '+s)].join('\n');
  let error;
  if (r.outcome !== 'completed') error = denied.test(message) ? 'cli-approval-failed' : 'worker-'+r.outcome;
  else if (r.remaining.length || /^(?:本次|本轮|该|此|我)?(?:任务)?(?:未完成(?!项)|未能完成|无法完成|未执行|未能执行|无法执行)|^(?:task )?(?:not completed|incomplete|blocked|unable to complete)\b/i.test(r.summary.trim()))
    error = 'worker-partial';
  else if (!r.evidence.length || r.evidence.every(s=>/^(?:无|暂无|none|n\/a|未验证|没有)$/i.test(s.trim()))) error = 'worker-no-evidence';
  return {error, report, summary:r.summary, edits};
}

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

// A service operator may pin MXC only for read-only turns. Keep an existing
// command prefix authoritative: reject conflicting configuration before spawn.
// Never retry a denied command with a different policy or backend.
export function workerCommand(config, sandbox, platform = process.platform) {
  const command = config.command ?? ['codex'];
  if (!Array.isArray(command) || !command[0] || command.some(arg => typeof arg !== 'string')) return null;
  if (platform !== 'win32' || sandbox !== 'read-only' || config.readOnlyWindowsSandbox === undefined) return command;
  if (config.readOnlyWindowsSandbox !== 'mxc' || command.length !== 1) return null;
  return [...command, '-c', 'windows.sandbox="mxc"'];
}

// A single independent CLI turn. Only the server config can select an executable.
// No shell, user-supplied flags, inherited Quest identity or raw JSONL in task logs.
export function runCodexWorker({ ws, wsKey, dir, body, config, append, activeJobs, kill, reply, authorize }) {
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
  const scoped = sandbox === 'scoped-write';
  if (!scoped && !['read-only', 'workspace-write'].includes(sandbox)) return invalid('invalid-sandbox');
  if (!scoped && body.writePaths !== undefined) return invalid('grant-requires-scoped-write');
  if (scoped && (config.allowScopedWrite !== true || !authorize)) return invalid('codex-scoped-write-disabled');
  if (sandbox === 'workspace-write' && (config.allowWrite !== true || config.allowScopedWrite === true)) return invalid('codex-worker-write-disabled');
  if (!fs.statSync(ws, { throwIfNoEntry: false })?.isDirectory() || /[\r\n]/.test(ws)) return invalid('invalid-workspace');
  if (scoped && body.verification === undefined) return invalid('grant-verification-required');
  if (!validVerification(body.verification,sandbox)) return invalid('invalid-worker-verification');
  const command = workerCommand(config,sandbox);
  if (!command) return invalid('invalid-codex-command');
  let grant, reportSchema;
  try {
    if (scoped) grant = prepareGrant(ws,body.writePaths,authorize);
    reportSchema = outputSchema(grant);
    const plan = path.join(dir, 'plan.md');
    if (!fs.existsSync(plan)) fs.writeFileSync(plan, 'workspace: ' + ws + '\n', { flag: 'wx' });
  } catch (err) {
    grant?.dispose();
    if (!scoped) throw err;
    return reply(err.grantError === 'grant-revoked' ? 403 : 400, {ok:false,error:err.grantError || 'grant-prepare-failed'});
  }

  const verification = trackVerification(body.verification,grant);
  const jobId = randomUUID(), node = 'codex-' + jobId;
  const key = wsKey + '|' + node;
  const started = Date.now(), logTs = new Date(started).toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, 'logs', node + '-' + logTs + '.log');
  const skipGit = permitReadOnlyNonGit(ws, sandbox, config.readOnlyNonGitRoots);
  const args = ['exec', '--json', '--no-subagents', '--ignore-user-config', '--output-schema', reportSchema,
    ...(skipGit || grant ? ['--skip-git-repo-check'] : []),
    ...(grant ? ['--ephemeral','-c','sandbox_workspace_write.exclude_tmpdir_env_var=true',
      '-c','sandbox_workspace_write.exclude_slash_tmp=true'] : []),
    '--sandbox', grant ? 'workspace-write' : sandbox, '-C', grant?.cwd ?? (skipGit ? path.resolve(ws) : ws), '-'];
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (/^(QUEST_|DSH_|CODEX_THREAD_ID$)/i.test(name)) delete env[name];
  if (grant) Object.assign(env,{TMP:grant.tmp,TEMP:grant.tmp,TMPDIR:grant.tmp});
  const [exe, ...prefix] = command;
  // Keep executable lookup outside the submitted workspace. CLI -C selects the worker root.
  let child;
  try { child = spawn(exe, [...prefix, ...args], { env, windowsHide: true, shell: false, stdio: 'pipe' }); }
  catch {
    grant?.dispose();
    return reply(500,{ok:false,error:'cli-start-failed'});
  }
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
    verification.observe(e);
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
      report = e.item.text.trim().slice(0, 32001);
    }
    if (e?.type === 'turn.completed') completed = true;
    if (e?.type === 'turn.failed') failed = denied.test(e.error?.message || '') ? 'cli-approval-failed' : 'turn-failed';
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
    else if (denied.test(text)) diagnostic ||= 'cli-approval-failed';
    else if (/unexpected argument|unrecognized (?:option|subcommand)/i.test(text)) diagnostic ||= 'cli-unsupported';
    else if (/not logged in|authentication required|please (?:run .{0,12})?login|401 unauthorized/i.test(text)) diagnostic ||= 'cli-login-required';
    tail = text.slice(-128);
  });
  child.on('error', err => { failed = err.code === 'ENOENT' ? 'cli-not-found' : 'cli-start-failed'; });
  child.stdin.on('error', () => { failed ||= 'stdin-failed'; });
  child.on('close', code => {
    try { finish(code); } finally { grant?.dispose(); }
  });
  function finish(code) {
    clearTimeout(job.timers[0]);
    activeJobs.delete(key);
    if (pending) event(pending);
    emit('node.exited', { code, runSec: Math.round((Date.now() - started) / 1000) });
    if (job.cancelledByHuman) return emit('node.cancelled', { reason: job.cancelledByHuman });
    if (timedOut) return emit('node.timeout');
    if (!failed && (code !== 0 || !workerThreadId || !completed || !report)) failed = code !== 0 ? (diagnostic || 'cli-exit') : 'incomplete-turn';
    if (diagnostic === 'cli-approval-failed') failed ||= diagnostic;
    const result = failed ? {} : workerResult(report,scoped);
    failed ||= result.error || verification.evaluate(result.edits);
    const reason = {
      'worker-check-missing': '缺少指定命令的执行记录，未通过验收。',
      'worker-check-failed': '必测命令的最后一次执行未达到预期退出码或状态。',
      'worker-check-incomplete': '命令尚未返回终态，未通过验收。',
      'worker-check-stale': '测试结果与最终副本不一致或无法核实，需要重新测试。',
      'worker-command-failed': '存在未解决的命令失败。探测需要非零退出码时，由主对话预先声明。',
      'worker-check-before-patch': '测试未覆盖尚未应用的补丁。请直接修改副本后重新测试。',
      'cli-approval-failed': 'Codex CLI 命令审批失败，未确认交付。岗位审批无法处理此错误。' +
        (process.platform === 'win32' && sandbox === 'read-only'
          ? '请用服务指定的 CLI 单独检查 Windows 只读沙箱，见 docs/CODEX-GOVERNANCE.zh-CN.md。'
          : '请检查 CLI 沙箱和审批策略，或由主对话提供已核实的材料。'),
      'invalid-worker-report': '缺少有效的结构化交付报告，无法确认完成。',
      'worker-partial': '子对话报告仍有未完成项。',
      'worker-blocked': '子对话报告执行受阻。',
      'worker-failed': '子对话报告任务失败。',
      'worker-no-evidence': '子对话未提供交付证据。',
      'cli-workspace-untrusted': 'Codex 拒绝启动：工作目录未受信任，请检查 Git 仓库和只读目录授权。',
      'cli-not-found': '找不到 Codex CLI，请检查服务账户的 PATH 和 codexWorker.command。',
      'cli-unsupported': '当前 CLI 不支持启动参数，请检查 codex exec --help。',
      'cli-login-required': '请检查运行 Quest 服务的账户是否已登录 Codex。',
      'cli-exit': 'CLI 退出，未识别原因。退出码 ' + code,
    }[failed];
    try { fs.writeFileSync(file, [reason || failed, result.report].filter(Boolean).join('\n'), { mode: 0o600 }); }
    catch { failed = 'report-write-failed'; }
    if (!failed && grant) {
      let filesChanged;
      try { filesChanged = grant.commit(result.edits,verification.stamp()); }
      catch (err) {
        failed = err.grantError || 'grant-apply-failed';
        try { fs.appendFileSync(file,'\n交付失败 · '+failed); } catch {}
      }
      if (filesChanged) emit('codex.applied', {filesChanged, method:result.edits.length ? 'patch' : 'copy'});
    }
    if (result.summary) {
      const prefix = failed ? '交付失败（' + failed + '）· 工人报告 · ' : verification.parent ? '已交付，待主对话验收 · ' : '';
      emit('worker.reported', { summary: (prefix + result.summary).slice(0, 1000) });
    }
    const audit = verification.summary(failed);
    const verdict = failed ? 'failed' : verification.parent ? 'delivered' : 'ok';
    const via = verification.parent ? 'codex-delivery' : audit.checks.length ? 'codex-checks' : 'codex-turn';
    const detail = failed || (verification.parent ? '文件已交付，待主对话验收' :
      audit.checks.length ? '已核对所有指定命令和预期退出码' : '工人已交回报告，产物需另行验收');
    emit('node.judged', { verdict, via, detail, verification:audit });
    emit(failed ? 'node.failed' : 'node.completed', {verdict, verificationState:audit.state});
  }
  const scope = grant ? {writePaths:grant.paths} : {};
  emit('node.dispatched', { jobId, pid: child.pid, logTs, requestId, dispatchedBy, codexReceipt,
    codexWorker: true, sandbox, title, role, ...scope });
  child.stdin.end('你是独立的 Codex 工人。仅处理本次交接，不再派单或发送通知。最终简报列出结果、验证证据和未完成项。\n' +
    personas[role] + '\n' + title + '\n' + handoff + '\n' +
    (grant ? '本次仅在临时副本中工作。授权的相对路径为 ' + JSON.stringify(grant.paths) +
      '。仅这些文件已复制，路径末尾 / 表示目录。仅新增或修改授权文本文件，禁止删除、链接、越界或另开进程驻留。' +
      '有两种交付方式，不能混用。直接修改副本并验证时，edits 返回空数组。' +
      '也可保持副本原样，基于交接中已确认的原文或实际读到的内容，提交 edits 数组供服务按顺序应用。' +
      '每项含相对 path、唯一精确原文 before 和非空替换文本 after。仅新建或空文件的 before 可为空。' +
      '不得声称尚未应用的补丁已运行。必须执行的验证受阻时不得报 completed。简报和补丁合计不超过 32000 字符。' : '') +
    verification.prompt + '\n当前沙箱：' + sandbox + '。按输出 schema 如实提交 outcome、summary、evidence 和 remaining。' +
    '只按交接目标判定。只读分析、审核和方案设计可以独立完成，审核发现问题不等于审核未完成。' +
    '若要求落盘而只给出建议，或必要命令审批失败且未能替代验证，必须报 partial、blocked 或 failed。' +
    'completed 必须列出具体证据，且 remaining 为 []。不要在简报中包含凭据。');
  return reply(200, { ok: true, target: 'codex', nodeId: node, jobId, sandbox, role, dispatchedBy, ...scope });
}
