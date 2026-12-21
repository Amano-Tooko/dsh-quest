#!/usr/bin/env node
// build-tree-data.mjs —— 从本机 quest 服务生成「年度圣诞树」所需的三个数据文件。
// 用法： node scripts/build-tree-data.mjs [--out public/data] [--year 2026] [--base http://127.0.0.1:3110] [--quest-home <dir>]
// 只用 Node 内置 fetch（Node >= 20）。令牌来自 <quest-home>/.token，不写进仓库。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TECH_RULES } from '../../lib/tech-radar.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const argVal = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};

const QUEST_HOME = argVal('--quest-home', process.env.QUEST_HOME || path.join(os.homedir(), '.dsh', 'quests'));
const BASE = argVal('--base', process.env.QUEST_API || 'http://127.0.0.1:3110').replace(/\/+$/, '');
const OUT = path.resolve(argVal('--out', path.join(HERE, '..', 'public', 'data')));
const YEAR = Number(argVal('--year', new Date().getFullYear()));

const token = fs.readFileSync(path.join(QUEST_HOME, '.token'), 'utf8').trim();

async function api(pathname) {
  const r = await fetch(BASE + pathname, { headers: { 'x-quest-token': token } });
  if (!r.ok) throw new Error(`quest API ${pathname} → HTTP ${r.status}`);
  return r.json();
}

const PALETTE = ['#e8b84a', '#35c48f', '#4d9be6', '#e06c75', '#b07de0', '#5bc0be', '#e59a57', '#86c06c', '#d96aa7', '#8a9bb5', '#f2d16b', '#7dd3fc'];

// 方向归类规则（与 quest 控制台 tech-radar 共用 tech-radar-domains.json）
let customRules = [];
try {
  const raw = JSON.parse(fs.readFileSync(path.join(QUEST_HOME, 'tech-radar-domains.json'), 'utf8'));
  if (Array.isArray(raw)) customRules = raw.filter((r) => r && r.id && r.name && r.pattern).map((r) => ({ id: r.id, name: r.name, re: new RegExp(r.pattern, 'i') }));
} catch { /* 没有自定义规则就用工作区目录名作为方向 */ }

