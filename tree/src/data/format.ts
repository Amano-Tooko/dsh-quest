export interface VerdictMeta {
  label: string
  symbol: string
  /** bright accent (also used as badge background on canvas) */
  color: string
  /** text color on top of the badge */
  ink: string
  /** subtle tint for HTML pills */
  soft: string
}

export const VERDICTS: VerdictMeta[] = [
  { label: '成功', symbol: '✓', color: '#ffd76a', ink: '#2a1c00', soft: 'rgba(255,215,106,0.14)' },
  { label: '存疑', symbol: '?', color: '#ffb24d', ink: '#2a1c00', soft: 'rgba(255,178,77,0.14)' },
  { label: '失败', symbol: '✕', color: '#d97962', ink: '#240b07', soft: 'rgba(217,121,98,0.16)' },
  { label: '取消', symbol: '–', color: '#9fb2ab', ink: '#0d1614', soft: 'rgba(159,178,171,0.14)' },
  { label: '未结', symbol: '·', color: '#6f817a', ink: '#07100d', soft: 'rgba(111,129,122,0.14)' },
]

export function verdictOf(v: number): VerdictMeta {
  return VERDICTS[Math.max(0, Math.min(VERDICTS.length - 1, v))]
}

/** 数字小控件用：372 → 6分12秒；50402 → 14时0分 */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s}秒`
  if (s < 3600) {
    const m = Math.floor(s / 60)
    const r = s % 60
    return r > 0 ? `${m}分${r}秒` : `${m}分`
  }
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h}时${m}分`
}

/** 北京时间（东八区）的 MM-DD */
export function formatDate(ms: number): string {
  const d = new Date(ms + 8 * 3600 * 1000)
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** 北京时间完整日期 YYYY-MM-DD */
export function formatFullDate(ms: number): string {
  const d = new Date(ms + 8 * 3600 * 1000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** 去掉摘要里残留的 markdown 记号（用于展示；不改写原始数据） */
export function cleanSummary(s: string): string {
  return s
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/^#+\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 编号：全局节点序号（年报里按时间排序的第 n 条） */
export function serialOf(nodeIndex: number): string {
  return String(nodeIndex + 1).padStart(5, '0')
}

/** '#rrggbb' + alpha → rgba() */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}
