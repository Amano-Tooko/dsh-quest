// Completion is a lifecycle state. Old ledgers have neither marker and keep
// their existing status-based counts (no inference from role or via).
export function nonAcceptanceBucket(verdict, state) {
  if (verdict === 'delivered' || state === 'pending-parent') return 'delivered';
  if (state === 'report-only') return 'reportOnly';
}

// The signed-in parent defines success. A worker's final message cannot
// manufacture command evidence or redefine an expected exit status.
export function validVerification(value, sandbox) {
  if (value === undefined) return sandbox !== 'scoped-write';
  if (value === 'parent') return sandbox === 'scoped-write';
  if (sandbox === 'workspace-write' || !value || Object.keys(value).length !== 1 ||
      !Array.isArray(value.checks) || !value.checks.length || value.checks.length > 8) return false;
  const seen = new Set();
  for (const item of value.checks) {
    if (!item || Object.keys(item).some(k => !['command','expectedExit'].includes(k))) return false;
    const {command,expectedExit=0} = item;
    if (typeof command !== 'string' || !command || command.length > 512 || command !== command.trim() ||
        /[\r\n\0]/.test(command) || seen.has(command) ||
        !Number.isInteger(expectedExit) || expectedExit < 0 || expectedExit > 255) return false;
    seen.add(command);
  }
  return true;
}

// Normalize only one ordinary shell wrapper. Never treat a substring or
// the suffix of a command chain as a check. Unrecognized renderings fail closed.
function commandText(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\r\n\0]/.test(value)) return '';
  const raw = value.trim();
  const wrapper = /^(?:"(?:[^"]*[\\/])?(?:pwsh|powershell)(?:\.exe)?"|(?:[^\s"]*[\\/])?(?:pwsh|powershell)(?:\.exe)?)\s+(?:-NoProfile\s+)?-Command\s+(.+)$/i.exec(raw)
    || /^(?:\/[\w./-]+\/)?(?:bash|sh|zsh)\s+-l?c\s+(.+)$/.exec(raw);
  if (!wrapper) return raw;
  const arg = wrapper[1];
  // Codex JSONL renders each quoted Windows argv item with an additional
  // layer of escaping, even after JSON.parse(line). Decode only \\" and \\\\.
  if (/^"(?:[^"\\]|\\["\\])*"$/.test(arg)) return arg.slice(1,-1).replace(/\\(["\\])/g,'$1');
  if (/^'[^']*'$|^"[^"]*"$/.test(arg)) return arg.slice(1,-1);
  return arg;
}

export function trackVerification(value,grant) {
  const specs = value?.checks ?? [];
  const observed = new Map(), pending = new Set(), failures = new Set();
  let uncertain = false, snapshots = 0;
  const parent = value === 'parent';
  function observe(event) {
    const item = event?.item;
    if (item?.type !== 'command_execution') return;
    if (event.type === 'item.started') {
      if (item.id == null || pending.size >= 128) uncertain = true;
      else pending.add(item.id);
      return;
    }
    if (event.type !== 'item.completed') return;
    pending.delete(item.id);
    const raw = typeof item.command === 'string' ? item.command.trim() : '';
    const cmd = commandText(raw);
    const index = specs.findIndex(s => s.command === raw || s.command === cmd);
    const code = Number.isInteger(item.exit_code) ? item.exit_code : null;
    const expected = specs[index]?.expectedExit ?? 0;
    const ok = code === expected && (item.status === 'completed' || (code !== 0 && item.status === 'failed'));
    if (index < 0) {
      // Unknown failed processes cannot be cleared by an unrelated successful command.
      if (!ok && (!cmd || failures.size >= 64)) uncertain = true;
      else if (!ok) failures.add(cmd);
      else failures.delete(cmd);
      return;
    }
    // Only the latest attempt for each exact check counts. Bind evidence
    // to the copy seen when the CLI reported command completion.
    const result = {code, ok};
    if (ok && grant) {
      try { result.stamp = ++snapshots <= 32 ? grant.stamp() : null; }
      catch { result.stamp = null; }
    }
    observed.set(index,result);
  }
  function evaluate(edits) {
    if (specs.some((_,i)=>!observed.has(i))) return 'worker-check-missing';
    if (specs.some((_,i)=>!observed.get(i).ok)) return 'worker-check-failed';
    if (pending.size) return 'worker-check-incomplete';
    if (uncertain || failures.size) return 'worker-command-failed';
    if (specs.length && edits?.length) return 'worker-check-before-patch';
    if (grant && specs.length) {
      const stamp = observed.get(0).stamp;
      if (!stamp || specs.some((_,i)=>observed.get(i).stamp !== stamp)) return 'worker-check-stale';
    }
  }
  function summary(failed) {
    return {
      state:failed?'failed':parent?'pending-parent':specs.length?'passed':'report-only',
      checks:specs.map(({expectedExit=0},i)=>({
        expectedExit, actualExit:observed.get(i)?.code ?? null, passed:observed.get(i)?.ok === true,
      })),
    };
  }
  const prompt = parent ? '主对话负责最终验收，本次只交付代码，未验证的项目不得声称已通过。' :
    specs.length ? '主对话指定必测项（expectedExit 缺省为 0）：'+JSON.stringify(specs)+
      '。必须在最终版本上逐项原样运行并取得预期退出码，保留可复核证据。不得用其他命令代替。'+
      (grant?'直接修改副本，在修改完成后执行检查。edits 必须为空数组，未应用的补丁无法验收。':'') : '';
  return {observe,evaluate,summary,prompt,parent,stamp:()=>observed.get(0)?.stamp};
}
