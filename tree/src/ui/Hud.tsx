import { useEffect, useRef, useState } from 'react'
import type { TreeData } from '../data/types'
import { cleanSummary, formatDuration, formatFullDate, serialOf, verdictOf } from '../data/format'
import { stageTitleOf } from '../data/stage'
import { anim, useUI } from '../state'
import { GesturePanel } from './GesturePanel'

function Stat({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <div>
      <div className="flex items-baseline gap-1">
        <span className="font-display text-[30px] font-semibold leading-none tracking-tight text-[#ffe7a6]">{value}</span>
        {unit && <span className="text-[12px] font-medium text-[#e8c877]/70">{unit}</span>}
      </div>
      <div className="mt-1 text-[10.5px] tracking-[0.08em] text-[#b6cabd]/70">{label}</div>
    </div>
  )
}

function Brand() {
  return (
    <header className="absolute left-6 top-6 z-20 md:left-10 md:top-8">
      <div className="flex items-center gap-3">
        <span className="h-px w-9 bg-gradient-to-r from-transparent to-[#e8c877]/80" />
        <span className="text-[10px] font-semibold tracking-[0.42em] text-[#e8c877]/80 md:text-[11px]">
          MMXXVI · 2026节点年报
        </span>
      </div>
      <h1 className="mt-3 font-display text-[44px] font-semibold leading-[0.98] tracking-[0.01em] md:text-[58px] xl:text-[66px]">
        <span className="text-gold-gradient drop-shadow-[0_4px_24px_rgba(255,200,90,0.22)]">豪华互动圣诞树</span>
      </h1>
      <p className="mt-2 font-display text-[15px] italic tracking-[0.12em] text-[#e9d29a]/85 md:text-[17px]">
        Grand Luxury Interactive Christmas Tree
      </p>
      <p className="mt-4 max-w-[320px] text-[12px] leading-[1.8] text-[#cfe3d5]/65 md:text-[12.5px]">
        一棵用2026年每一个真实节点长成的树。
        <br />
        张开手掌，放它漫天星散；握紧拳头，看它归位成树。
      </p>
    </header>
  )
}

function Stats({ meta }: { meta: TreeData['meta'] }) {
  return (
    <section className="pointer-events-none w-full rounded-2xl border border-[#e8c877]/20 bg-[#03130f]/65 p-4 shadow-[0_20px_70px_rgba(0,0,0,0.55)] backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-[0.3em] text-[#e8c877]/75">2026 · 年度数字</span>
        <span className="text-[10px] tracking-[0.08em] text-[#9fb5a8]/55">截至2026-12-05</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
        <Stat value={meta.total.toLocaleString('en-US')} label="个节点" />
        <Stat value={String(meta.workspaces)} label="个工作区" />
        <Stat value={String(meta.hours)} unit="h" label="小时实测机时" />
        <Stat value={String(meta.okRate)} unit="%" label="成功率" />
      </div>
      <div className="mt-3 h-px bg-gradient-to-r from-transparent via-[#e8c877]/25 to-transparent" />
      <p className="mt-2 text-[10.5px] leading-relaxed text-[#b6cabd]/60">全部读自quest账本的真实节点，没有一个是占位的。</p>
    </section>
  )
}

