import { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Scene } from './three/Scene'
import { loadTreeData } from './data/load'
import { loadQuestDetails, type QuestDetail } from './data/quest'
import { loadDirectionReport, type DirectionReportData } from './data/report'
import type { TreeData } from './data/types'
import { anim, useUI, view } from './state'
import { Hud } from './ui/Hud'
import { CleanOverlay } from './ui/CleanOverlay'

function LoadingScreen() {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#02120d]">
      <div className="text-[10px] font-semibold tracking-[0.5em] text-[#e8c877]/70">MMXXVI · 2026 NODE ANNUAL</div>
      <div className="text-gold-gradient mt-4 font-display text-[46px] font-semibold leading-none md:text-[64px]">
        豪华互动圣诞树
      </div>
      <div className="mt-8 h-px w-56 overflow-hidden bg-white/10">
        <div className="shimmer h-full w-full" />
      </div>
      <div className="mt-5 text-[12px] tracking-[0.25em] text-[#cfe2d5]/55">正在展开今年的节点年报…</div>
    </div>
  )
}

function ErrorScreen({ message }: { message: string }) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#02120d] px-6 text-center">
      <div className="text-[10px] font-semibold tracking-[0.5em] text-[#e8c877]/70">NODE ANNUAL · 2026</div>
      <h1 className="mt-4 font-display text-4xl font-semibold text-[#ffe7a6]">节点年报没有展开</h1>
      <p className="mt-3 max-w-md text-[13px] leading-relaxed text-[#cfe2d5]/70">{message}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-6 cursor-pointer rounded-full border border-[#e8c877]/50 px-5 py-2 text-[12px] font-semibold tracking-[0.1em] text-[#ffe7a6] hover:bg-[#e8c877]/10"
      >
        ⟲ 重新加载
      </button>
    </div>
  )
}

export default function App() {
  const [data, setData] = useState<TreeData | null>(null)
  const [extras, setExtras] = useState<Record<string, QuestDetail>>({})
  const [report, setReport] = useState<DirectionReportData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const hovered = useUI((s) => s.hovered)
  // ?clean=1：只留 3D 场景 + 交互面板（录视频用，不渲染大标题/数字/图例/按钮/手势窗）
  const clean = new URLSearchParams(window.location.search).has('clean')

  // clean 模式也能用键盘：空格 CHAOS⇄FORMED（爆炸后左侧出现方向列表），R 重置视角
  useEffect(() => {
    if (!clean) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        useUI.getState().togglePhase()
      }
      if (e.key === 'r' || e.key === 'R') useUI.getState().resetView()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clean])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [d, ex, rep] = await Promise.all([
          loadTreeData(),
          loadQuestDetails(),
          loadDirectionReport(),
          Promise.race([
            document.fonts.ready,
            new Promise((resolve) => setTimeout(resolve, 1200)),
          ]),
        ])
        if (!alive) return
        setData(d)
        setExtras(ex || {})
        setReport(rep)
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  // 开场：先 CHAOS 星散，约 0.9 秒后自动汇成圣诞树
  useEffect(() => {
    if (!data) return
    useUI.getState().setReady(true)
    const t = window.setTimeout(() => {
      const ui = useUI.getState()
      if (ui.phase === 'CHAOS') ui.setPhase('FORMED')
    }, 900)
    return () => window.clearTimeout(t)
  }, [data])

  useEffect(() => {
    document.body.style.cursor = hovered !== null ? 'pointer' : ''
    return () => {
      document.body.style.cursor = ''
    }
  }, [hovered])

  useEffect(() => {
    // 给自动化验收留的只读探针（不影响界面）
    ;(window as unknown as Record<string, unknown>).__TREE__ = { anim, view, ui: useUI }
  }, [])

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#02120d] text-[#f4ead4] selection:bg-[#ffd76a] selection:text-black">
      {data && (
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 4, 20], fov: 40, near: 0.1, far: 200 }}
          gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
          onPointerMissed={(e) => {
            if (e.type === 'click') useUI.getState().setPinned(null)
          }}
        >
          <Scene data={data} />
        </Canvas>
      )}
      {data && !clean && <Hud data={data} />}
      {data && clean && <CleanOverlay data={data} extras={extras} report={report} />}
      {!data && !error && <LoadingScreen />}
      {error && <ErrorScreen message={error} />}
    </main>
  )
}
