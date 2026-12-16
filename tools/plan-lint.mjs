#!/usr/bin/env node
// plan-lint.mjs — validate a quest plan.md before calling quest_plan.
// Usage: node tools/plan-lint.mjs [plan.md]
// Exit 0 = ok (warnings allowed), 1 = errors found.
import fs from 'node:fs';
import process from 'node:process';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('-')) || 'plan.md';

let text = '';
try {
  text = fs.readFileSync(file, 'utf8');
} catch (e) {
  console.error(`plan-lint: cannot read ${file}: ${e.message}`);
  process.exit(1);
}

const errors = [];
const warnings = [];
const lines = text.split(/\r?\n/);

/** minimal mirror of server.mjs parsePlan (node blocks + field keys) */
function parsePlan(md) {
  const meta = {};
  const nodes = [];
  const errs = [];
  const ls = String(md || '').split(/\r?\n/);
  let cur = null;
  let handoffMode = false;
  for (const line of ls) {
    const m = line.match(/^---node:\s*(\S+)---\s*$/);
    if (m) {
      if (cur) nodes.push(cur);
      cur = { id: m[1], command: '', intent: '', cwd: '', success: '', expectMinutes: 0,
              after: [], handoff: '', when: '' };
      handoffMode = false;
      continue;
    }
    if (!cur) {
      const kv = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
      if (kv && ['workspace', 'title', 'shell', 'resume_on_boot', 'freeze_on'].includes(kv[1])) {
        meta[kv[1]] = kv[2].trim();
      }
      continue;
    }
    if (handoffMode) {
      if (/^[a-zA-Z_]+:\s/.test(line)) handoffMode = false;
      else { cur.handoff += line + '\n'; continue; }
    }
    const kv = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
    if (!kv) continue;
    const [, k, v] = kv;
    switch (k) {
      case 'command': cur.command = v.trim(); break;
      case 'intent': cur.intent = v.trim(); break;
      case 'cwd': cur.cwd = v.trim(); break;
      case 'expect_minutes': cur.expectMinutes = Number(v) || 0; break;
      case 'success': cur.success = v.trim(); break;
      case 'after': cur.after = v.split(',').map((x) => x.trim()).filter(Boolean); break;
      case 'when': cur.when = v.trim(); break;
      case 'handoff':
        if (v.trim() === '|' || v.trim() === '') handoffMode = true;
        else cur.handoff = v.trim() + '\n';
        break;
      default: break;
    }
  }
  if (cur) nodes.push(cur);
  return { meta, nodes, errors: errs };
}

const { meta, nodes } = parsePlan(text);

if (!nodes.length) {
  errors.push('没有解析到任何节点：每段必须以字面行 ---node: <id>--- 开头（不要 Markdown 标题/列表符号）');
}

const seen = new Set();
for (const n of nodes) {
  if (seen.has(n.id)) errors.push(`节点 id 重复：${n.id}`);
  seen.add(n.id);
}
for (const n of nodes) {
  if (!n.command && !n.intent) {
    errors.push(`节点 ${n.id} 缺 command（或 intent: <一句话> 作为意图节点）`);
  }
  if (n.command && !n.success) {
    errors.push(`节点 ${n.id} 有 command 但缺 success（判据关键词/产物/指标）——无法判定，必填`);
  }
  if (!n.command && n.intent && !n.success) {
    warnings.push(`意图节点 ${n.id} 没写 success（回填 command 时建议补上）`);
  }
  if (n.success && !/^[\x00-\x7f]*$/.test(n.success)) {
    warnings.push(`节点 ${n.id} 的 success 含非 ASCII 字符（判定器按关键词匹配，建议用 ASCII 标记）`);
  }
  if (!n.expectMinutes) warnings.push(`节点 ${n.id} 缺 expect_minutes（默认 30 分钟超时护栏）`);
  if (!n.handoff.trim()) warnings.push(`节点 ${n.id} 缺 handoff（给 worker 的交接上下文）`);
  for (const a of n.after) {
    if (!seen.has(a)) errors.push(`节点 ${n.id} 的 after 引用了不存在的节点：${a}`);
  }
  if (n.when) {
    const m = n.when.match(/^([A-Za-z0-9_.-]+)\./);
    if (!m) errors.push(`节点 ${n.id} 的 when 语法可疑：${n.when}（应为 上游id.verdict == ok 或 上游id.metrics.X < 0.05）`);
    else if (!seen.has(m[1])) errors.push(`节点 ${n.id} 的 when 引用了不存在的节点：${m[1]}`);
  }
}

// cycle check over after
const adj = new Map(nodes.map((n) => [n.id, n.after.filter((a) => seen.has(a))]));
const color = new Map();
function dfs(u, stack) {
  color.set(u, 1);
  for (const v of adj.get(u) || []) {
    if (color.get(v) === 1) {
      errors.push(`after 依赖成环：${stack.concat(v).join(' -> ')}`);
    } else if (!color.get(v)) {
      dfs(v, stack.concat(v));
    }
  }
  color.set(u, 2);
}
for (const id of adj.keys()) if (!color.get(id)) dfs(id, [id]);

if (!meta.workspace) warnings.push('plan 头没写 workspace:（cwd 默认依赖它）');

console.log(`plan-lint: ${file} — ${nodes.length} nodes, ${errors.length} errors, ${warnings.length} warnings`);
for (const w of warnings) console.log(`  ⚠️  ${w}`);
for (const e of errors) console.log(`  ❌  ${e}`);
if (!errors.length) console.log('✅ plan.md is valid');

process.exit(errors.length ? 1 : 0);