function NodeDetail({ data }: { data: TreeData }) {
  const hovered = useUI((s) => s.hovered)
  const pinned = useUI((s) => s.pinned)
  const [shown, setShown] = useState<number | null>(null)
  const prevPinned = useRef<number | null>(null)

  useEffect(() => {
    const prev = prevPinned.current
    prevPinned.current = pinned
    if (hovered === null && pinned === null && prev !== null) {
      setShown(null) // 刚取消固定 → 回到提示卡片
      return
    }
    const id = hovered ?? pinned
    if (id !== null) setShown(id)
  }, [hovered, pinned])

  const nodeIdx = hovered ?? pinned ?? shown

  if (nodeIdx === null || !data.nodes[nodeIdx]) {
    return (
      <section className="pointer-events-none w-full rounded-2xl border border-[#e8c877]/20 bg-[#03130f]/65 p-4 backdrop-blur-md">
        <div className="text-[10px] font-semibold tracking-[0.3em] text-[#e8c877]/75">NODE ARCHIVE · 节点档案</div>
        <p className="mt-2 text-[12px] leading-[1.8] text-[#cfe3d5]/70">
          每一张拍立得的大标题，是我们2026年的一个阶段性项目；小字是它背后一个真实节点。
        </p>
        <p className="mt-1.5 text-[11.5px] leading-[1.7] text-[#cfe3d5]/50">
          把鼠标移到卡片上预览，点击钉住——看大标题与节点档案。
        </p>
      </section>
    )
  }

  const node = data.nodes[nodeIdx]
  const domain = data.domains[node.d] ?? data.domains[data.domains.length - 1]
  const v = verdictOf(node.v)
  const isPinned = pinned === nodeIdx && hovered !== nodeIdx
  const tag = hovered === nodeIdx ? '预览中' : isPinned ? '已钉住' : '最近查看'

  return (
    <section className="pointer-events-none w-full rounded-2xl border border-[#e8c877]/22 bg-[#03130f]/70 p-4 shadow-[0_20px_70px_rgba(0,0,0,0.5)] backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold tracking-[0.3em] text-[#e8c877]/75">NODE ARCHIVE · 节点档案</span>
        <span className="flex items-center gap-2">
          <span className="text-[10px] tracking-[0.1em] text-[#cfe3d5]/45">{tag}</span>
          {isPinned && (
            <button
              type="button"
              data-ui
              onClick={() => useUI.getState().setPinned(null)}
              className="pointer-events-auto cursor-pointer rounded-full border border-[#e8c877]/25 px-1.5 py-0.5 text-[10px] leading-none text-[#e8c877]/70 hover:border-[#e8c877]/60 hover:text-[#ffe7a6]"
              aria-label="取消固定节点"
            >
              ×
            </button>
          )}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span
          className="rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none"
          style={{ background: v.soft, color: v.color, borderColor: `${v.color}55` }}
        >
          {v.symbol} {v.label}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-[#cfe3d5]/60">
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: domain.color, boxShadow: `0 0 8px ${domain.color}` }} />
          阶段性项目
        </span>
      </div>

      <h2 className="mt-2 break-words text-[21px] font-bold leading-[1.3] text-[#fff4d8]">{stageTitleOf(domain)}</h2>
      <div className="mt-1.5 break-words text-[11.5px] leading-[1.55] text-[#cfe3d5]/62">{node.i}</div>
      <p className="mt-1.5 text-[12px] leading-[1.7] text-[#cfe3d5]/78">{cleanSummary(node.m) || '（这条节点没有留下摘要）'}</p>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <div className="rounded-lg border border-white/5 bg-white/[0.035] px-1.5 py-1.5 text-center">
          <div className="text-[9.5px] tracking-[0.12em] text-[#cfe3d5]/45">耗时</div>
          <div className="mt-1 whitespace-nowrap text-[11px] font-semibold tabular-nums text-[#ffe7a6]">{formatDuration(node.s)}</div>
        </div>
        <div className="rounded-lg border border-white/5 bg-white/[0.035] px-1.5 py-1.5 text-center">
          <div className="text-[9.5px] tracking-[0.12em] text-[#cfe3d5]/45">日期</div>
          <div className="mt-1 whitespace-nowrap text-[11px] font-semibold tabular-nums text-[#ffe7a6]">{formatFullDate(node.t)}</div>
        </div>
        <div className="rounded-lg border border-white/5 bg-white/[0.035] px-1.5 py-1.5 text-center">
          <div className="text-[9.5px] tracking-[0.12em] text-[#cfe3d5]/45">编号</div>
          <div className="mt-1 whitespace-nowrap text-[11px] font-semibold tabular-nums text-[#ffe7a6]">No.{serialOf(nodeIdx)}</div>
        </div>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-[#9fb5a8]/55">
        来自2026节点年报（tree-data.json，快照2026-12-05）
      </p>
    </section>
  )
}

function ProgressBar() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let id = 0
    const tick = () => {
      if (ref.current) ref.current.style.transform = `scaleX(${anim.progress.toFixed(4)})`
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="h-[2px] w-40 overflow-hidden rounded-full bg-white/10">
      <div
        ref={ref}
        className="h-full w-full origin-left bg-gradient-to-r from-[#128f66] via-[#f6d27a] to-[#fff3c4]"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  )
}

