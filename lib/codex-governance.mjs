import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { threadIdPattern } from './codex-receipts.mjs';

export const personas = Object.freeze({
  main: '主对话。拆解计划、确定验收条件、委派和汇总，先核实报告与产物。不得代替用户批准自己的申请。',
  worker: '施工。只完成交接范围内的实现和测试，报告修改、证据和风险。不得修改验收标准或自行批准。',
  reviewer: '审核。只读核对原始需求、差异、日志和实际产物。按严重性列证据、复现步骤和意见，不改文件、不自审、不改判。',
  fixer: '修复。只修复交接中指定的问题，说明根因、最小改动和回归结果，不放宽测试或判据。',
  researcher: '调研。只读收集资料，注明出处、假设和不确定性，不修改项目。',
  'main-assistant': '主对话助理。只读整理进度、依赖和待决事项，不接管主对话或派单。',
});
export const childRoles = Object.keys(personas).filter(role => role !== 'main');
const rights = {
  main: ['plan', 'dispatch', 'run', 'specify', 'spawn/codex', 'probe', 'cancel'],
  worker: ['run'], fixer: ['run'], reviewer: ['codex/review'], researcher: [], 'main-assistant': [],
};
const hash = s => createHash('sha256').update(s).digest('hex');
export const sealPlan = md => hash(md ?? '');
const ttl = 30 * 60 * 1000;
const canonical = p => {
  const real = fs.realpathSync.native(p);
  return process.platform === 'win32' ? real.toLowerCase() : real;
};
function inside(root, p) {
  if (!p || !path.isAbsolute(p)) return false;
  try {
    const rel = path.relative(root, canonical(p));
    return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
  } catch { return false; }
}
export function deny(error, details = {}, status = 403) {
  throw Object.assign(new Error(error), { policyError: { error, ...details }, status });
}
const validId = id => typeof id === 'string' && threadIdPattern.test(id);
const roleOf = (s, id) => s.main === id ? 'main' : s.roles[id] || null;
const slot = () => ({ enabled: false, main: null, roles: {}, epoch: 0, gates: [] });
function invalidate(s, actor) {
  if (!actor) s.epoch++;
  for (const g of s.gates) if ((!actor || g.actor === actor) && ['pending','approved'].includes(g.status)) g.status = 'revoked';
}

