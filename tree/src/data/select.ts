import type { TreeData } from './types'

/** 可复现的伪随机数（mulberry32） */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const CARD_COUNT = 140
export const CARD_SEED = 20261225
/** 每个阶段性项目（方向）至少挂多少张卡——让十条大标题都露出来 */
export const DOMAIN_QUOTA = 12

/**
 * 选出要挂上树的「节点拍立得」——确定性规则，同数据同结果。
 *  1. 十个阶段性项目（方向）全覆盖：每个方向先取「成功且耗时最长」的代表。
 *  2. 每个方向至少 DOMAIN_QUOTA=12 张：按「成功优先、耗时从长到短」补足。
 *     （这样小方向的大标题也能露出来，而不是被两个大方向淹没。）
 *  3. 再加入全局耗时最长的 24 个节点（不管判定——失败与超时也值得被记住）。
 *  4. 剩余名额用固定种子洗牌从全量里补齐。
 * 返回值为 nodes[] 的全局索引。
 */
export function selectFeaturedNodes(data: TreeData, count = CARD_COUNT): number[] {
  const { nodes, domains } = data
  const chosen: number[] = []
  const seen = new Set<number>()
  const perDomain = new Map<number, number>()

  const add = (idx: number) => {
    if (idx < 0 || idx >= nodes.length || seen.has(idx)) return false
    seen.add(idx)
    chosen.push(idx)
    const d = nodes[idx].d
    perDomain.set(d, (perDomain.get(d) ?? 0) + 1)
    return true
  }

  // 每个方向的候选顺序：成功优先 → 耗时长的优先 → 索引小优先（完全确定）
  const byDomain: number[][] = domains.map(() => [])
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

  // 1) 每个方向的代表（成功且耗时最长的那一个）
  for (let d = 0; d < domains.length; d++) add(byDomain[d][0] ?? -1)

  // 2) 每个方向补足 quota
  for (let d = 0; d < domains.length; d++) {
    if ((perDomain.get(d) ?? 0) >= DOMAIN_QUOTA) continue
    for (const idx of byDomain[d]) {
      if (chosen.length >= count) break
      if ((perDomain.get(d) ?? 0) >= DOMAIN_QUOTA) break
      add(idx)
    }
  }

  // 3) 全局最长的 24 个
  const byDuration = nodes.map((_, i) => i).sort((a, b) => nodes[b].s - nodes[a].s || a - b)
  for (const i of byDuration.slice(0, 24)) {
    if (chosen.length >= count) break
    add(i)
  }

  // 4) 固定种子洗牌补齐
  const rng = mulberry32(CARD_SEED)
  const pool = nodes.map((_, i) => i)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  for (const i of pool) {
    if (chosen.length >= count) break
    add(i)
  }
  return chosen.slice(0, count)
}
