export interface QuestDetail {
  summary?: string
  command?: string
  via?: string
  exitCode?: number | null
  runSeconds?: number | null
  startedAt?: string
  endedAt?: string
  workspace?: string
  wsKey?: string
  status?: string
  verdict?: string
}

let cache: Promise<Record<string, QuestDetail>> | null = null

/**
 * 可选增强：public/data/quest-details.json（由 scripts/build-quest-details.mjs 从 quest 控制台 /api/status 抓取）
 * 以 tree-data.json 的 nodes[] 全局索引为键。缺失时返回空对象，页面仍可用年报数据。
 */
export function loadQuestDetails(): Promise<Record<string, QuestDetail>> {
  if (cache) return cache
  cache = (async () => {
    try {
      const res = await fetch(new URL('data/quest-details.json', document.baseURI).toString())
      if (!res.ok) return {}
      return (await res.json()) as Record<string, QuestDetail>
    } catch {
      return {}
    }
  })()
  return cache
}
