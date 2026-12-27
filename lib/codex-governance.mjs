import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { threadIdPattern } from './codex-receipts.mjs';

export const personas = Object.freeze({
  main: '主对话。拆解计划、确定验收条件、委派和汇总，核实报告与产物。自行决定可逆的实验和修复，管理子岗位，删除前提交用户确认。涉及重大预算、研究方向、对外发布或不可逆操作先向用户说明建议和理由，不得自批。',
  worker: '施工。只完成交接范围内的实现和测试，报告修改、证据和风险。不得修改验收标准、归档最终结果或自行批准。',
  reviewer: '审核。只读核对原始需求、差异、日志和实际产物。按严重性列证据、复现步骤和意见，不改文件、不自审、不改判，向主对话报告问题。',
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
// Explicit destructive operations only. This is not a sandbox or a script analyser.
export function deletionReason(command) {
  const text = String(command).replace(/["']/g, '');
  if (/(?:^|[\s;&|()\x60\\/])(?:del|erase|rd|rmdir|rm|unlink|shred|remove-item|ri|clear-content|clear-recyclebin|remove-itemproperty|format|mkfs)(?:\.exe)?(?=\s|[;&|)]|$)/i.test(text) ||
      /(?:^|\s)(?:-delete|--delete(?:-[a-z]+)?|\/(?:mir|purge))(?=\s|$)/i.test(text) ||
      /\b(?:git\s+(?:clean|rm|reset\s+--hard|branch\s+-d|push\s+\S+\s+--delete)|reg\s+delete|docker\s+(?:rm|rmi|system\s+prune))\b/i.test(text))
    return '命令包含删除或清除操作';
  if (/\.\s*(?:remove|unlink|rmdir|rmtree|rm|delete|deleteFile|deleteDirectory|removeSync|unlinkSync|rmdirSync|rmSync)\s*\(/i.test(text) ||
      /\b(?:drop\s+(?:table|database|schema)|delete\s+from|truncate\s+table)\s/i.test(text))
    return '内联代码包含删除操作';
  return null;
}
function forMain(g) {
  return g.op === 'role' && childRoles.includes(g.body.role);
}
// Team membership describes work, never grants a role or bypasses a gate.
function activeTeams(s) {
  return (s.teams || []).filter(t => !t.archivedAt);
}
function teamView(t, actor) {
  if (!actor) return t;
  const { members, ...info } = t;
  return { ...info, assignment: members[actor] };
}
function setupTeam(ws, id) {
  let dir = ws;
  for (const part of ['.quest', 'groups', id]) {
    dir = path.join(dir, part);
    try { fs.mkdirSync(dir); }
    catch (e) { if (e.code !== 'EEXIST' || part === id) throw e; }
    if (!fs.lstatSync(dir).isDirectory() || canonical(dir) !== dir) deny('unsafe-team-directory');
  }
  const memory = path.join(dir, 'memory.md');
  const output = path.join(dir, 'out');
  fs.mkdirSync(output);
  fs.writeFileSync(memory, '# 工作组记忆\n\n', { flag: 'wx' });
  return { memory, output };
}
function editTeam(s, ws, body, now) {
  const { action, teamId, threadId, targetId } = body;
  const fields = {
    create: ['name','purpose'], update: ['teamId','name','purpose'],
    assign: ['teamId','threadId','persona'], remove: ['teamId','threadId'],
    archive: ['teamId'], merge: ['teamId','targetId'],
  };
  if (!Object.hasOwn(fields, action) || Object.keys(body).some(k => k !== 'action' && !fields[action].includes(k)))
    deny('invalid-team-action');
  const clean = (v, limit) => {
    if (typeof v !== 'string' || !v.trim() || v.length > limit) deny('invalid-team-field');
    return v.trim();
  };
  const active = activeTeams(s);
  const t = active.find(g => g.id === teamId);
  if (action !== 'create' && !t) deny('active-team-required');
  if (action === 'create' || action === 'update') {
    const name = clean(body.name ?? t?.name, 80);
    const purpose = clean(body.purpose ?? t?.purpose, 2000);
    if (active.some(g => g !== t && g.name === name)) deny('duplicate-team-name');
    if (t) return Object.assign(t, { name, purpose });
    const id = randomUUID();
    const created = { id, name, purpose, members: {}, createdAt: now(), ...setupTeam(ws, id) };
    (s.teams ??= []).push(created);
    return created;
  }
  if (action === 'assign') {
    if (!validId(threadId) || !Object.hasOwn(s.roles, threadId)) deny('child-role-required');
    t.members[threadId] = { role: s.roles[threadId], persona: body.persona === undefined ? '' : clean(body.persona, 2000) };
  } else if (action === 'remove') {
    if (!validId(threadId) || !t.members[threadId]) deny('team-member-required');
    delete t.members[threadId];
  } else {
    if (action === 'merge') {
      const target = active.find(g => g.id === targetId);
      if (!target || target === t) deny('invalid-team-target');
      for (const [id, member] of Object.entries(t.members)) target.members[id] ??= member;
      t.mergedInto = target.id;
    }
    t.archivedAt = now();
  }
  return t;
}
// Only local user sessions can bootstrap governance. Never trust a caller-supplied cwd alone.
function userSessionAt(actor, root) {
  if (!validId(actor) || actor[14] !== '7') return false;
  const date = new Date(parseInt(actor.replaceAll('-', '').slice(0, 12), 16));
  const pad = n => String(n).padStart(2, '0');
  const dir = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
    'sessions', String(date.getFullYear()), pad(date.getMonth()+1), pad(date.getDate()));
  let fd;
  try {
    const names = fs.readdirSync(dir).filter(n => n.startsWith('rollout-') && n.endsWith('-' + actor + '.jsonl'));
    if (names.length !== 1) return false;
    fd = fs.openSync(path.join(dir, names[0]), 'r');
    // Parse the metadata header only. Do not load chat history or log its contents.
    const buf = Buffer.allocUnsafe(512 * 1024);
    for (let offset = 0; offset < buf.length;) {
      const count = fs.readSync(fd, buf, offset, Math.min(8192, buf.length-offset));
      if (!count) return false;
      const end = buf.subarray(offset, offset + count).indexOf(10);
      if (end >= 0) {
        const {type, payload: p} = JSON.parse(buf.toString('utf8', 0, offset + end));
        return type === 'session_meta' && p.id === actor && p.thread_source === 'user' &&
          ['vscode', 'cli'].includes(p.source) && !p.parent_thread_id &&
          path.isAbsolute(p.cwd) && canonical(p.cwd) === root;
      }
      offset += count;
    }
  } catch { return false; } finally { if (fd !== undefined) fs.closeSync(fd); }
  return false;
}

function invalidate(s, actor) {
  for (const t of activeTeams(s)) {
    if (actor) delete t.members[actor];
    else t.members = {};
  }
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
    // Obsolete command approvals must not appear as actionable after upgrading.
    for (const s of Object.values(db.spaces)) {
      for (const g of s.gates) {
        if (g.op !== 'role' && !g.context?.deletion && ['pending','approved'].includes(g.status)) g.status = 'revoked';
      }
    }
    return db.spaces;
  }
  function change(ws, fn) {
    const lock = file + '.lock';
    const fd = fs.openSync(lock, 'wx', 0o600);
    try {
      const db = read();
      const s = db[ws] ??= slot();
      for (const g of s.gates) if (g.expires <= now() && ['pending','approved'].includes(g.status)) g.status = 'expired';
      const result = fn(s, db);
      for (const g of s.gates) {
        if (!['pending','approved'].includes(g.status)) g.body = { role: g.body.role, requestId: g.body.requestId };
      }
      const tmp = file + '.' + randomUUID();
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, spaces: db }), { flag: 'wx', mode: 0o600 });
      // A Windows reader can transiently block replacement. Keep the lock and
      // the old store intact, and retry only the rename, never the decision.
      try {
        for (let attempt=0;;attempt++) {
          try { fs.renameSync(tmp,file); break; }
          catch (err) {
            if (process.platform !== 'win32' || attempt >= 4 ||
                !['EPERM','EBUSY','EACCES'].includes(err.code)) throw err;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,2 << attempt);
          }
        }
      } catch (err) {
        try { fs.unlinkSync(tmp); } catch {}
        throw err;
      }
      return result;
    } finally { fs.closeSync(fd); fs.unlinkSync(lock); }
  }
  // Keep the original path for dashboard workspaces without a plan yet.
  function workspaces({ mainOnly = false } = {}) {
    return Object.entries(read()).flatMap(([root, s]) =>
      (mainOnly ? s.enabled && s.main : s.enabled || s.gates.some(g => g.status === 'pending' && g.expires > now()))
        ? [s.displayPath || root] : []);
  }
  const revision = s => hash(JSON.stringify([s.epoch, s.main, s.roles]));
  function authenticate(s, key) {
    if (!s.dashboardHash || typeof key !== 'string' || !key ||
        !timingSafeEqual(Buffer.from(s.dashboardHash), Buffer.from(hash(key)))) deny('invalid-dashboard-key');
  }
  const pendingForMain = s => s.gates.filter(g => forMain(g) && g.status === 'pending' && g.expires > now());
  function dashboard(ws, key) {
    if (!path.isAbsolute(ws)) deny('absolute-workspace-required');
    const s = read()[canonical(ws)] || slot();
    if (key) authenticate(s, key);
    const pendingDelegations = pendingForMain(s).length;
    const gates = s.gates.filter(g => !forMain(g) && g.expires > now() && ['pending','approved'].includes(g.status))
      .map(g => key ? g : { id: g.id, actor: g.actor, op: g.op, status: g.status, expires: g.expires, role: g.body.role });
    return { ws, enabled: s.enabled, main: s.main, roles: s.roles, revision: revision(s), gates, pendingDelegations,
      teams: key ? activeTeams(s) : undefined, keyConfigured: !!s.dashboardHash, unlocked: !!key, personas, rights };
  }
  function decide(ws, action, arg, browser, mainActor) {
    if (!path.isAbsolute(ws)) deny('absolute-workspace-required');
    const displayPath = ws;
    ws = canonical(ws);
    return change(ws, s => {
      if (mainActor !== undefined) {
        if (!s.enabled || s.main !== mainActor || !validId(mainActor)) deny('codex-main-required');
        if (action === 'revoke') {
          if (arg === mainActor || !Object.hasOwn(s.roles, arg)) deny('child-role-required');
        } else {
          const target = s.gates.find(g => g.id === arg);
          if (!['approve','reject'].includes(action) || !target || !forMain(target) ||
              target.actor === mainActor || target.context.previousMain !== mainActor) deny('delegation-forbidden');
          target.decidedBy = mainActor;
          target.decidedAt = now();
        }
      }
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
      if (action === 'list') return { ws, enabled: s.enabled, main: s.main, roles: s.roles, gates: s.gates.filter(g => !forMain(g) && ['pending','approved'].includes(g.status)) };
      if (action === 'disable') {
        invalidate(s);
        Object.assign(s, { enabled: false, roles: {}, main: null });
      } else if (action === 'revoke') {
        if (!validId(arg) || !roleOf(s, arg)) deny('unknown-thread');
        invalidate(s, s.main === arg ? null : arg);
        if (s.main === arg) { s.main = null; s.roles = {}; }
        delete s.roles[arg];
      } else {
        const g = s.gates.find(g => g.id === arg);
        if (!g || g.status !== 'pending' || g.epoch !== s.epoch) deny('gate-not-pending');
        if (mainActor === undefined && forMain(g)) deny('codex-main-required');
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
            s.roles = {};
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
  function team(ws, actor, body) {
    if (!validId(actor) || !path.isAbsolute(ws)) deny('codex-thread-and-workspace-required');
    ws = canonical(ws);
    if (body.action === 'list') {
      const s = read()[ws];
      if (!s?.enabled || !roleOf(s, actor)) deny('codex-role-required');
      return { teams: s.main === actor ? s.teams || [] :
        activeTeams(s).filter(t => t.members[actor]).map(t => teamView(t, actor)) };
    }
    return change(ws, s => {
      if (!s.enabled || s.main !== actor) deny('codex-main-required');
      return { team: editTeam(s, ws, body, now) };
    });
  }
  function firstMain(db, displayPath, actor) {
    if (!displayPath || !path.isAbsolute(displayPath) || !validId(actor) || actor[14] !== '7') return false;
    let root;
    try { root = canonical(displayPath); } catch { return false; }
    const eligible = spaces => {
      const s = spaces[root];
      if (s && (s.enabled || s.main || s.epoch || s.gates.length || Object.keys(s.roles).length)) return false;
      return !Object.entries(spaces).some(([p, other]) => other.enabled &&
        (roleOf(other, actor) || inside(p, root) || inside(root, p)));
    };
    if (root === path.parse(root).root || !eligible(db) || inside(canonical(home), root) ||
        !userSessionAt(actor, root) || !fs.statSync(root).isDirectory()) return false;
    return change(root, (s, current) => {
      if (!eligible(current)) return false;
      invalidate(s);
      Object.assign(s, {enabled: true, main: actor, displayPath});
      return true;
    });
  }
  function profile(ws, actor, requested, { decision, gateId: targetId, revokeThread } = {}) {
    if (!validId(actor) || !path.isAbsolute(ws)) deny('codex-thread-and-workspace-required');
    if (decision !== undefined || targetId !== undefined || revokeThread !== undefined) {
      if (requested !== undefined) deny('ambiguous-role-action');
      if (revokeThread !== undefined) {
        if (decision !== undefined || targetId !== undefined || !validId(revokeThread)) deny('invalid-revocation');
        decide(ws, 'revoke', revokeThread, null, actor);
      } else {
        if (!['approve','reject'].includes(decision) || !validId(targetId)) deny('invalid-delegation');
        decide(ws, decision, targetId, null, actor);
      }
    }
    const displayPath = ws;
    ws = canonical(ws);
    const db = read();
    const autoRegistered = requested === 'main' && firstMain(db, displayPath, actor);
    const s = (autoRegistered ? read() : db)[ws] || slot();
    const role = roleOf(s, actor);
    let gateId;
    if (requested && requested !== role) {
      if (!Object.hasOwn(personas, requested)) deny('unknown-role');
      if (requested !== 'main' && (!s.enabled || !s.main || s.main === actor)) deny('main-required');
      gateId = gate(ws, actor, 'role', { role: requested }, s.epoch, { previousMain: s.main }, displayPath).id;
    }
    const gates = (gateId ? read()[ws].gates : s.gates).filter(g => g.actor === actor).slice(-20)
      .map(({ id, op, status, expires, body }) => ({ id, op, status: expires <= now() && ['pending','approved'].includes(status) ? 'expired' : status,
        expires, requestId: body.requestId, role: body.role }));
    const delegations = role === 'main' ? pendingForMain(s)
      .map(({ id, actor, op, body, expires }) => ({ gateId: id, actor, op, body, expires })) : undefined;
    return { ws, actor, gateId, delegations, children: role === 'main' ? s.roles : undefined, enabled: s.enabled, main: s.main, role, persona: personas[role],
      teams: role && role !== 'main' ? activeTeams(s).filter(t => t.members[actor]).map(t => teamView(t, actor)) : undefined,
      actions: s.enabled ? rights[role] || [] : null, gates, autoRegistered, approval: autoRegistered ? 'auto' : requested && requested !== 'main' ? 'main' : 'owner-cli', dashboard: '/dashboard-v2' };
  }
  function check({ ws, actor, op, body, state, parsePlan, filePath }) {
    let db = read();
    if (['run','plan','dispatch','spawn/codex'].includes(op) && body?.dispatchedBy === 'codex:' + actor &&
        firstMain(db, ws, actor)) db = read();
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
    if (['status','node','log','files'].includes(op)) {
      const pendingDelegations = role === 'main' && op === 'status'
        ? pendingForMain(s).length : undefined;
      return { role, pendingDelegations };
    }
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
    let risk;
    let planDrops = [];
    const inspect = cmd => {
      if (!cmd) return;
      if (/\bcodex-owner\b|codex-governance\.json/i.test(cmd)) deny('codex-governance-command-forbidden');
      risk ||= deletionReason(cmd);
    };
    if (['plan','specify','dispatch'].includes(op)) {
      const st = state();
      context.previousOwner = st.planRoute?.dispatchedBy || null;
      context.previousPlan = sealPlan(st.plan);
      context.planId = st.planId;
      if (op !== 'plan') {
        if (context.previousOwner !== by || st.planSeal !== context.previousPlan) deny('approved-owned-plan-required');
        if (op === 'dispatch') {
          if (!body.requestId) deny('request-id-required');
          return { role };
        }
        if (/[\r\n]/.test(body.command) || /[\r\n]/.test(body.success)) deny('multiline-specification');
        const node = parsePlan(st.plan).nodes.find(n => n.id === body.node);
        if (!node || !inside(root, node.cwd)) deny('local-plan-node-required');
        inspect(body.command);
      } else {
        const p = parsePlan(body.markdown);
        if (!p.nodes.length || p.errors.length || (p.meta.workspace && (!inside(root, p.meta.workspace) || canonical(p.meta.workspace) !== root)) ||
            p.nodes.some(n => !inside(root, n.cwd) || n.autoFix)) deny('plan-requires-local-cwd-and-no-auto-fix');
        for (const n of p.nodes) inspect(n.command);
        const keep = new Set(p.nodes.map(n => n.id));
        const dropped = st.plan ? parsePlan(st.plan).nodes.filter(n => !keep.has(n.id)) : [];
        // Omitted completed nodes are archived, never erased. Unknown states stay protected.
        planDrops = dropped.map(({id}) => ({ id, status: st.nodes?.[id]?.status ?? 'pending' }));
        const unfinished = planDrops.filter(n => n.status !== 'completed');
        if (unfinished.length) risk = '移出未完成计划节点 ' + unfinished.map(n => n.id).join(', ');
      }
    }
    if (op === 'run' || op === 'probe') {
      if (!inside(root, body.cwd) || body.autoFix) deny('local-cwd-and-no-auto-fix-required');
      if (op === 'run' && !body.requestId) deny('request-id-required');
      inspect(body.command);
      if (role !== 'main' && risk) deny('refer-risk-to-main', { reason: risk });
    }
    if (risk) Object.assign(context, { risk, deletion: true });
    // Reserve approval only for a new dispatch. Idempotent replays are served by dispatchOnce.
    function verify() {
      const current = read()[root];
      if (!current?.enabled || current.epoch !== s.epoch || roleOf(current, actor) !== role) deny('permissions-changed');
      if (context.previousPlan) {
        const st = state();
        if (context.previousPlan !== sealPlan(st.plan) || context.planId !== st.planId) deny('plan-changed');
        // Preflight can yield. Do not archive a job that restarted while we were waiting.
        for (const {id, status} of planDrops) {
          const nowStatus = st.nodes?.[id]?.status ?? 'pending';
          if (nowStatus === 'running') deny('plan-node-running', {node: id, hint: '保留运行节点和所需依赖，或等任务结束后再提交。'}, 409);
          if (nowStatus !== status) deny('plan-changed', {node: id}, 409);
        }
      }
    }
    function verifyGrant(paths) {
      verify();
      if (role !== 'main' || op !== 'spawn/codex' || canonical(ws) !== root) deny('codex-main-required');
      const encompasses = (base,p) => {
        const rel = path.relative(base,p);
        return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
      };
      const protectedRoots = [canonical(home), ...Object.keys(read()).filter(p => p !== root && encompasses(root,p))];
      if (paths.some(file => !encompasses(root,file) || protectedRoots.some(p => encompasses(file,p) || encompasses(p,file)))) {
        deny('codex-workspace-out-of-scope');
      }
    }
    function consume() {
      verify();
      if (!risk) return;
      const g = gate(root, actor, op, body, s.epoch, context);
      if (g.status !== 'used') deny('codex-approval-' + g.status, { gateId: g.id, op,
        expires: g.expires, reason: risk, approval: 'owner-cli', dashboard: '/dashboard-v2', hint: '未执行。由用户在本机控制台「岗位与审批」或 CLI 批准后原参数重试。' }, 409);
      return g.id;
    }
    return { role, consume, verify, verifyGrant, authority: risk ? 'codex-owner' : 'codex-' + role };
  }
  const owner = (ws, action, arg, browser) => decide(ws, action, arg, browser);
  function canContinue(ws, by, intact) {
    if (!ws) return false;
    if (!fs.existsSync(ws)) return false;
    const s = read()[canonical(ws)];
    return !s?.enabled || !!(intact && s.main && by === 'codex:' + s.main);
  }
  // Same locked boundary as dashboard(). No profile(), inferred main, team
  // membership, applicant details, approvals or secrets on the directory path.
  function hubDirectory() {
    return Object.entries(read()).filter(([,s])=>s.enabled===true).map(([root,s])=>({
      root, display:s.displayPath || root, main:s.main, roles:s.roles, configured:!!s.dashboardHash,
      gates:s.gates.filter(g=>g.status==='pending' && (forMain(g) || g.op==='role' || g.context?.deletion))
        .map(g=>g.expires),
    }));
  }
  return { team, profile, check, owner, dashboard, workspaces, canContinue, hubDirectory };
}
