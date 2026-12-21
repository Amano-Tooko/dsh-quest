#!/usr/bin/env node
// 生成「年度圣诞树」彩蛋所需的三个数据文件（全部来自本机 quest，不写死任何业务数据）。
// 用法：node scripts/build-tree-data.mjs [--out public/data] [--year 2026] [--base http://127.0.0.1:3110] [--quest-home <dir>]
// 需要 Node >= 20；令牌从 <quest-home>/.token 读取，不进仓库、不进前端。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TECH_RULES } from '../../lib/tech-radar.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const argVal = (name, def) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}

const QUEST_HOME = argVal('--quest-home', process.env.QUEST_HOME || path.join(os.homedir(), '.dsh', 'quests'))
const BASE = argVal('--base', process.env.QUEST_API || 'http://127.0.0.1:3110').replace(/\/+$/, '')
const OUT = path.resolve(argVal('--out', path.join(HERE, '..', 'public', 'data')))
const YEAR = Number(argVal('--year', new Date().getFullYear()))

const token = fs.readFileSync(path.join(QUEST_HOME, '.token'), 'utf8').trim()

async function api(pathname) {
  const r = await fetch(BASE + pathname, { headers: { 'x-quest-token': token }, signal: AbortSignal.timeout(120000) })
  if (!r.ok) throw new Error(`quest API ${pathname} → HTTP ${r.status}`)
  return r.json()
}

const PALETTE = ['#e8b84a', '#35c48f', '#4d9be6', '#e06c75', '#b07de0', '#5bc0be', '#e59a57', '#86c06c', '#d96aa7', '#8a9bb5', '#f2d16b', '#7dd3fc']

// 方向归并规则与 quest 控制台 tech-radar 共用 ~/.dsh/quests/tech-radar-domains.json
let customRules = []
try {
  const rawRules = JSON.parse(fs.readFileSync(path.join(QUEST_HOME, 'tech-radar-domains.json'), 'utf8'))
  if (Array.isArray(rawRules)) customRules = rawRules.filter((r) => r && r.id && r.name && r.pattern).map((r) => ({ id: r.id, name: r.name, re: new RegExp(r.pattern, 'i') }))
} catch { /* 没有自定义规则就按工作区目录名分组 */ }