// Separate from converge-state and run-gate. Shared local OS credentials remain
// trusted. Only the local CLI provisions a separate per-workspace dashboard key.
export function governance(home, now = Date.now) {
  const file = path.join(home, 'codex-governance.json');
  function read() {
    if (!fs.existsSync(file)) return {};
    const db = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (db?.version !== 1 || !db.spaces) deny('invalid-governance-store');
    return db.spaces;
  }
  function change(ws, fn) {
    const lock = file + '.lock';
    const fd = fs.openSync(lock, 'wx', 0o600);
    try {
      const db = read();
      const s = db[ws] ??= slot();
      for (const g of s.gates) if (g.expires <= now() && ['pending','approved'].includes(g.status)) g.status = 'expired';
      const result = fn(s);
      for (const g of s.gates) {
        if (!['pending','approved'].includes(g.status)) g.body = { role: g.body.role, requestId: g.body.requestId };
      }
      const tmp = file + '.' + randomUUID();
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, spaces: db }), { flag: 'wx', mode: 0o600 });
      fs.renameSync(tmp, file);
      return result;
    } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
  }
  // Keep the original path for dashboard workspaces without a plan yet.
  function workspaces() {
    return Object.entries(read()).flatMap(([root, s]) =>
      s.enabled || s.gates.some(g => g.status === 'pending' && g.expires > now()) ? [s.displayPath || root] : []);
  }
  const revision = s => hash(JSON.stringify([s.epoch, s.main, s.roles]));
  function authenticate(s, key) {
    if (!s.dashboardHash || typeof key !== 'string' || !key ||
        !timingSafeEqual(Buffer.from(s.dashboardHash), Buffer.from(hash(key)))) deny('invalid-dashboard-key');
  }
  function dashboard(ws, key) {
    if (!path.isAbsolute(ws)) deny('absolute-workspace-required');
    const s = read()[canonical(ws)] || slot();
    if (key) authenticate(s, key);
    const gates = s.gates.filter(g => g.expires > now() && ['pending','approved'].includes(g.status))
      .map(g => key ? g : { id: g.id, actor: g.actor, op: g.op, status: g.status, expires: g.expires, role: g.body.role });
    return { ws, enabled: s.enabled, main: s.main, roles: s.roles, revision: revision(s), gates,
      keyConfigured: !!s.dashboardHash, unlocked: !!key, personas, rights };
  }
  function owner(ws, action, arg, browser) {
    if (!path.isAbsolute(ws)) deny('absolute-workspace-required');
    const displayPath = ws;
    ws = canonical(ws);
    return change(ws, s => {
      if (browser) {
        authenticate(s, browser.key);
        if (browser.revision !== revision(s)) deny('roles-changed-refresh', {}, 409);
        if (!['approve','reject','disable','revoke'].includes(action)) deny('unknown-owner-action');
      }
      if (action === 'dashboard-key') {
        const key = randomBytes(32).toString('hex');
        s.dashboardHash = hash(key);
        s.displayPath = displayPath;
        return { ws, key };
      }
      if (action === 'lock-dashboard') {
        delete s.dashboardHash;
        return { ws, locked: true };
      }
      if (action === 'list') return { ws, enabled: s.enabled, main: s.main, roles: s.roles, gates: s.gates.filter(g => ['pending','approved'].includes(g.status)) };
      if (action === 'disable') {
        invalidate(s);
        Object.assign(s, { enabled: false, roles: {}, main: null });
      } else if (action === 'revoke') {
        if (!validId(arg) || !roleOf(s, arg)) deny('unknown-thread');
        invalidate(s, s.main === arg ? null : arg);
        if (s.main === arg) s.main = null;
        delete s.roles[arg];
      } else {
        const g = s.gates.find(g => g.id === arg);
        if (!g || g.status !== 'pending' || g.epoch !== s.epoch) deny('gate-not-pending');
        if (action === 'reject') g.status = 'rejected';
        else if (action !== 'approve') deny('unknown-owner-action');
        else if (g.op === 'role') {
          const role = g.body.role;
          if (role !== 'main' && (!s.enabled || !s.main || s.main === g.actor)) deny('main-required');
          g.status = 'applied';
          invalidate(s, role === 'main' ? null : g.actor);
          if (role === 'main') {
            s.enabled = true;
            s.main = g.actor;
            delete s.roles[g.actor];
          } else s.roles[g.actor] = role;
        } else g.status = 'approved';
      }
      return { ws, action, id: arg, enabled: s.enabled, main: s.main, roles: s.roles };
    });
  }
  function gate(ws, actor, op, body, epoch, context = {}, displayPath) {
    const fingerprint = hash(JSON.stringify([actor, op, epoch, context,
      Object.keys(body).sort().map(k => [k, body[k]])]));
    return change(ws, s => {
      if (displayPath) s.displayPath ??= displayPath;
      if (s.epoch !== epoch || (context.role && roleOf(s, actor) !== context.role)) deny('permissions-changed');
      const existing = s.gates.find(g => g.fingerprint === fingerprint && ['pending','approved','rejected'].includes(g.status) && g.expires > now());
      if (existing) {
        if (existing.status === 'approved') {
          existing.status = 'used';
          existing.usedAt = now();
        }
        return existing;
      }
      const g = { id: randomUUID(), actor, op, epoch, body, context, fingerprint,
        status: 'pending', created: now(), expires: now() + ttl };
      const live = s.gates.filter(g => ['approved','pending'].includes(g.status));
      if (live.length >= 100) deny('too-many-open-gates');
      s.gates = [...s.gates.filter(g => !live.includes(g)).slice(-100), ...live, g];
      return g;
    });
  }
  function profile(ws, actor, requested) {
    if (!validId(actor) || !path.isAbsolute(ws)) deny('codex-thread-and-workspace-required');
    const displayPath = ws;
    ws = canonical(ws);
    const s = read()[ws] || slot();
    const role = roleOf(s, actor);
    let gateId;
    if (requested && requested !== role) {
      if (!Object.hasOwn(personas, requested)) deny('unknown-role');
      if (requested !== 'main' && (!s.enabled || !s.main || s.main === actor)) deny('main-required');
      gateId = gate(ws, actor, 'role', { role: requested }, s.epoch, { previousMain: s.main }, displayPath).id;
    }
    const gates = (read()[ws]?.gates || []).filter(g => g.actor === actor).slice(-20)
      .map(({ id, op, status, expires, body }) => ({ id, op, status: expires <= now() && ['pending','approved'].includes(status) ? 'expired' : status,
        expires, requestId: body.requestId, role: body.role }));
    return { ws, actor, gateId, enabled: s.enabled, main: s.main, role, persona: personas[role],
      actions: s.enabled ? rights[role] || [] : null, gates, approval: 'owner-cli', dashboard: '/dashboard-v2' };
  }
  function check({ ws, actor, op, body, state, parsePlan, filePath }) {
    const db = read();
    const spaces = Object.keys(db).filter(p => db[p].enabled);
    if (!spaces.length) return null;
    const bound = spaces.some(p => roleOf(db[p], actor));
    const target = filePath || ws;
    const root = spaces.filter(p => inside(p, target)).sort((a,b) => b.length - a.length)[0];
    if (filePath && inside(canonical(home), filePath) && (!root || inside(root, home))) deny('codex-workspace-out-of-scope');
    if (!root) {
      if (bound || (!ws && !filePath)) deny('codex-workspace-out-of-scope');
      // Never allow an ungoverned parent workspace to target a protected child.
      const targets = [body?.cwd];
      if (op === 'plan') {
        const plan = parsePlan(body.markdown || '');
        targets.push(plan.meta.workspace, ...plan.nodes.map(n => n.cwd));
      }
      if (targets.some(dir => dir && spaces.some(p => inside(p, dir)))) deny('codex-workspace-out-of-scope');
      return null;
    }
    if (!validId(actor)) deny('codex-thread-required');
    if (!filePath && canonical(ws) !== root) deny('use-registered-workspace-root');
    const s = db[root], role = roleOf(s, actor);
    if (!role) deny('codex-role-required');
    if (['status','node','log','files'].includes(op)) return { role };
    if (!rights[role]?.includes(op)) deny('codex-role-forbidden', { role, op });
    const by = 'codex:' + actor;
    if ((['plan','dispatch','run','spawn/codex'].includes(op) && body.dispatchedBy !== by) || (body.by && body.by !== by)) deny('codex-identity-mismatch');
    if (op === 'cancel' || op === 'codex/review') {
      const n = state().nodes[body.node];
      if (body.tag || !body.jobId || n?.jobId !== body.jobId) deny('exact-job-required');
      if (op === 'cancel' && n.by !== by) deny('foreign-job');
      if (op === 'codex/review' && (n.by === by || n.codexWorker?.threadId === actor || n.fixing ||
          !['completed','failed','cancelled','timeout'].includes(n.status))) deny('independent-terminal-review-required');
      return { role };
    }
    const context = { role };
    if (['plan','specify','dispatch'].includes(op)) {
      const st = state();
      context.previousOwner = st.planRoute?.dispatchedBy || null;
      context.previousPlan = sealPlan(st.plan);
      context.planId = st.planId;
      if (op === 'plan' && st.plan && context.previousOwner !== by) context.replacesForeignPlan = true;
      if (op !== 'plan') {
        if (context.previousOwner !== by || st.planSeal !== context.previousPlan) deny('approved-owned-plan-required');
        if (op === 'dispatch') {
          if (!body.requestId) deny('request-id-required');
          return { role };
        }
        if (/[\r\n]/.test(body.command) || /[\r\n]/.test(body.success)) deny('multiline-specification');
      } else {
        const p = parsePlan(body.markdown);
        if (!p.nodes.length || p.errors.length || (p.meta.workspace && (!inside(root, p.meta.workspace) || canonical(p.meta.workspace) !== root)) ||
            p.nodes.some(n => !inside(root, n.cwd) || n.autoFix)) deny('plan-requires-local-cwd-and-no-auto-fix');
      }
    }
    if (op === 'run' || op === 'probe') {
      if (!inside(root, body.cwd) || body.autoFix) deny('local-cwd-and-no-auto-fix-required');
      if (op === 'run' && !body.requestId) deny('request-id-required');
    }
    if (op === 'spawn/codex' && (body.sandbox || 'read-only') === 'read-only') return { role };
    // Reserve approval only for a new dispatch. Idempotent replays are served by dispatchOnce.
    function verify() {
      const current = read()[root];
      if (!current?.enabled || current.epoch !== s.epoch || roleOf(current, actor) !== role) deny('permissions-changed');
      if (context.previousPlan) {
        const st = state();
        if (context.previousPlan !== sealPlan(st.plan) || context.planId !== st.planId) deny('plan-changed');
      }
    }
    function consume() {
      verify();
      const g = gate(root, actor, op, body, s.epoch, context);
      if (g.status !== 'used') deny('codex-approval-' + g.status, { gateId: g.id, op,
        expires: g.expires, approval: 'owner-cli', dashboard: '/dashboard-v2', hint: '未执行。由用户在本机控制台「岗位与审批」或 CLI 批准后原参数重试。' }, 409);
      return g.id;
    }
    return { role, consume, verify };
  }
  return { profile, check, owner, dashboard, workspaces, enabled: ws => Object.entries(read()).some(([root,s]) => s.enabled && inside(root, ws)) };
}
