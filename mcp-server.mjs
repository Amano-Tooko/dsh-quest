#!/usr/bin/env node
// quest MCP 服务器（stdio）——把 quest 的 HTTP API 暴露成标准 MCP 工具，
// 让任何支持 MCP 的 agent（Claude Code / Codex / ZCode / Cursor / …）原生调用，
// 而不需要让模型自己拼 curl。
//
// 配置（环境变量，全部可选）：
//   QUEST_URL    quest 服务地址，默认 http://127.0.0.1:3110
//   QUEST_TOKEN  访问令牌；缺省从 <QUEST_HOME>/.token 读取
//   QUEST_HOME   quest 数据目录，默认 ~/.dsh/quests
//
// 说明：quest 本体不依赖任何 agent——它自己派进程、判定、重试、通知。
// 这个 MCP 层只负责"把工具递到模型手里"，因此对谁调用完全中立。

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { AsyncLocalStorage } from 'node:async_hooks';
import { personas, childRoles } from './lib/codex-governance.mjs';
import { threadIdPattern } from './lib/codex-receipts.mjs';

// MCP 进程可能跨线程复用；没有可靠线程 ID 时只标记客户端，不猜 DSH session。
const thread = process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID || '';
function isCodex() {
  if (process.env.QUEST_CLIENT) return process.env.QUEST_CLIENT === 'codex';
  const name = server.server.getClientVersion()?.name || '';
  return /^codex(?:$|[-_ ])/i.test(name) || (!!thread && !/^(?:dsh|claude|cursor|zcode)/i.test(name));
}
// Only request metadata can address a reply. by and process env are labels, never destinations.
function requestThread(extra) {
  const id = extra?._meta?.threadId;
  return isCodex() && typeof id === 'string' && threadIdPattern.test(id) ? id.toLowerCase() : null;
}
const defaultBy = extra => requestThread(extra) ? 'codex:' + requestThread(extra) : isCodex() ? 'codex:' + (/^[a-zA-Z0-9_-]{1,100}$/.test(thread) ? thread : 'local') : undefined;
const byHelp = '派发者署名。Codex 自动署名，可传 codex:<线程标识>，未知时 codex:local；DSH 用 session-…；ZCode 用 zcode:glm。';
const QUEST_HOME = process.env.QUEST_HOME || path.join(os.homedir(), '.dsh', 'quests');
const BASE = (process.env.QUEST_URL || 'http://127.0.0.1:3110').replace(/\/+$/, '');

function token() {
  if (process.env.QUEST_TOKEN) return process.env.QUEST_TOKEN.trim();
  try { return fs.readFileSync(path.join(QUEST_HOME, '.token'), 'utf-8').trim(); } catch { return ''; }
}