function BottomBar() {
  const phase = useUI((s) => s.phase)
  const formed = phase === 'FORMED'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (e.code === 'Space') {
        e.preventDefault()
        useUI.getState().togglePhase()
      }
      if (e.key === 'r' || e.key === 'R') useUI.getState().resetView()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="absolute inset-x-0 bottom-6 z-20 flex flex-col items-center gap-3 md:bottom-8">
      <div className="flex flex-col items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-[#e8c877]/20 bg-[#03130f]/55 px-3.5 py-1.5 backdrop-blur-md">
          <span
            className={`h-1.5 w-1.5 rounded-full ${formed ? 'bg-[#ffd76a]' : 'bg-[#35d6e0]'}`}
            style={{ boxShadow: formed ? '0 0 10px #ffd76a' : '0 0 10px #35d6e0' }}
          />
          <span className="text-[10.5px] font-semibold tracking-[0.26em] text-[#f1e3bf]/85">
            {formed ? 'FORMED · 圣诞树已成形' : 'CHAOS · 星散中 · UNLEASHED'}
          </span>
        </div>
        <ProgressBar />
      </div>

      <div
        data-ui
        className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#e8c877]/25 bg-[#03130f]/70 p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.55)] backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() => useUI.getState().togglePhase()}
          className="cursor-pointer rounded-full bg-gradient-to-b from-[#ffe9a8] via-[#e8bd5a] to-[#b1812f] px-5 py-2.5 text-[12.5px] font-bold tracking-[0.12em] text-[#211505] shadow-[0_0_26px_rgba(255,207,106,0.3)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
        >
          {formed ? '✦ UNLEASH · 放它星散' : '✧ 归位成树 · FORMED'}
        </button>
        <button
          type="button"
          onClick={() => useUI.getState().resetView()}
          className="cursor-pointer rounded-full px-3.5 py-2.5 text-[11.5px] tracking-[0.08em] text-[#e8d9b4]/75 transition-colors hover:bg-white/5 hover:text-[#ffe7a6]"
          title="快捷键 R"
        >
          ⟲ 重置视角
        </button>
        <span className="hidden px-2.5 text-[10.5px] tracking-[0.06em] text-[#cfe2d5]/50 lg:inline">
          空格 切换 · 拖拽 旋转 · 滚轮 缩放
        </span>
      </div>
    </div>
  )
}

function Legend({ domains }: { domains: TreeData['domains'] }) {
  return (
    <div className="pointer-events-none absolute bottom-28 left-6 z-20 hidden md:left-10 lg:block">
      <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-[0.28em] text-[#e8c877]/60">
        <span className="h-px w-5 bg-[#e8c877]/40" />
        阶段性项目 · 十大方向
      </div>
      <ul className="space-y-[7px]">
        {domains.map((d) => (
          <li key={d.id} className="flex items-center gap-2.5 text-[11px] leading-none">
            <span
              className="inline-block h-[6px] w-[6px] shrink-0 rounded-full"
              style={{ background: d.color, boxShadow: `0 0 8px ${d.color}` }}
            />
            <span className="text-[#d9e6db]/78">{d.name}</span>
            <span className="ml-auto pl-4 tabular-nums text-[#d9e6db]/40">{d.count}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Hud({ data }: { data: TreeData }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <div className="scrim-tl pointer-events-none absolute inset-0" />
      <div className="scrim-bl pointer-events-none absolute inset-0" />
      <div className="scrim-tr pointer-events-none absolute inset-0" />
      <div className="scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-[28vh]" />
      <div className="pointer-events-none absolute inset-3 rounded-[28px] border border-[#e8c877]/10 md:inset-5" />

      <Brand />

      <aside className="pointer-events-none absolute right-6 top-6 z-20 flex w-[330px] flex-col gap-4 md:right-10 md:top-8">
        <Stats meta={data.meta} />
        <NodeDetail data={data} />
      </aside>

      <Legend domains={data.domains} />
      <BottomBar />
      <GesturePanel />
    </div>
  )
}
