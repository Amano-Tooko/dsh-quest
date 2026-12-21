export interface ReportDomain {
  id: string
  name: string
  nodes: number
  hours: number
  color: string
}

export interface ReportTech {
  id: string
  short: string
  name: string
}

export interface ReportKeyword {
  short: string
  name: string
  count: number
}

export interface ReportFlowNode {
  id: string
  label: string
  date: string
  seconds: number
  verdict: string
  status: string
}

export interface ReportWeek {
  week: string
  total: number
  byDomain: Record<string, number>
}

export interface DirectionReportData {
  meta: {
    span: string
    generatedAt: string
    totalNodes: number
    totalHours: number
    okRate: number
    workspaceCount: number
  }
  domains: ReportDomain[]
  techs: ReportTech[]
  weeks: ReportWeek[]
  keywords: Record<string, ReportKeyword[]>
  flows: Record<string, ReportFlowNode[]>
}

let cache: Promise<DirectionReportData | null> | null = null

/** public/data/direction-report.json：由 scripts/build-direction-report.mjs 从 quest /api/tech-radar 生成 */
export function loadDirectionReport(): Promise<DirectionReportData | null> {
  if (cache) return cache
  cache = (async () => {
    try {
      const res = await fetch(new URL('data/direction-report.json', document.baseURI).toString())
      if (!res.ok) return null
      return (await res.json()) as DirectionReportData
    } catch {
      return null
    }
  })()
  return cache
}