// ── 本体自举（2026-11-07，npm 分发：用户零配置零守护）──────────────────────
// quest 本体（server.mjs，HTTP 常驻）才是执行引擎；本桥只是客户端。跨 agent 用户
// 没有义务手工建服务——MCP 客户端 spawn 本桥 → 桥发现本体没跑 → 自己拉起它。
// 效果：注册一次 MCP，本体随首个会话自动常驻，MCP 客户端兼任守护。
//
// ★ 2026-11-29 治"quest 工具全部变成 unknown tool"：这一步原先挡在 server.connect() 之前——
// 本体只要有一阵子应答不过来（DSH 刚重启、大账本回放卡住事件循环），本桥就一直不跟 MCP
// 客户端握手。DSH 的 MCP 客户端握手失败会自动重连，但连续 10 次后就放弃、把工具注销，
// 直到重载配置或重启 harness（2026-11-28 17:55 DSH 重启后实测：十次重连每次都误判
// "本体没跑"、各拉一个重复实例，最后 quest 工具整体消失）。现在改成**先握手、后管本体**：
// 握手不依赖本体；本体的事放到首次工具调用时再做，并且分清三种状态——
//   ok    正常应答
//   slow  端口有人听，但 1.5 秒内没回话：本体在忙。等它，绝不再拉一个
//         （端口被占着，拉起来的只是陪跑，还要白跑一遍全部账本的启动扫描）
//   down  端口没人听：确实没在跑，这时才自举
const SERVICE_HOST = new URL(BASE).hostname;
const SERVICE_PORT = Number(new URL(BASE).port || 80);
const SERVICE_IS_LOCAL = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(SERVICE_HOST);
const BUSY_WAIT_MS = 15000;   // 本体在忙时最多等多久；再久这次工具调用也等不起

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 端口上有没有人在听——"本体在不在"的权威判据，不受本体忙闲影响。 */
function portListening() {
  return new Promise((resolve) => {
    const s = net.connect({ host: SERVICE_HOST, port: SERVICE_PORT });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(700, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

/** 本体现在是什么状态：ok / slow / down。 */
async function serviceState() {
  // 探 /api/ping（2026-11-30 改）：只证明"进程活着、事件循环能应答"，不做任何账本计算。
  // 原先探 /api/status——那个接口在大工作区上要算几秒（账本回放），必然超过 1.5 秒的探活上限，
  // 于是每次工具调用都被自己的探活挡住，报"服务正忙"，指令投不出去。
  // 老版本 quest 没有 /api/ping 会回 404：只要能在限时内应答，进程就是在的，照样算 ok
  // （令牌不对这类错误留给真正的工具调用去如实报）。
  try {
    await fetch(`${BASE}/api/ping`, { headers: { 'x-quest-token': token(), 'x-quest-bridge-version': BRIDGE_VERSION }, signal: AbortSignal.timeout(1500) });
    return 'ok';
  } catch { /* 没在限时内应答：下面用端口有没有人听来判断 */ }
  return (await portListening()) ? 'slow' : 'down';
}

let serviceReady = null;   // 首次确认本体可用后一直复用；本体后来掉线就在 q() 里清掉，下次调用重新探

function ensureQuestService() {
  if (!serviceReady) serviceReady = ensureQuestServiceOnce().catch(() => 'down');
  return serviceReady;
}

/** 返回最终状态：ok（可以用）/ slow（本体在忙，已等满）/ down（没起来，自举也没成功）。 */
async function ensureQuestServiceOnce() {
  let st = await serviceState();
  if (st === 'ok') return st;
  if (st === 'slow') {
    const t0 = Date.now();
    while (st === 'slow' && Date.now() - t0 < BUSY_WAIT_MS) {
      await sleep(1000);
      st = await serviceState();
    }
    if (st !== 'down') return st;   // 恢复了就用；还在忙就如实报忙，不去拉实例
  }
  // 走到这里是 down：确实没在跑，才自举
  const serverPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'server.mjs');
  if (!SERVICE_IS_LOCAL || !fs.existsSync(serverPath)) return st; // 远端地址或分离布局（桥与本体不同目录）：不强行拉起
  try { fs.mkdirSync(QUEST_HOME, { recursive: true }); } catch {}
  const logFh = fs.openSync(path.join(QUEST_HOME, 'service-autostart.log'), 'a');
  const child = spawn(process.execPath, [serverPath], {
    detached: true, stdio: ['ignore', logFh, logFh], windowsHide: true,
    env: { ...process.env },
  });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    st = await serviceState();
    if (st === 'ok') return st;
  }
  return st;   // 拉起没成功：工具调用会返回"服务不可达"的明确错误（可查 autostart 日志）
}

async function q(method, pathname, body, timeoutMs = 60000, signal) {
  if (method === 'POST' && isCodex() && !new URL(pathname, BASE).searchParams.get('ws')?.trim()) {
    return { error: 'Codex 写操作必须指定 ws 工作区，避免误用最近活跃工作区' };
  }
  // 首次调用时才确认 / 自举本体（不挡握手，见 ensureQuestService 上方说明）
  const st = await ensureQuestService();
  if (st !== 'ok') {
    serviceReady = null;   // 下次调用重新探
    return st === 'down'
      ? { error: true, message: `quest 服务没在运行（${BASE}），自动拉起也没成功——可查 ${path.join(QUEST_HOME, 'service-autostart.log')}` }
      : { error: true, message: `quest 服务正忙（${BASE} 端口有人应答，但 ${BUSY_WAIT_MS / 1000} 秒内没回话），稍后重试` };
  }
  const strict = body?.strict_success === true || (pathname.startsWith('/api/plan?') && /^(?!strict_success:[ \t]*false[ \t]*\r?$)[ \t]*[\w-]*strict[\w-]*[ \t]*[:：=]/im.test(body.markdown));
  if (strict || body?.requestId !== undefined || body?.jobId || body?.codexReceipt) {
    const info = await q('GET', '/api/ping');
    if (info.error) return info;
    if (strict) {
      if (info.capabilities?.strictSuccess !== true) return {error:'服务不支持 strict_success，未写入或派发'};
      pathname=pathname.replace('/api/','/api/strict/');
    }
    if (pathname.startsWith('/api/spawn/codex?') && (body.sandbox === 'scoped-write' || body.writePaths !== undefined) &&
        !info.capabilities?.codexScopedWrite) return {error:'服务未启用按任务授权写入，未派单'};
    if (pathname.startsWith('/api/spawn/codex?') && body.verification !== undefined &&
        !info.capabilities?.codexWorkerVerification) return {error:'服务不支持工人验收约定，未派单'};
    if (body.role && pathname.startsWith('/api/spawn/codex?') && !info.capabilities?.codexGovernance) return { error: '服务不支持指定岗位，未派单' };
    if (pathname.startsWith('/api/spawn/codex?') && !info.capabilities?.codexWorkers) return { error: '服务不支持 Codex 工人，未派单' };
    if (body.codexReceipt && !info.capabilities?.codexReceipts) return { error: '服务没有启用 Codex 回执，未派单' };
    if (body.jobId && !info.capabilities?.guardedCancel) return { error: '服务不支持 jobId 保护，本次未取消任务' };
    if (body.requestId !== undefined && !info.capabilities?.requestId) return { error: '旧版 Quest 服务不支持安全重试，本次未派单。请先升级服务。' };
  }
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(`${BASE}${pathname}`, {
      method,
      headers: { 'x-quest-token': token(), 'x-quest-bridge-version': BRIDGE_VERSION, 'content-type': 'application/json',
        ...(caller.getStore() ? { 'x-quest-codex-thread': caller.getStore() } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, ac.signal]) : ac.signal,
    });
    const text = await resp.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 2000) }; }
    if (!resp.ok) return { error: true, status: resp.status, ...json };
    return json;
  } catch (e) {
    serviceReady = null;   // 本体掉线了：下次调用重新探活 / 自举
    return { error: true, message: `quest 服务不可达（${BASE}）：${String(e?.message || e)}` };
  } finally { clearTimeout(t); }
}

const ok = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
const fail = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }], isError: true });

