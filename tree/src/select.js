export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cleanSummary(s, max = 230) {
  let t = String(s || '')
    .replace(/\r/g, '')
    .replace(/[`*_#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > max) t = t.slice(0, max) + '…';
  return t || '—';
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return s + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm ' + (s % 60) + 's';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h + 'h ' + m + 'm';
}

export function fmtDate(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 从 nodes 里确定性地抽取 CARD_COUNT 张「节点拍立得」：
 *   1) 每个方向至少 domainQuota 张（成功优先、耗时降序）
 *   2) 全局最长若干
 *   3) 固定种子洗牌补齐
 */
export function selectCards(tree, cfg) {
  const nodes = tree.nodes;
  const domains = tree.domains || [];
  const rnd = mulberry32(cfg.seed);
  const byDom = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const d = nodes[i].d;
    if (!byDom.has(d)) byDom.set(d, []);
    byDom.get(d).push(i);
  }
  const picked = new Set();
  for (let d = 0; d < domains.length; d++) {
    const idxs = byDom.get(d) || [];
    const sorted = [...idxs].sort((a, b) => {
      const na = nodes[a], nb = nodes[b];
      const va = na.v === 0 ? 0 : 1, vb = nb.v === 0 ? 0 : 1;
      if (va !== vb) return va - vb;
      return (nb.s || 0) - (na.s || 0);
    });
    for (let k = 0; k < Math.min(cfg.domainQuota, sorted.length); k++) picked.add(sorted[k]);
  }
  // 全局最长若干
  const bySec = [...nodes.keys()].sort((a, b) => (nodes[b].s || 0) - (nodes[a].s || 0));
  let added = 0;
  for (const i of bySec) {
    if (added >= 10 || picked.size >= cfg.count) break;
    if (!picked.has(i)) { picked.add(i); added++; }
  }
  // 洗牌补齐
  const rest = [...nodes.keys()].filter((i) => !picked.has(i));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  for (const i of rest) {
    if (picked.size >= cfg.count) break;
    picked.add(i);
  }
  return [...picked].map((idx) => ({ ...nodes[idx], _idx: idx }));
}
