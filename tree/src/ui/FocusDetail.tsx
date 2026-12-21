import type { TreeData } from '../data/types'
import type { QuestDetail } from '../data/quest'
import { cleanSummary, formatDuration, formatFullDate, serialOf, verdictOf } from '../data/format'
import { stageTitleOf } from '../data/stage'
import { useUI } from '../state'

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

/**
 * ?clean=1 模式下的「点击节点 → 看数据」面板。
 * 只渲染这一个面板；没点节点（pinned === null）时什么都不显示，所以录 GIF 时画面里只有圣诞树。
 */
export function FocusDetail({ data, extras }: { data: TreeData; extras: Record<string, QuestDetail> }) {
  const pinned = useUI((s) => s.pinned)
  if (pinned === null) return null
  const node = data.nodes[pinned]
  if (!node) return null
  const domain = data.domains[node.d] ?? data.domains[data.domains.length - 1]
  const v = verdictOf(node.v)
  const extra = extras[String(pinned)]
  const summaryRaw = extra && extra.summary ? cleanSummary(extra.summary) : cleanSummary(node.m)
  const summary = clip(summaryRaw || '（这条节点没有留下摘要）', extra ? 330 : 160)
  const dur = extra && typeof extra.runSeconds === 'number' && extra.runSeconds > 0 ? extra.runSeconds : node.s
  const hasExit = !!extra && extra.exitCode !== null && extra.exitCode !== undefined

  return (
    <aside className="pointer-events-auto absolute right-5 top-5 z-30 w-[min(372px,calc(100vw-2.5rem))] rounded-2xl border border-white/10 bg-[#03130f]/88 p-5 text-[#e8efe6] shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl md:right-8 md:top-8">
      <div className="flex items-center justify-between">
        <span className="text-[10.5px] font-semibold tracking-[0.32em] text-[#a7c4b4]/75">QUEST · 节点数据</span>
        <span className="text-[10.5px] tracking-[0.14em] text-[#a7c4b4]/45">No.{serialOf(pinned)}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span
          className="rounded-full border px-2 py-0.5 text-[11.5px] font-semibold leading-none"
          style={{ background: v.soft, color: v.color, borderColor: `${v.color}55` }}
        >
          {v.symbol} {v.label}
        </span>
        <span className="flex items-center gap-1.5 text-[11.5px] text-[#cfe3d5]/62">
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: domain.color, boxShadow: `0 0 8px ${domain.color}` }}
          />
          {stageTitleOf(domain)}
        </span>
      </div>

      <h2 className="mt-2.5 break-words text-[19px] font-semibold leading-[1.35] text-[#fff4d8]">{node.i}</h2>
      <p className="mt-2 text-[13px] leading-[1.75] text-[#cfe3d5]/82">{summary}</p>

      <div className="mt-3.5 grid grid-cols-3 gap-1.5">
        <div className="rounded-lg border border-white/5 bg-white/[0.035] px-1.5 py-1.5 text-center">
          <div className="text-[9.5px] tracking-[0.12em] text-[#cfe3d5]/45">耗时</div>
          <div className="mt-1 whitespace-nowrap text-[11.5px] font-semibold tabular-nums text-[#ffe7a6]">
            {formatDuration(dur)}
          </div>
        </div>
        <div className="rounded-lg border border-white/5 bg-white/[0.035] px-1.5 py-1.5 text-center">
          <div className="text-[9.5px] tracking-[0.12em] text-[#cfe3d5]/45">日期</div>
          <div className="mt-1 whitespace-nowrap text-[11.5px] font-semibold tabular-nums text-[#ffe7a6]">
            {formatFullDate(node.t)}
          </div>
        </div>
        <div className="rounded-lg border border-white/5 bg-white/[0.035] px-1.5 py-1.5 text-center">
          <div className="text-[9.5px] tracking-[0.12em] text-[#cfe3d5]/45">{extra ? '退出码' : '编号'}</div>
          <div className="mt-1 whitespace-nowrap text-[11.5px] font-semibold tabular-nums text-[#ffe7a6]">
            {extra ? (hasExit ? String(extra.exitCode) : '—') : `No.${serialOf(pinned)}`}
          </div>
        </div>
      </div>

      {extra && (extra.via || extra.workspace) ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] leading-[1.5] text-[#9fb5a8]/62">
          {extra.via ? <span>判定方式 · {clip(extra.via, 40)}</span> : null}
          {extra.workspace ? <span>· {clip(extra.workspace, 34)}</span> : null}
        </div>
      ) : null}

      {extra && extra.command ? (
        <div className="mt-2.5 rounded-lg border border-white/5 bg-black/25 px-2.5 py-1.5">
          <div className="text-[9px] font-semibold tracking-[0.18em] text-[#9fb5a8]/45">COMMAND</div>
          <div className="mt-0.5 break-all font-mono text-[10px] leading-[1.55] text-[#cfe3d5]/60">
            {clip(extra.command, 190)}
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between text-[10px] text-[#9fb5a8]/48">
        <span>数据来源 · quest 控制台 / 节点年报</span>
        <span>点击空白处关闭</span>
      </div>
    </aside>
  )
}