// 版本号取自 package.json（2026-12-04：此前硬编码 '0.6.7'，客户端与 Glama 等目录页会把过期版本号原样展示）
function pkgVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'package.json'), 'utf-8'));
    return pkg.version || '0';
  } catch { return '0'; }
}
// Request-local context also covers tools without a by parameter (cancel, probe, files).
const BRIDGE_VERSION = pkgVersion();
const caller = new AsyncLocalStorage();
function questTool(name, description, schema, callback) {
  const handle=(args,extra)=>caller.run(isCodex() ? requestThread(extra) || 'unbound' : null, () => callback(args, extra));
  // Zod's default key stripping could turn a misspelled strict opt-in into a real run.
  if (['quest_plan','quest_run','quest_specify','quest_dispatch'].includes(name)) {
    server.registerTool(name,{description,inputSchema:z.object(schema).strict()},handle);
  } else server.tool(name,description,schema,handle);
}
const server = new McpServer({ name: 'quest', version: BRIDGE_VERSION });

questTool(
  'quest_codex_role',
  '仅 Codex。查询当前线程在本工作区的身份、人设、权限和申请。常驻子岗位由独立线程本人用 requestRole 申请，例如 reviewer。一次性 quest_spawn 不创建岗位申请。新工作区可核实的首个本地用户线程首次派工或申请 main 时自动登记。换届或身份无法核实时由用户批准，子岗位由主对话审核。主对话查询 delegations，核实后传 gateId 及 decision=approve/reject，或用 revokeThread 撤销子岗位。禁止自批。',
  { ws: z.string().min(1), requestRole: z.enum(Object.keys(personas)).optional(),
    gateId: z.string().uuid().optional(), decision: z.enum(['approve','reject']).optional(),
    revokeThread: z.string().uuid().optional() },
  async ({ ws, ...body }, extra) => {
    if (!requestThread(extra)) return fail({ error: 'codex-thread-required' });
    if (body.decision || body.gateId || body.revokeThread) {
      const info = await q('GET', '/api/ping');
      if (!info.capabilities?.codexDelegation) return fail({ error: 'codex-delegation-unavailable' });
    }
    const r = await q('POST', '/api/codex/role?ws=' + encodeURIComponent(ws), body);
    return r.error ? fail(r) : ok(r);
  },
);
questTool(
  'quest_team',
  '仅 Codex。主对话按需 create 工作组（name、purpose），update 改名或职责，assign 给已登记子线程分配专业人设，remove 移出，merge 并入 targetId 或 archive 封存。合并保留原目录，重复成员沿用目标组人设。list 查询，子线程仅见自己的活跃组。分组不授予权限。',
  { ws: z.string().min(1), action: z.enum(['create','list','assign','remove','update','merge','archive']),
    teamId: z.string().uuid().optional(), targetId: z.string().uuid().optional(), threadId: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(80).optional(), purpose: z.string().trim().min(1).max(2000).optional(),
    persona: z.string().trim().min(1).max(2000).optional() },
  async ({ ws, ...body }, extra) => {
    if (!requestThread(extra)) return fail({ error: 'codex-thread-required' });
    const info = await q('GET', '/api/ping');
    if (!info.capabilities?.codexTeams) return fail({ error: 'codex-teams-unavailable' });
    const r = await q('POST', '/api/codex/team?ws=' + encodeURIComponent(ws), body);
    return r.error ? fail(r) : ok(r);
  },
);
questTool(
  'quest_codex_review',
  '登记审核意见，仅已授权 reviewer 可用。必须核对 node 与 jobId，不能审核自己提交的任务。不会改写机器判定。',
  { ws: z.string().min(1), node: z.string().min(1), jobId: z.string().min(1),
    opinion: z.enum(['pass', 'changes', 'uncertain']), evidence: z.string().trim().min(1).max(3000) },
  async ({ ws, ...body }, extra) => {
    if (!requestThread(extra)) return fail({ error: 'codex-thread-required' });
    const r = await q('POST', '/api/codex/review?ws=' + encodeURIComponent(ws), body);
    return r.error ? fail(r) : ok(r);
  },
);

const receiptMode = z.enum(['pull', 'queue', 'resume']).optional()
  .describe('仅在用户要求原线程续接时选 resume（排队并尝试唤醒）或 queue（只排队）。默认拉取，计划同线程派发继承计划设置。');
function route(extra, by, mode) {
  const id = requestThread(extra);
  const target = by?.trim() || defaultBy(extra);
  if (id && target !== 'codex:' + id) return { error: '署名与当前 Codex 线程不符，未提交' };
  if (mode && mode !== 'pull') {
    if (!id || target !== 'codex:' + id) return { error: '无法验证当前 Codex 线程，未提交。请用 pull 或重新连接支持 _meta.threadId 的客户端。' };
    return { dispatchedBy: target, codexReceipt: mode };
  }
  return { dispatchedBy: target };
}
const requestKey = z.string().regex(/^[a-zA-Z0-9._:-]{1,128}$/).optional()
  .describe('每次新派单生成唯一 ID，响应丢失时用原 ID 和原参数重试，主动重跑换新 ID');
questTool(
  'quest_capabilities',
  '检查当前 MCP 桥、运行中的 Quest 服务和回执能力，不派单、不消费未读。',
  {},
  async (_, extra) => {
    const r = await q('GET', '/api/ping');
    if (r.error) return fail(r);
    const workerAvailable = !!requestThread(extra) && !!r.capabilities?.codexWorkers;
    return ok({
      bridgeVersion: BRIDGE_VERSION, serviceVersion: r.questVersion,
      client: isCodex() ? 'codex' : server.server.getClientVersion()?.name,
      strictSuccess: r.capabilities?.strictSuccess === true, capabilities: r.capabilities || {}, legacy: !r.capabilities,
      defaultBy: defaultBy(extra), receipt: isCodex() ? 'pull' : 'client-dependent',
      threadBound: !!requestThread(extra),
      codexWake: requestThread(extra) && r.capabilities?.codexReceipts ? 'opt-in-best-effort' : false, spawnTarget: isCodex() ? (workerAvailable ? 'codex' : null) : 'dsh',
      spawnTargets: isCodex() ? (workerAvailable ? ['codex'] : []) : ['dsh'],
    });
  },
);

