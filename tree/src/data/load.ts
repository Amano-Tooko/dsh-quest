import type { TreeData } from './types'

let cache: Promise<TreeData> | null = null

/** 读取 public/data/tree-data.json（2026 年度节点年报） */
export function loadTreeData(): Promise<TreeData> {
  if (cache) return cache
  cache = (async () => {
    const url = new URL('data/tree-data.json', document.baseURI).toString()
    const res = await fetch(url)
    if (!res.ok) throw new Error(`节点年报加载失败（HTTP ${res.status}）`)
    const data = (await res.json()) as TreeData
    if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.domains) || !data.meta) {
      throw new Error('节点年报格式不正确')
    }
    return data
  })()
  cache.catch(() => {
    cache = null
  })
  return cache
}