const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
const stripMd = (s) => String(s || '')
  .replace(/\r/g, '')
  .replace(/[`*_#>]/g, ' ')
  .replace(/[ \t]+/g, ' ')
  .trim()

function verdictCode(n) {
  const v = String(n.verdict || '').toLowerCase()
  if (v === 'ok') return 0
  if (v === 'suspect') return 1
  if (v === 'cancelled') return 3
  if (['crashed', 'timeout', 'startup-failed', 'preflight-failed', 'failed', 'error', 'aborted'].includes(v)) return 2
  if (String(n.status || '') === 'cancelled') return 3
  return 4
}

function isoWeek(ts) {
  const d = new Date(ts)
  const dow = (d.getUTCDay() + 6) % 7
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow))
  return mon.toISOString().slice(0, 10)
}

async function pool(items, concurrency, fn) {
  let i = 0
  const out = new Array(items.length)
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) {
      const k = i++
      if (k >= items.length) return
      try { out[k] = await fn(items[k], k) } catch (e) { out[k] = { error: String((e && e.message) || e) } }
    }
  })
  await Promise.all(workers)
  return out
}

/* —— 选卡：与 src/data/select.ts 一致（同一份数据 → 同一批 140 张卡，按 nodes[] 索引对应） —— */
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function selectFeaturedNodes(data, count = 140) {
  const { nodes, domains } = data
  const DOMAIN_QUOTA = 12
  const CARD_SEED = 20261225
  const chosen = []
  const seen = new Set()
  const perDomain = new Map()
  const add = (idx) => {
    if (idx < 0 || idx >= nodes.length || seen.has(idx)) return false
    seen.add(idx)
    chosen.push(idx)
    perDomain.set(nodes[idx].d, (perDomain.get(nodes[idx].d) ?? 0) + 1)
    return true
  }
  const byDomain = domains.map(() => [])
  for (let i = 0; i < nodes.length; i++) {
    const d = nodes[i].d
    if (d >= 0 && d < byDomain.length) byDomain[d].push(i)
  }
  for (const list of byDomain) {
    list.sort((a, b) => {
      const ka = nodes[a].v === 0 ? 0 : 1
      const kb = nodes[b].v === 0 ? 0 : 1
      if (ka !== kb) return ka - kb
      if (nodes[b].s !== nodes[a].s) return nodes[b].s - nodes[a].s
      return a - b
    })
  }
  for (let d = 0; d < domains.length; d++) add(byDomain[d][0] ?? -1)
  for (let d = 0; d < domains.length; d++) {
    if ((perDomain.get(d) ?? 0) >= DOMAIN_QUOTA) continue
    for (const idx of byDomain[d]) {
      if (chosen.length >= count) break
      if ((perDomain.get(d) ?? 0) >= DOMAIN_QUOTA) break
      add(idx)
    }
  }
  const byDuration = nodes.map((_, i) => i).sort((a, b) => nodes[b].s - nodes[a].s || a - b)
  for (const i of byDuration.slice(0, 24)) {
    if (chosen.length >= count) break
    add(i)
  }
  const rng = mulberry32(CARD_SEED)
  const poolIdx = nodes.map((_, i) => i)
  for (let i = poolIdx.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[poolIdx[i], poolIdx[j]] = [poolIdx[j], poolIdx[i]]
  }
  for (const i of poolIdx) {
    if (chosen.length >= count) break
    add(i)
  }
  return chosen.slice(0, count)
}

console.log('[quest-tree] quest API:', BASE, '| QUEST_HOME:', QUEST_HOME, '| year:', YEAR)
const workspaces = (await api('/api/workspaces')).workspaces || []
const aws = workspaces.filter((w) => !w.junk && w.nodes > 0)
console.log('[quest-tree] workspaces:', workspaces.length, '→ using', aws.length)
const statuses = await pool(aws, 6, (w) => api('/api/status?ws=' + encodeURIComponent(w.wsKey || w.workspace)))
console.log('[quest-tree] status fetched')

const raw = []
let wsOk = 0
for (let wi = 0; wi < aws.length; wi++) {
  const w = aws[wi]
  const st = statuses[wi]
  if (!st || st.error) continue
  wsOk++
  const wsPath = w.workspace || w.wsKey || ''
  let domId = ''
  let domName = ''
  const custom = customRules.find((r) => r.re.test(w.wsKey + ' ' + wsPath))
  if (custom) { domId = custom.id; domName = custom.name }
  else {
    const base = (wsPath || w.wsKey).replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || w.wsKey
    domId = 'ws:' + normPath(wsPath || w.wsKey)
    domName = base
  }
  const nodes = (st.plan && st.plan.nodes) || []
  for (const n of nodes) {
    const hasRun = n.verdict || n.startedAt || n.endedAt || ['completed', 'failed', 'cancelled', 'running'].includes(n.status)
    if (!hasRun) continue
    const ts = Date.parse(n.endedAt || n.startedAt || n.lastEventAt || '')
    if (!Number.isFinite(ts)) continue
    if (new Date(ts).getUTCFullYear() !== YEAR) continue
    const summary = String(n.summary || n.judgeDetail || n.intent || '')
    raw.push({
      id: n.id, ts, sec: Number(n.runSeconds || 0) || 0, v: verdictCode(n),
      status: n.status || '', verdict: n.verdict || '',
      summary, command: n.command || '', via: n.via || '', exitCode: n.exitCode ?? null,
      startedAt: n.startedAt || '', endedAt: n.endedAt || '', workspace: wsPath, wsKey: w.wsKey || wsPath,
      domainId: domId, domainName: domName,
      m: stripMd(summary).replace(/\s+/g, ' ').slice(0, 110),
    })
  }
}
console.log('[quest-tree] nodes collected:', raw.length, '(workspaces with status:', wsOk + ')')
if (!raw.length) { console.error('No nodes found for year', YEAR); process.exit(1) }

// —— 方向桶：按节点数排序取前 10 个，其余归 _other ——
const buckets = new Map()
for (const n of raw) {
  let b = buckets.get(n.domainId)
  if (!b) { b = { id: n.domainId, name: n.domainName, nodes: 0, sec: 0, ok: 0 }; buckets.set(n.domainId, b) }
  b.nodes++; b.sec += n.sec; if (n.v === 0) b.ok++
}
const sorted = [...buckets.values()].sort((a, b) => b.nodes - a.nodes)
const MAXD = 10
const top = sorted.slice(0, MAXD)
const rest = sorted.slice(MAXD)
const domains = top.map((b, i) => ({ id: b.id, name: b.name, color: PALETTE[i % PALETTE.length], nodes: b.nodes, hours: +(b.sec / 3600).toFixed(1), okRate: +(b.ok / b.nodes * 100).toFixed(1) }))
const otherCount = rest.reduce((a, b) => a + b.nodes, 0)
if (otherCount >= 5) domains.push({ id: '_other', name: `其他工作区(${rest.length})`, color: '#6b7f95', nodes: otherCount, hours: +(rest.reduce((a, b) => a + b.sec, 0) / 3600).toFixed(1), okRate: +(rest.reduce((a, b) => a + b.ok, 0) / otherCount * 100).toFixed(1) })
const domIndex = new Map(domains.map((d, i) => [d.id, i]))
for (const n of raw) n.d = domIndex.has(n.domainId) ? domIndex.get(n.domainId) : domIndex.get('_other') ?? 0

// —— 关键词矩阵（TECH_RULES × domains，全部来自节点内容匹配，不写死次数）——
const techs = TECH_RULES.map((t) => ({ id: t.id, short: t.short, name: t.name, total: 0 }))
const matrix = domains.map(() => techs.map(() => 0))
for (const n of raw) {
  const hay = n.id + ' ' + n.command + ' ' + n.summary
  for (let ti = 0; ti < TECH_RULES.length; ti++) {
    if (TECH_RULES[ti].re.test(hay)) { matrix[n.d][ti]++; techs[ti].total++ }
  }
}
const keywords = {}
domains.forEach((d, di) => {
  keywords[d.id] = techs.map((t, ti) => ({ short: t.short, name: t.name, count: matrix[di][ti] })).sort((a, b) => b.count - a.count || a.short.localeCompare(b.short))
})

// —— 每周节奏：ISO 周（周一起），补齐空周 ——
const wkMap = new Map()
for (const n of raw) {
  const wk = isoWeek(n.ts)
  let e = wkMap.get(wk)
  if (!e) { e = { week: wk, total: 0, byDomain: {} }; wkMap.set(wk, e) }
  e.total++
  const did = domains[n.d].id
  e.byDomain[did] = (e.byDomain[did] || 0) + 1
}
let weeks = [...wkMap.values()].sort((a, b) => a.week.localeCompare(b.week))
if (weeks.length > 1) {
  const filled = []
  for (let d = new Date(weeks[0].week + 'T00:00:00Z'); d <= new Date(weeks[weeks.length - 1].week + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 7)) {
    const key = d.toISOString().slice(0, 10)
    filled.push(wkMap.get(key) || { week: key, total: 0, byDomain: {} })
  }
  weeks = filled
}
for (const w of weeks) for (const d of domains) if (!(d.id in w.byDomain)) w.byDomain[d.id] = 0

// —— 汇总 meta（tree-data 的 schema 与 src/data/types.ts 对齐）——
const tsList = raw.map((n) => n.ts)
const fromMs = Math.min(...tsList)
const toMs = Math.max(...tsList)
const fromISO = new Date(fromMs).toISOString()
const toISO = new Date(toMs).toISOString()
const okCount = raw.filter((n) => n.v === 0).length
const totalHours = +(raw.reduce((a, n) => a + n.sec, 0) / 3600).toFixed(1)
const generatedAt = new Date().toISOString()
const meta = {
  year: YEAR, from: fromISO, to: toISO,
  total: raw.length, ok: okCount,
  okRate: +(okCount / raw.length * 100).toFixed(1),
  hours: totalHours, workspaces: wsOk,
  longest: Math.round(Math.max(...raw.map((n) => n.sec))),
  external: 0,
  weeks: weeks.map((w) => ({ week: w.week, n: w.total })),
  generatedAt,
}
const treeDomains = domains.map((d) => ({ id: d.id, name: d.name, color: d.color, count: d.nodes, hours: d.hours }))
const treeNodes = raw.map((n) => ({ i: n.id, m: n.m, t: n.ts, s: n.sec, v: n.v, d: n.d }))
const treeData = { meta, domains: treeDomains, nodes: treeNodes }

// —— 选卡 & 详情（键 = tree-data.json nodes[] 的全局索引，页面 extras[String(pinned)] 用） ——
const selected = selectFeaturedNodes(treeData, 140)
const details = {}
for (const idx of selected) {
  const n = raw[idx]
  details[String(idx)] = {
    summary: n.summary.slice(0, 2000), command: n.command, via: n.via, exitCode: n.exitCode,
    runSeconds: n.sec, startedAt: n.startedAt, endedAt: n.endedAt, workspace: n.workspace, wsKey: n.wsKey,
    status: n.status, verdict: n.verdict,
  }
}

// —— direction-report（schema 与 src/data/report.ts / CleanOverlay 对齐；flows 不再使用，留空） ——
const report = {
  meta: { span: `${fromISO.slice(0, 10)} ~ ${toISO.slice(0, 10)}`, generatedAt, totalNodes: raw.length, totalHours, okRate: meta.okRate, workspaceCount: wsOk },
  domains: domains.map((d) => ({ id: d.id, name: d.name, nodes: d.nodes, hours: d.hours, color: d.color })),
  techs: techs.map((t) => ({ id: t.id, short: t.short, name: t.name })),
  weeks, keywords, flows: {},
}

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'tree-data.json'), JSON.stringify(treeData))
fs.writeFileSync(path.join(OUT, 'direction-report.json'), JSON.stringify(report))
fs.writeFileSync(path.join(OUT, 'quest-details.json'), JSON.stringify(details))
console.log('[quest-tree] wrote', OUT)
console.log('  meta:', JSON.stringify({ year: meta.year, total: meta.total, ok: meta.ok, okRate: meta.okRate, hours: meta.hours, workspaces: wsOk, weeks: weeks.length }))
console.log('  domains:', domains.map((d) => `${d.name}(${d.nodes})`).join(', '))
console.log('  selected cards:', selected.length, '| techs:', techs.length, '| weeks:', weeks.length)
console.log('QUEST_TREE_DATA_DONE')
