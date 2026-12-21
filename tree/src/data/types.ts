export interface RawNode {
  /** unix ms timestamp */
  t: number
  /** measured run seconds (0 for external / unknown) */
  s: number
  /** 0 ok / 1 suspect / 2 failed / 3 cancelled / 4 open */
  v: number
  /** index into domains[] */
  d: number
  /** node id / title */
  i: string
  /** sanitized short summary (<=110 chars) */
  m: string
  /** external registration: not counted in machine hours */
  x?: number
}

export interface Domain {
  id: string
  name: string
  color: string
  count: number
  hours: number
}

export interface TreeMeta {
  year: number
  from: string
  to: string
  total: number
  ok: number
  okRate: number
  hours: number
  workspaces: number
  longest: number
  external: number
  weeks: { week: string; n: number }[]
  generatedAt: string
}

export interface TreeData {
  meta: TreeMeta
  domains: Domain[]
  nodes: RawNode[]
}