const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const stripMd = (s) => String(s || '')
  .replace(/\r/g, '')
  .replace(/[`*_#>]/g, ' ')
  .replace(/[ \t]+/g, ' ')
  .trim();

function verdictCode(n) {
  const v = String(n.verdict || '').toLowerCase();
  if (v === 'ok') return 0;
  if (v === 'suspect') return 1;
  if (v === 'cancelled') return 3;
  if (['crashed', 'timeout', 'startup-failed', 'preflight-failed', 'failed', 'error', 'aborted'].includes(v)) return 2;
  if (String(n.status || '') === 'cancelled') return 3;
  return 4; // 未结 / draft / pending / running
}

function isoWeek(ts) {
  const d = new Date(ts);
  const dow = (d.getUTCDay() + 6) % 7;
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow));
  return mon.toISOString().slice(0, 10);
}

async function pool(items, concurrency, fn) {
  let i = 0;
  const out = new Array(items.length);
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) {
      const k = i++;
      if (k >= items.length) return;
      try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: String(e && e.message || e) }; }
    }
  });
  await Promise.all(workers);
  return out;
}

console.log('[quest-tree] quest API:', BASE, '| QUEST_HOME:', QUEST_HOME, '| year:', YEAR);
const workspaces = (await api('/api/workspaces')).workspaces || [];
const aws = workspaces.filter((w) => !w.junk && w.nodes > 0);
console.log('[quest-tree] workspaces:', workspaces.length, '→ using', aws.length);

const statuses = await pool(aws, 6, (w) => api('/api/status?ws=' + encodeURIComponent(w.workspace)));
console.log('[quest-tree] status fetched');

// ── 扁平收集节点 + 方向归组 ───────────────────────────────────────────
const raw = [];          // { id, name, summary, command, ts, sec, v, status, ws, domainId, domainName, detail }
let wsOk = 0;
for (let wi = 0; wi < aws.length; wi++) {
  const w = aws[wi];
  const st = statuses[wi];
  if (!st || st.error) continue;
  wsOk++;
  const wsPath = w.workspace || '';
  let domId = '';
  let domName = '';
  const custom = customRules.find((r) => r.re.test(w.wsKey + ' ' + wsPath));
  if (custom) { domId = custom.id; domName = custom.name; }
  else {
    const base = (wsPath || w.wsKey).replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || w.wsKey;
    domId = 'ws:' + normPath(wsPath || w.wsKey);
    domName = base;
  }
  const nodes = (st.plan && st.plan.nodes) || [];
  for (const n of nodes) {
    // 只算真正跑过（有判定 / 有起止时间 / 终态）的节点；draft / 未派发的不算
    const hasRun = n.verdict || n.startedAt || n.endedAt || ['completed', 'failed', 'cancelled', 'running'].includes(n.status);
    if (!hasRun) continue;
    const ts = Date.parse(n.endedAt || n.startedAt || n.lastEventAt || '');
    if (!Number.isFinite(ts)) continue;
    if (new Date(ts).getUTCFullYear() !== YEAR) continue;
    const summary = String(n.summary || n.judgeDetail || n.intent || '');
    raw.push({
      id: n.id, ts, sec: Number(n.runSeconds || 0) || 0, v: verdictCode(n),
      status: n.status || '', verdict: n.verdict || '',
      summary, command: n.command || '', via: n.via || '', exitCode: n.exitCode ?? null,
      startedAt: n.startedAt || '', endedAt: n.endedAt || '', workspace: wsPath,
      domainId: domId, domainName: domName,
      m: stripMd(summary).replace(/\s+/g, ' ').slice(0, 90),
    });
  }
}
console.log('[quest-tree] nodes collected:', raw.length, '(workspaces with status:', wsOk + ')');

if (!raw.length) { console.error('No nodes found for year', YEAR); process.exit(1); }

// 方向桶：按节点数排序，取前 10 个，其余归入 _other
const buckets = new Map();
for (const n of raw) {
  let b = buckets.get(n.domainId);
  if (!b) { b = { id: n.domainId, name: n.domainName, nodes: 0, sec: 0, ok: 0 }; buckets.set(n.domainId, b); }
  b.nodes++; b.sec += n.sec; if (n.v === 0) b.ok++;
}
const sorted = [...buckets.values()].sort((a, b) => b.nodes - a.nodes);
const MAXD = 10;
const top = sorted.slice(0, MAXD);
const rest = sorted.slice(MAXD);
const domains = top.map((b, i) => ({ id: b.id, name: b.name, color: PALETTE[i % PALETTE.length], nodes: b.nodes, hours: +(b.sec / 3600).toFixed(1), okRate: +(b.ok / b.nodes * 100).toFixed(1) }));
const otherCount = rest.reduce((a, b) => a + b.nodes, 0);
if (otherCount >= 5) domains.push({ id: '_other', name: `其他工作区(${rest.length})`, color: '#6b7f95', nodes: otherCount, hours: +(rest.reduce((a, b) => a + b.sec, 0) / 3600).toFixed(1), okRate: +(rest.reduce((a, b) => a + b.ok, 0) / otherCount * 100).toFixed(1) });
const domIndex = new Map(domains.map((d, i) => [d.id, i]));
for (const n of raw) n.d = domIndex.has(n.domainId) ? domIndex.get(n.domainId) : domIndex.get('_other') ?? 0;

// ── 关键词矩阵（TECH_RULES × domains）──────────────────────────────────
const techs = TECH_RULES.map((t) => ({ id: t.id, short: t.short, name: t.name, total: 0 }));
const matrix = domains.map(() => techs.map(() => 0));
for (const n of raw) {
  const hay = n.id + ' ' + n.command + ' ' + n.summary;
  for (let ti = 0; ti < TECH_RULES.length; ti++) {
    if (TECH_RULES[ti].re.test(hay)) { matrix[n.d][ti]++; techs[ti].total++; }
  }
}
const keywords = {};
domains.forEach((d, di) => {
  keywords[d.id] = techs.map((t, ti) => ({ short: t.short, name: t.name, count: matrix[di][ti] })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
});

// ── 每周节奏 ──────────────────────────────────────────────────────────
const wkMap = new Map();
for (const n of raw) {
  const wk = isoWeek(n.ts);
  let e = wkMap.get(wk);
  if (!e) { e = { week: wk, total: 0, byDomain: {} }; wkMap.set(wk, e); }
  e.total++;
  const did = domains[n.d].id;
  e.byDomain[did] = (e.byDomain[did] || 0) + 1;
}
let weeks = [...wkMap.values()].sort((a, b) => a.week.localeCompare(b.week));
if (weeks.length > 1) {
  // 补齐空周（从第一周到本周），让柱状图节奏连续
  const start = new Date(weeks[0].week + 'T00:00:00Z');
  const last = new Date(weeks[weeks.length - 1].week + 'T00:00:00Z');
  const filled = [];
  for (let d = new Date(start); d <= last; d.setUTCDate(d.getUTCDate() + 7)) {
    const key = d.toISOString().slice(0, 10);
    filled.push(wkMap.get(key) || { week: key, total: 0, byDomain: {} });
  }
  weeks = filled;
}

// ── 汇总 meta ─────────────────────────────────────────────────────────
const tsList = raw.map((n) => n.ts);
const from = new Date(Math.min(...tsList)).toISOString().slice(0, 10);
const to = new Date(Math.max(...tsList)).toISOString().slice(0, 10);
const okCount = raw.filter((n) => n.v === 0).length;
const totalHours = +(raw.reduce((a, n) => a + n.sec, 0) / 3600).toFixed(1);
const meta = {
  year: YEAR, from, to,
  total: raw.length, ok: okCount,
  okRate: +(okCount / raw.length * 100).toFixed(1),
  hours: totalHours,
  workspaces: wsOk,
  longest: Math.round(Math.max(...raw.map((n) => n.sec))),
  weeks: weeks.length,
  span: `${from} ~ ${to}`,
  generatedAt: new Date().toISOString(),
};

// ── 落盘 ──────────────────────────────────────────────────────────────
fs.mkdirSync(OUT, { recursive: true });
const treeNodes = raw.map((n) => ({ i: n.id, m: n.m, t: n.ts, s: n.sec, v: n.v, d: n.d }));
const treeData = { meta, domains: domains.map(({ color, ...d }) => ({ ...d, color })), nodes: treeNodes };
const report = { generatedAt: meta.generatedAt, year: YEAR, domains, techs, matrix, weeks, keywords };
const details = {};
for (const n of raw) {
  details[n.id] = {
    summary: n.summary.slice(0, 2000), command: n.command, via: n.via, exitCode: n.exitCode,
    runSeconds: n.sec, startedAt: n.startedAt, endedAt: n.endedAt, workspace: n.workspace,
    status: n.status, verdict: n.verdict,
  };
}
fs.writeFileSync(path.join(OUT, 'tree-data.json'), JSON.stringify(treeData));
fs.writeFileSync(path.join(OUT, 'direction-report.json'), JSON.stringify(report));
fs.writeFileSync(path.join(OUT, 'quest-details.json'), JSON.stringify(details));
console.log('[quest-tree] wrote', OUT);
console.log('  meta:', JSON.stringify(meta));
console.log('  domains:', domains.map((d) => `${d.name}(${d.nodes})`).join(', '));
console.log('  weeks:', weeks.length, 'techs:', techs.length);
console.log('QUEST_TREE_DATA_DONE');