questTool(
  'quest_receipts',
  '读取当前 Codex 线程的任务回执。给 receiptId 取整批，省略取最近 25 条。queued 仅表示入队，owner-active 表示已有写入者，fetchedAt 只表示原线程按 ID 取过回执。需用 quest_wait 复核当前结果。',
  { receiptId: z.string().regex(/^[a-f0-9]{32}$/).optional(), ws: z.string().optional() },
  async ({ receiptId, ws }, extra) => {
    const threadId = requestThread(extra);
    if (!threadId) return fail({ error: '缺少请求级 Codex 线程身份，请按工作区和节点查询 quest_wait' });
    const params = new URLSearchParams({ threadId });
    if (receiptId) params.set('receiptId', receiptId);
    if (ws) params.set('ws', ws);
    const result = await q('GET', '/api/codex-receipts?' + params);
    return result.error ? fail(result) : ok(result);
  },
);

questTool(
  'quest_plan',
  '写入任务线 plan.md（多节点流水线：依赖链 after、条件分支 when、自动修复 auto_fix、盯梢 watch_rules、WSL 车道 shell、冻结策略 freeze_on）。Codex 可按目标精简，无固定阶段。独立新一轮用新 ID，整体替换并存档旧版，保留未完成工作及所需依赖。支持 codexCompletedArchive 时移出 completed 无需审批。运行中不能移出，其他非 completed 遇 409 先核对，确认放弃再按权限带 force:true 提交，不盲重试。写完查状态，按授权派发尚未启动的就绪链头，完成后核验产物。★节点格式（解析器只认这个，散文式 Markdown 会解析出 0 个节点）：每个节点以字面行 ---node: 节点id--- 开头，字段用行首裸 key（不要列表符号/反引号）：command: 完整命令行｜cwd: 工作目录｜success: 判据关键词(纯ASCII)｜expect_minutes: 估时｜after: 上游节点id逗号分隔｜auto_fix: true｜handoff: | 后跟缩进交接(角色/验证什么/指标/产物在哪/坑)。★意图节点：代码没写好时可不写 command，改写 intent: <要做什么一句话>——节点成 draft 状态上画布，派子对话按 handoff 施工后 quest_specify 回填命令即可派发（别因为"代码还没写"就绕开 plan 用 run/quick）。★when 条件分支语法（引用格式必须精确，写错会静默跳过下游）：when: 上游id.verdict == ok（或 != / 其它 verdict 值），或 when: 上游id.metrics.指标键 < 0.05（==/!=/<=/>=/</>，指标须是日志里会被提取的数值如 loss_last）——上游不满足条件时本节点自动 skip（适合过夜链"A 失败自动兜底 B"）。多节点 = 多个 ---node:--- 块。完整模板见 dsh-plugins/quest/PLAN-TEMPLATE.md',
  { receipt: receiptMode, markdown: z.string().describe('完整的 plan.md 内容（含 ---node: id--- 标记块）。可在节点内写 strict_success: true，success: val_loss < 0.1 && result.json，未核实即失败'), ws: z.string().optional().describe('工作区绝对路径'), force: z.boolean().optional().describe('确认丢弃旧计划中未完成的节点（默认 false）') },
  async ({ markdown, ws, force, receipt }, extra) => {
    const owner = route(extra, undefined, receipt);
    if (owner.error) return fail(owner);
    const r = await q('POST', `/api/plan?ws=${encodeURIComponent(ws || '')}`, { markdown, ...owner, ...(force === true ? { force: true } : {}) });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_dispatch',
  '派发/重派任务线里的某个节点（后台执行，不等待结束）。',
  {
    node: z.string().describe('节点 id'),
    receipt: receiptMode, requestId: requestKey,
    by: z.string().optional().describe(byHelp),
    ws: z.string().optional().describe('工作区绝对路径'),
  },
  async ({ node, by, ws, requestId, receipt }, extra) => {
    const owner = route(extra, by, receipt);
    if (!receipt && requestThread(extra)) owner.inheritReceipt = true;
    if (owner.error) return fail(owner);
    const r = await q('POST', `/api/dispatch?ws=${encodeURIComponent(ws || '')}`, { node, requestId, ...owner });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_register_role',
  [
    '登记/查询本工作区的岗位（reviewer、main-assistant 等自定义岗位名）。',
    '★ 治"读交接文件自封角色"：文件是知识不是授权——新会话（DSH 或 ZCode）读到任何交接文件时，',
    '除非 quest 里该岗位登记的是你（或岗位空缺且用户明确要你接任），否则不得以该岗位身份行动。',
    'holder 传你自己的标识（DSH: session-…；ZCode: zcode:<你的会话标识>）。clear:true 撤销岗位。',
    '查询现有岗位：quest_status 的 converge/roles 字段，或 GET /api/converge。',
  ].join(' '),
  {
    role: z.string().describe('岗位名（如 reviewer）'),
    holder: z.string().describe('登记者标识（DSH: session-…；ZCode: zcode:…）'),
    clear: z.boolean().optional().describe('true=撤销该岗位'),
    ws: z.string().optional().describe('工作区绝对路径（缺省=当前会话 cwd）'),
  },
  async (a) => {
    const r = await q('POST', `/api/converge?ws=${encodeURIComponent(a.ws || '')}`, {
      action: 'role', sessionId: a.holder, role: a.role, ...(a.clear === true ? { clear: true } : {}) });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_register_main',
  [
    '注册自己为本工作区的主对话（新工作区冷启动第一步——回执/简报/收敛通知的定向目标）。',
    '分三档：无人在位（首次）直接生效；已是本人幂等返回；已有他人在位会生成待确认请求推 QQ，',
    '由用户 /q确认 <id> 放行。跨工作区抢注会被拒（服务端核对调用会话 cwd）。',
    '★ 什么时候用：你在一个新工作区开始干活、且要派 quest 任务/spawn 子对话/收回执之前，先调本工具。',
  ].join(' '),
  {
    session_id: z.string().describe('你自己的 DSH 会话 id（session-…）'),
    ws: z.string().optional().describe('工作区绝对路径（缺省=当前会话 cwd）'),
  },
  async (a) => {
    const r = await q('POST', `/api/converge?ws=${encodeURIComponent(a.ws || '')}`, {
      action: 'main', sessionId: a.session_id });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_specify',
  [
    '意图节点施工回填：把写好的命令（可带 success 判据）回填进 plan 的指定节点。',
    '配合 intent: 用法——主对话写 plan 时只写 intent+handoff+success（不写代码），派子对话施工；',
    '子对话写完脚本后用本工具回填 command，节点从 draft 变 pending，即可 quest_dispatch 或被 after 链拉起。',
  ].join(' '),
  {
    node: z.string().describe('要回填的节点 id'),
    command: z.string().describe('完整命令行（回填后即为该节点的执行命令）'),
    success: z.string().optional().describe('成功判据关键词（可选，同时回填）'),
    by: z.string().optional().describe('施工方署名（如 zcode:glm 或子对话会话 id，留痕用）'),
    ws: z.string().optional().describe('工作区绝对路径'),
  },
  async (a, extra) => {
    const r = await q('POST', `/api/specify?ws=${encodeURIComponent(a.ws || '')}`, { node: a.node, command: a.command, success: a.success, by: a.by || defaultBy(extra) });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_run',
  '快速单发：不写任务线，直接后台跑一个命令（含判定 + 总结 + 通知）。适合已定型的单个长任务。保存 nodeId。Codex 用 quest_wait 取结果，不能假定会话被自动唤醒。',
  {
    command: z.string().describe('完整命令（解释器用绝对路径）'),
    cwd: z.string().describe('工作目录'),
    title: z.string().optional().describe('任务短名'),
    reason: z.string().optional().describe('为什么跑这条命令（门禁挂起时作为审批理由）'),
    expect_minutes: z.number().optional().describe('预计时长（分钟）'),
    handoff: z.string().optional().describe('交接上下文：做什么、看什么指标、异常特征'),
    strict_success: z.boolean().optional().describe('严格验收。success 用 && 连接指标阈值、文件、引号日志标记。任何一项未核实即失败，需服务支持 strictSuccess'),
    success: z.string().optional().describe('成功判据（白话即可）：引号关键词 / 文件名通配 / 指标阈值，会被判定器强制核对'),
    auto_fix: z.boolean().optional().describe('失败后是否自动修复'),
    shell: z.enum(['windows', 'wsl']).optional().describe('在 Windows 还是 WSL 里执行'),
    receipt: receiptMode, requestId: requestKey,
    by: z.string().optional().describe(byHelp),
    ws: z.string().optional().describe('工作区绝对路径（缺省用 cwd）'),
  },
  async (a, extra) => {
    const owner = route(extra, a.by, a.receipt);
    if (owner.error) return fail(owner);
    const r = await q('POST', `/api/run?ws=${encodeURIComponent(a.ws || a.cwd)}`, {
      command: a.command, cwd: a.cwd, title: a.title, reason: a.reason,
      expectMinutes: a.expect_minutes, handoff: a.handoff, success: a.success, strict_success:a.strict_success, autoFix: a.auto_fix, shell: a.shell,
      requestId: a.requestId, ...owner,
    });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_notify',
  [
    '点名用户（QQ）：由你决定何时打扰人——只在需要人拍板/确认/汇报重要结果时用。',
    '收尾汇报自动通知；中途节点成败用户已静音（nodeEvents:false）。60 秒冷却。',
    '⚠️ 主对话调用请传 sessionId=自己的 DSH 会话 id（session-…）：MCP 通道不注入调用者身份，不传 sessionId 会按"来源未标识"兜底转交主对话，不会直达用户。',
  ].join(' '),
  {
    message: z.string().describe('给用户的话（≤800 字）：要什么决策/确认什么/结果一句话。'
      + '首行必须带来源标签：ZCode/GLM 等外部 harness 加 "[zx] "，DSH 会话加 "[dsh] "'
      + '（2026-10-17 立：用户在 QQ 要一眼分清谁在说话）'),
    ws: z.string().optional().describe('工作区绝对路径（缺省=当前会话 cwd）'),
    sessionId: z.string().optional().describe('调用者的会话 id（session-…）。主对话点名必传——服务端靠它确认你是主对话；不传会被当"来源未标识"兜底转交主对话。'),
  },
  async (a) => {
    const r = await q('POST', `/api/notify?ws=${encodeURIComponent(a.ws || a.cwd || '')}`, { message: a.message, sessionId: a.sessionId || undefined });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_track',
  [
    '外部任务登记（ZCode/GLM 等不走 quest 执行车道的会话用）：把你正在跑的长活（后台命令/子代理/大块分析）',
    '登记进 quest 账本，quest_status 与 dashboard 全景可见——让"谁在干什么"跨 harness 可见。',
    '开始时 status=running；结束时必须回填 done 或 failed（同 taskId 复用即更新）；中途可 status=note 附备注。',
    '登记≠执行：任务本身在你自己的 harness 里跑，这里只记账。',
  ].join(' '),
  {
    title: z.string().describe('任务短名（做什么，≤120 字）'),
    status: z.enum(['running', 'done', 'failed', 'note']).optional().describe('缺省 running'),
    taskId: z.string().optional().describe('回填/更新时传上一次返回的 taskId'),
    note: z.string().optional().describe('备注（结果一句话/产物路径，≤300 字）'),
    source: z.string().optional().describe('来源标识（如 zcode、glm），缺省 external'),
    ws: z.string().optional().describe('工作区绝对路径（缺省=当前会话 cwd）'),
  },
  async (a) => {
    const r = await q('POST', `/api/track?ws=${encodeURIComponent(a.ws || a.cwd || '')}`, {
      title: a.title, status: a.status, taskId: a.taskId, note: a.note, source: a.source || (isCodex() ? 'codex' : 'zcode'),
    });
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_lit',
  [
    '工具指引（已不做检索）：quest 不再内置文献检索——与 paper-fetch-mcp 的 paper_search 重复，统一归 paper-fetch-mcp。',
    '调用本工具会返回同样的指引文本：用 paper-fetch-mcp 的 paper_search / paper_fetch / paper_fetch_url / paper_fetch_many。',
  ].join(' '),
  {
    query: z.string().describe('检索词（英文效果最好）'),
    source: z.enum(['arxiv', 'crossref', 'openalex']).optional().describe('缺省 arxiv'),
    limit: z.number().optional().describe('1-25，缺省 10'),
  },
  async (a) => {
    // 2026-12-18：文献检索统一归 paper-fetch-mcp；quest_lit 改为工具指引（不再调 /api/lit）。
    return ok([
      'quest_lit 已下线：quest 不再内置文献检索（与 paper-fetch-mcp 的 paper_search 重复），请改用 paper-fetch-mcp（MCP）：',
      '  · paper_search(query, limit, source="crossref"|"openalex") —— 搜论文元数据（标题/作者/年份/venue/DOI）',
      '  · paper_fetch(doi) —— 按 DOI 下 PDF（OA 优先，可提取全文 txt）',
      '  · paper_fetch_url(url) —— 直链下载（arXiv / 机构库）',
      '  · paper_fetch_many(dois) —— 批量，最多 200 条',
      '没装的话：pip install paper-fetch-mcp（或 uvx paper-fetch-mcp）；配置见 https://github.com/Amano-Tooko/paper-fetch-mcp',
      '说明：quest_lit 本来也没有本地文件查找功能——它只做上面的三源在线检索。本地文件搜索请用你环境里的搜索工具。',
    ].join('\n'));
  },
);

questTool(
  'quest_status',
  [
    '查任务线全景。默认 brief（推荐）：只回 当前状态/计数/在跑节点/异常节点/最近完成 —— 几百字符。',
    '要看全部节点明细时才传 verbose:true（大工作区会到几十万字符，慎重）。',
  ].join(' '),
  {
    ws: z.string().optional().describe('工作区绝对路径（缺省=最近活跃工作区）'),
    verbose: z.boolean().optional().describe('true=返回全部节点明细（很大）；缺省=false 只回摘要'),
  },
  async ({ ws, verbose }) => {
    const r = await q('GET', `/api/status?ws=${encodeURIComponent(ws || '')}${isCodex() ? '&peek=1' : ''}`);
    if (r.error) return fail(r);
    if (verbose) return ok(r);
    // brief：省 token 的默认视图（2026-09-15 实测全量 28.9 万字符 → 摘要几百字符）
    const nodes = r.plan?.nodes || [];
    const c = {};
    for (const n of nodes) c[n.status] = (c[n.status] || 0) + 1;
    const line = r.line || {};
    const running = nodes.filter((n) => n.status === 'running')
      .map((n) => ({ id: n.id, shell: n.shell, startedAt: n.startedAt, success: n.success || '' }));
    const bad = nodes.filter((n) => ['failed', 'timeout'].includes(n.status)).slice(0, 8)
      .map((n) => ({ id: n.id, verdict: n.verdict, via: n.via, detail: String(n.judgeDetail || n.detail || '').slice(0, 120) }));
    const planNodes = nodes.filter((n) => n.inPlan)
      .map((n) => ({ id: n.id, status: n.status, verdict: n.verdict || null }));
    return ok({
      workspace: r.plan?.workspace || ws || '', title: r.plan?.title || '',
      line: { active: line.active, counts: line.counts, verdictBuckets: line.verdictBuckets, idleMinutes: line.idleMinutes, quiet: line.quiet, dsh: line.dsh },
      running, bad, pendingDelegations: r.pendingDelegations,
      recent: nodes.filter(n => n.status === 'completed')
        .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))).slice(0, 5)
        .map(({ id, by, verdict, completedAt, codexWorker }) => ({
          id, by, verdict, completedAt, verificationState: codexWorker?.verification?.state,
        })),
      plan: { owner: r.plan?.owner, codexReceipt: r.plan?.codexReceipt, planId: r.plan?.planId, nodes: planNodes, closedAt: r.plan?.closedAt || null },
      unread: (r.unread || []).slice(0, 10),
      totals: { nodes: nodes.length, ...(c || {}) },
      hint: '这是摘要视图；要全部节点明细用 verbose:true，要某个节点日志用 quest_log',
    });
  },
);

// 一次限时请求，服务端按节点唤醒，不消费其他客户端的未读回执。
questTool(
  'quest_wait',
  '按 ws 和节点 ID 取回状态与判定。seconds=0 立即查，默认等 10 秒。等待到期不会终止任务。遇审批、冻结或草稿立即返回。',
  {
    ws: z.string().trim().min(1).describe('派单时的工作区绝对路径'),
    node: z.string().trim().min(1).describe('quest_run 返回的 nodeId 或计划节点 ID'),
    jobId: z.string().min(1).optional().describe('锁定某次执行；节点已重派时返回 job-changed'),
    seconds: z.number().int().min(0).max(25).optional(),
  },
  async ({ ws, node, jobId, seconds = 10 }, { signal }) => {
    const url = '/api/node?' + new URLSearchParams({ ws, node, wait: String(seconds), ...(jobId ? { jobId } : {}) });
    const r = await q('GET', url, undefined, seconds * 1000 + 10000, signal);
    if (signal.aborted) return fail('等待已取消，未取消后台任务');
    if (r.status === 404 && r.error !== 'node-not-found') {
      return fail('当前 Quest 服务不支持 /api/node，请升级并重启服务。可暂用 quest_status 和 quest_log。');
    }
    return r.error || r.id !== node || !r.status ? fail(r) : ok(r);
  },
);

questTool(
  'quest_log',
  '读某个节点正在跑或刚跑完的日志尾部（不执行任何命令）。',
  {
    node: z.string().describe('节点 id'),
    tail: z.number().optional().describe('读取字节数，默认 4096'),
    ws: z.string().optional().describe('工作区绝对路径'),
  },
  async ({ node, tail, ws }) => {
    const r = await q('GET', `/api/log?ws=${encodeURIComponent(ws || '')}&node=${encodeURIComponent(node)}&tail=${tail || 4096}`);
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_probe',
  '诊断探针：同步跑一条白名单命令并取回尾部输出（解释器跑工作区内脚本，或 -c 内联）。"现在就要看这个值"时用。'
    + '车道按命令首词自动判（Linux 绝对路径如 /home/…/bin/python → WSL；盘符 → Windows），不用说明。'
    + '硬上限 30 秒（WSL 车道 25 秒，留中继余量），到点杀整个进程组并返回超时前输出（会标 ⏱）。超时的任务不是探针的事，用 quest_run。',
  {
    command: z.string().describe('诊断命令，如 python -c "print(x.shape)"'),
    cwd: z.string().describe('工作目录'),
    ws: z.string().optional().describe('工作区绝对路径'),
  },
  async ({ command, cwd, ws }) => {
    const r = await q('POST', `/api/probe?ws=${encodeURIComponent(ws || cwd)}`, { command, cwd }, 55000);
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_files',
  '列目录/读文件（支持 Windows 绝对路径与 \\\\wsl$\\Ubuntu\\... UNC 路径，即 WSL 内部文件）。',
  {
    path: z.string().describe('绝对路径'),
    mode: z.enum(['list', 'read']).optional().describe('list 列目录（缺省）/ read 读内容'),
  },
  async ({ path: p, mode }) => {
    const r = await q('GET', `/api/files?mode=${encodeURIComponent(mode || 'list')}&path=${encodeURIComponent(p)}`, undefined, 30000);
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_cancel',
  '人工终止一个正在运行的节点（杀整棵进程树；不触发自动修复）。tag 参数可批量收线（id 含片段的：在跑杀树、pending/frozen 落 cancelled）。',
  {
    node: z.string().optional().describe('节点 id（与 tag 二选一）'),
    jobId: z.string().min(1).optional().describe('单节点取消建议传，拒绝误杀新运行或已结束的进程'),
    tag: z.string().optional().describe('批量收线：节点 id 包含此片段的全部处理'),
    reason: z.string().optional().describe('终止原因（入账本+通知）'),
    ws: z.string().optional().describe('工作区绝对路径'),
  },
  async ({ node, tag, reason, ws, jobId }) => {
    if (tag && jobId) return fail({ error: 'jobId 仅用于单节点取消' });
    const r = await q('POST', `/api/cancel?ws=${encodeURIComponent(ws || '')}`,
      tag ? { tag, reason: reason || `tag 批量收线 ${tag}` } : { node: node || '', jobId, reason: reason || '人工终止' }, 30000);
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_flip',
  [
    '【已禁用直调】(2026-10-09 AI 自翻页事故后加闸)翻页是动全部会话的操作,只允许用户在 QQ 发「/q翻页」执行。',
    '本工具的服务端已拒绝 AI 调用(返回错误)。你觉得该翻页时:用 quest_notify 请示用户,说明理由和建议,由用户决定。',
    '翻页语义(供你向用户解释):归档本工作区全部会话并开新会话,老会话先写 research-state.md 交接。',
  ].join(' '),
  {
    ws: z.string().describe('工作区绝对路径（一般=你的 cwd）'),
    handoff: z.boolean().optional().describe('false=交接已由你写好，跳过提示老会话（推荐流程）；缺省 true'),
  },
  async ({ ws, handoff }) => {
    const r = await q('POST', `/api/flip?ws=${encodeURIComponent(ws || '')}`, { handoff: handoff !== false }, 240000);
    if (r.error) return fail(r);
    return ok({
      ok: r.ok, archived: (r.archived || []).length, matched: r.matched,
      created: r.created, handoff: r.handoff || null, errors: r.errors || [],
      note: '新会话已注入恢复提示（读交接→quest_status→向用户复述确认）。归档不删除：全文在 archive/flip-*.md。',
    });
  },
);

questTool(
  'quest_spawn',
  [
    '明确要求委派时使用。Codex 客户端必须显式传 target=codex，失败后不得改派 DSH。target=codex 独立执行一次 Codex CLI 交接，须传 ws 和唯一 requestId。role 仅限本次，不登记常驻成员。常驻审核员须在自己的独立对话用 quest_codex_role 申请，主对话批准后用 quest_team 归组。默认只读。主对话可在服务启用 codexScopedWrite 时给 worker/fixer 传 sandbox=scoped-write 和 writePaths，按任务限定可交付文件，取消或结束即失效。scoped-write 必填 verification。工人必测用 {checks:[{command,expectedExit}]}，补丁交主对话验收用 parent，此时 delivered 仅代表交付。必要操作受阻或缺少交付证据会判失败，成功也需主对话独立验收。用 quest_wait 查工人线程和简报，quest_log 取报告。以下规则仅限默认的 DSH 子对话：',
    '跑命令用 quest_run/plan 节点（执行者是进程）；一次性检索用你的会话内子代理；主线写码自己干。',
    'handoff 写法同 plan 节点（角色/验证什么/指标与健康范围/产物在哪/坑）；子对话干完调 quest_notify 交结构化简报，简报自动回派发者。',
    'dispatchedBy 可省略：2026-10-09 起服务端缺省自动取本工作区登记主对话（你大概率就是它）。直接用即可。',
  ].join(' '),
  {
    target: z.enum(['dsh', 'codex']).optional(),
    role: z.enum(childRoles).optional().describe('Codex 工人岗位，默认 worker，审核/调研/助理强制只读'),
    sandbox: z.enum(['read-only', 'workspace-write', 'scoped-write']).optional().describe('仅 Codex。默认只读，按任务写入用 scoped-write，workspace-write 仅供旧配置'),
    verification: z.union([z.literal('parent'),z.object({
      checks:z.array(z.object({command:z.string().min(1).max(512),expectedExit:z.number().int().min(0).max(255).optional()}).strict()).min(1).max(8),
    }).strict()]).optional().describe('工人必须执行的命令及预期退出码（默认 0）。仅 scoped-write 可改选 parent，由主对话另行验收。'),
    writePaths: z.array(z.string().min(1).max(241)).min(1).max(16).optional().describe('仅 scoped-write。工作区相对文件或以 / 结尾的已有目录。只复制这些内容到临时副本，禁止删除。'),
    requestId: requestKey, receipt: receiptMode,
    title: z.string().describe('子对话用途短名'),
    handoff: z.string().describe('交接上下文（写法同 plan 节点 handoff）'),
    deadline_minutes: z.number().optional().describe('分钟。DSH 默认 240，Codex 默认 30，可设 1–240 的整数'),
    ws: z.string().optional().describe('工作区绝对路径（一般=你的 cwd）'),
    dispatchedBy: z.string().optional().describe('可省：服务端缺省取本工作区登记主对话'),
  },
  async ({ title, handoff, deadline_minutes, ws, dispatchedBy, target, sandbox, writePaths, verification, requestId, receipt, role }, extra) => {
    // A DSH spawn without dispatchedBy inherits the workspace DSH main. Even an
    // explicit target=dsh cannot route its report to the requesting Codex thread.
    if (isCodex() && target !== 'codex') return fail({
      error: 'codex-cross-spawn-blocked',
      hint: '未派单。Codex 仅允许 target=codex。工人启动失败请检查 Quest 服务的 codexWorker.command，禁止改派 DSH。',
    });
    if (target === 'codex') {
      if (!requestThread(extra) || !requestId || !ws || dispatchedBy !== undefined) {
        return fail({ error: 'Codex 工人需要当前线程元数据、ws 和 requestId，禁止代填派发者' });
      }
      if ((sandbox === 'scoped-write') !== (writePaths !== undefined)) return fail({error:'scoped-write 和 writePaths 必须一起提供'});
      if (sandbox === 'scoped-write' && verification === undefined) return fail({error:'grant-verification-required'});
      const owner = route(extra, undefined, receipt);
      if (owner.error) return fail(owner);
      const r = await q('POST', '/api/spawn/codex?ws=' + encodeURIComponent(ws), {
        title, handoff, sandbox, writePaths, verification, role, requestId, deadlineMinutes: deadline_minutes, ...owner,
      });
      return r.error ? fail(r) : ok(r);
    }
    if (role || sandbox || writePaths || verification || receipt || requestId || /^codex:/i.test(dispatchedBy || '')) return fail({ error: 'Codex 专属参数需要 target=codex' });
    const r = await q('POST', `/api/spawn?ws=${encodeURIComponent(ws || '')}`, {
      title, handoff,
      ...(deadline_minutes ? { deadlineMinutes: deadline_minutes } : {}),
      ...(dispatchedBy ? { dispatchedBy } : {}),
    }, 60000);
    return r.error ? fail(r) : ok(r);
  },
);

questTool(
  'quest_tell',
  [
    '向 quest_spawn 派出的子对话发引导消息（补充指令/修正方向）——绕开 DSH send_message 的父子会话限制。',
    'spawnId 传全称或唯一片段；queue 语义（它忙则排队）。',
  ].join(' '),
  {
    spawnId: z.string().describe('目标子对话 spawnId（quest_status 的 spawned 区可查；片段即可）'),
    message: z.string().describe('引导消息'),
    ws: z.string().optional().describe('工作区绝对路径'),
  },
  async ({ spawnId, message, ws }) => {
    const r = await q('POST', `/api/tell?ws=${encodeURIComponent(ws || '')}`, { spawnId, message }, 20000);
    return r.error ? fail(r) : ok(r);
  },
);

// 先握手、后管本体（2026-11-29，见 ensureQuestService 上方说明）：握手不依赖 quest 服务，
// 本体再忙也不挡 DSH / ZCode 这些 MCP 客户端拿到工具清单。自举放到首次工具调用时做，
// 这里只在后台顺手探一次（npm 分发零配置：注册一次 MCP，本体随首个会话自动常驻）。
await server.connect(new StdioServerTransport());
ensureQuestService();
