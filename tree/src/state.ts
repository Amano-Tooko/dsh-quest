import { create } from 'zustand'

export type Phase = 'CHAOS' | 'FORMED'
export type GestureName = 'OPEN' | 'FIST' | 'NONE'
export type GestureStatus = 'off' | 'requesting' | 'loading' | 'on' | 'error'

export interface UIState {
  ready: boolean
  error: string | null
  /** target phase（当前要去哪）；actual progress 在 anim.progress 里逐帧推进 */
  phase: Phase
  hovered: number | null
  pinned: number | null
  gestureStatus: GestureStatus
  gesture: GestureName
  gestureMsg: string | null
  setReady: (b: boolean) => void
  setError: (s: string | null) => void
  setPhase: (p: Phase) => void
  togglePhase: () => void
  setHovered: (n: number | null) => void
  setPinned: (n: number | null) => void
  setGestureStatus: (s: GestureStatus) => void
  setGesture: (g: GestureName) => void
  setGestureMsg: (m: string | null) => void
  resetView: () => void
}

export const useUI = create<UIState>((set, get) => ({
  ready: false,
  error: null,
  phase: 'CHAOS',
  hovered: null,
  pinned: null,
  gestureStatus: 'off',
  gesture: 'NONE',
  gestureMsg: null,
  setReady: (b) => set({ ready: b }),
  setError: (s) => set({ error: s }),
  setPhase: (p) => set({ phase: p }),
  togglePhase: () => {
    const next: Phase = get().phase === 'FORMED' ? 'CHAOS' : 'FORMED'
    set({ phase: next })
  },
  setHovered: (n) => set({ hovered: n }),
  setPinned: (n) => set({ pinned: n }),
  setGestureStatus: (s) => set({ gestureStatus: s }),
  setGesture: (g) => set({ gesture: g }),
  setGestureMsg: (m) => set({ gestureMsg: m }),
  resetView: () => {
    view.targetYaw = 0
    view.targetPitch = 0
    view.targetDist = 20
  },
}))

/** 逐帧动画状态——不走 React 渲染，全部在 useFrame 里读/写 */
export const anim = {
  /** 0 = CHAOS 球形星散，1 = FORMED 圣诞树 */
  progress: 0,
  time: 0,
  /** pinned 的 HTML 大卡片已展开 → NodeCards 折叠掉对应的 3D 卡片，避免两个卡片叠在一起 */
  pinnedExpanded: false,
  /** 点击节点的屏幕坐标（HTML 大卡从点击处弹出的 FLIP 起点） */
  pinnedFrom: null as { x: number; y: number } | null,
}

/** 相机视角：target 由手势 / 拖拽 / 滚轮写入，current 由 CameraRig 阻尼跟随 */
export const view = {
  yaw: 0,
  pitch: 0,
  dist: 20,
  targetYaw: 0,
  targetPitch: 0,
  targetDist: 20,
}

export const targetProgressOf = (phase: Phase) => (phase === 'FORMED' ? 1 : 0)
