import { useEffect, useState, type CSSProperties } from 'react'
import type { TreeData } from '../data/types'
import type { QuestDetail } from '../data/quest'
import type { DirectionReportData } from '../data/report'
import { cleanSummary, formatDuration, formatFullDate, serialOf, verdictOf } from '../data/format'
import { anim, useUI } from '../state'

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

/**
 * ?clean=1：爆炸（CHAOS）中点击一张节点拍立得 →
 * 一张「大卡片」从点击位置弹出、放大到画面正中（FLIP：起点=点击处的小卡大小，终点=居中展开）。
 * 卡片是象牙白厚相纸 + 烫金边 + 深祖母绿窗；内容全在一张卡里：
 * 归属（方向+工作区）→ 当前节点（小一号字）→ 干了什么/输出 →
 * 01 关键词 GitHub 徽章 → 02 每周实验节奏柱形图。
 */
export function CleanOverlay({
  data,
  extras,
  report,
}: {
  data: TreeData
  extras?: Record<string, QuestDetail>
  report: DirectionReportData | null
}) {
  const pinned = useUI((s) => s.pinned)
  const phase = useUI((s) => s.phase)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    if (pinned === null) {
      setClosing(false)
      return
    }
    if (phase !== 'FORMED') {
      setClosing(false)
      return
    }
    // 树开始收回（FORMED）→ 大卡片沿原路缩回点击处并淡出，随后取消 pinned（卡片回到树里）
    setClosing(true)
    const t = window.setTimeout(() => {
      useUI.getState().setPinned(null)
      setClosing(false)
    }, 340)
    return () => window.clearTimeout(t)
  }, [phase, pinned])
  if (pinned === null) return null
  const node = data.nodes[pinned]
  if (!node) return null

  const treeDomain = data.domains[node.d] ?? data.domains[data.domains.length - 1]
  const rid = treeDomain.id === 'other' ? '_other' : treeDomain.id
  const domain = report ? (report.domains.find((d) => d.id === rid) ?? null) : null
  const extra = extras ? extras[String(pinned)] : undefined
  const v = verdictOf(node.v)
  const summaryRaw = extra && extra.summary ? cleanSummary(extra.summary) : cleanSummary(node.m)
  const summary = summaryRaw ? clip(summaryRaw, 230) : ''
  const outputLine = summary || (extra && extra.command ? `命令 · ${clip(extra.command, 170)}` : '（这条节点没有留下摘要）')
  const dur = extra && typeof extra.runSeconds === 'number' && extra.runSeconds > 0 ? extra.runSeconds : node.s
  const hasExit = !!extra && extra.exitCode !== null && extra.exitCode !== undefined
  const kws = report && domain ? (report.keywords[domain.id] ?? []) : []
  const weeks = report ? report.weeks : []
  const maxTotal = Math.max(1, ...weeks.map((w) => w.total))

  // 动画起点：点击位置（来自 NodeCards.onClick 记下的屏幕坐标）
  const from = anim.pinnedFrom
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1000
  const vh = typeof window !== 'undefined' ? window.innerHeight : 1000
  const popStyle = {
    '--dx': `${from ? from.x - vw / 2 : 0}px`,
    '--dy': `${from ? from.y - vh / 2 : 0}px`,
    '--s': '0.14',
  } as CSSProperties

  return (
    <div key={pinned} className={'node-card-pop pointer-events-auto w-[min(690px,calc(100vw-2.5rem))]' + (closing ? ' is-closing' : '')} style={popStyle}>
      {/* 烫金外边 */}
      <div
        className="rounded-[22px] p-[3px] shadow-[0_30px_120px_rgba(0,0,0,0.75)]"
        style={{ background: 'linear-gradient(145deg,#f7ebc9,#c79f52 42%,#f0ddad 70%,#b88c3d)' }}
      >
        {/* 象牙白厚相纸 */}
        <div className="rounded-[19px] p-[12px]" style={{ background: 'linear-gradient(160deg,#f3e8cc,#d9c69c)' }}>
          {/* 深祖母绿窗：整张卡的所有信息都在这一个窗里 */}
          <div className="rounded-[13px] border border-[#b8914e]/30 bg-[#041a13] px-6 py-4 text-[#e8efe6]">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-semibold tracking-[0.32em] text-[#a7c4b4]/55">NODE REPORT · 2026</span>
              <span className="text-[9px] tabular-nums text-[#a7c4b4]/45">No.{serialOf(pinned)}</span>
            </div>

            {/* 归属 */}
            <div className="mt-1.5">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[9.5px] font-semibold tracking-[0.22em] text-[#a7c4b4]/52">归属</div>
                  <h2 className="mt-1 text-[30px] font-bold leading-[1.12] tracking-wide text-[#fff4d8]">
                    {domain ? domain.name : treeDomain.name}
                  </h2>
                  {extra && extra.workspace ? (
                    <div className="mt-1 text-[10px] text-[#a7c4b4]/45">{clip(extra.workspace, 46)}</div>
                  ) : null}
                </div>
                <span
                  className="mb-1 shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none"
                  style={{ background: v.soft, color: v.color, borderColor: `${v.color}55` }}
                >
                  {v.symbol} {v.label}
                </span>
              </div>
            </div>

            {/* 当前节点（小一号字） */}
            <div className="mt-2.5">
              <div className="text-[9.5px] font-semibold tracking-[0.22em] text-[#a7c4b4]/52">当前节点</div>
              <div className="mt-0.5 break-words text-[17px] font-semibold leading-[1.35] text-[#f2e8d2]">{node.i}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] tabular-nums text-[#a7c4b4]/58">
                <span>{formatDuration(dur)}</span>
                <span className="text-[#a7c4b4]/30">·</span>
                <span>{formatFullDate(node.t)}</span>
                {extra ? (
                  <>
                    <span className="text-[#a7c4b4]/30">·</span>
                    <span>退出码 {hasExit ? extra.exitCode : '—'}</span>
                  </>
                ) : null}
                {extra && extra.via ? (
                  <>
                    <span className="text-[#a7c4b4]/30">·</span>
                    <span>via {clip(extra.via, 30)}</span>
                  </>
                ) : null}
              </div>
            </div>

            {/* 干了什么 / 输出 */}
            <div className="mt-2.5 rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2">
              <div className="text-[9px] font-semibold tracking-[0.2em] text-[#a7c4b4]/45">干了什么 / 输出</div>
              <p className="mt-1 text-[12px] leading-[1.68] text-[#cfe3d5]/80">{outputLine}</p>
            </div>

            {/* 01 涉猎方向（关键词）——GitHub 徽章样式，后面带次数 */}
            {report && domain && kws.length > 0 ? (
              <div className="mt-3">
                <div className="flex items-center gap-2 text-[9.5px] font-semibold tracking-[0.16em] text-[#a7c4b4]/55">
                  <span className="text-[#a7c4b4]/35">01</span>
                  <span>涉猎方向（关键词）</span>
                  <span className="h-px flex-1 bg-white/[0.06]" />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {kws.map((k) => (
                    <span
                      key={k.short}
                      title={k.name}
                      className="inline-flex overflow-hidden rounded-[4px] text-[9.5px] font-semibold leading-none shadow-[0_1px_0_rgba(0,0,0,0.35)]"
                    >
                      <span className="bg-[#4b5563] px-1.5 py-[5px] text-[#e6edf3]">{k.short}</span>
                      <span className="bg-[#007ec6] px-1.5 py-[5px] tabular-nums text-white">{k.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 02 每周实验节奏（节点数堆叠柱形图） */}
            {report && domain && weeks.length > 0 ? (
              <div className="mt-3">
                <div className="flex items-center gap-2 text-[9.5px] font-semibold tracking-[0.16em] text-[#a7c4b4]/55">
                  <span className="text-[#a7c4b4]/35">02</span>
                  <span>每周实验节奏（节点数）</span>
                  <span className="h-px flex-1 bg-white/[0.06]" />
                  <span className="text-[9px] font-normal tracking-[0.04em] text-[#a7c4b4]/40">高亮 · {domain.name}</span>
                </div>
                <div className="mt-1 flex gap-[4px]">
                  {weeks.map((w) => (
                    <div key={w.week} className="flex-1 text-center text-[7.5px] tabular-nums leading-none text-[#a7c4b4]/45">
                      {w.total}
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex h-[64px] items-end gap-[4px] border-b border-white/10">
                  {weeks.map((w) => (
                    <div key={w.week} className="relative h-full flex-1">
                      {(() => {
                        let acc = 0
                        return report.domains.map((d) => {
                          const c = w.byDomain[d.id] || 0
                          if (!c) return null
                          const bottom = (acc / maxTotal) * 100
                          acc += c
                          return (
                            <div
                              key={d.id}
                              className="absolute left-0 right-0"
                              style={{
                                bottom: `${bottom}%`,
                                height: `${(c / maxTotal) * 100}%`,
                                background: d.color,
                                opacity: d.id === domain.id ? 1 : 0.26,
                              }}
                            />
                          )
                        })
                      })()}
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex gap-[4px]">
                  {weeks.map((w) => (
                    <div key={w.week} className="flex-1 text-center text-[8px] tabular-nums leading-none text-[#a7c4b4]/42">
                      {w.week.slice(5)}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-2 flex items-center justify-between text-[8.5px] text-[#a7c4b4]/38">
              <span>数据来源 · quest /api/status（节点）· /api/tech-radar（关键词 · 节奏）</span>
              <span>点击空白处关闭</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
