import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { TREE } from '../config'
import { view } from '../state'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const LOOK_Y = TREE.lookY

/**
 * 相机：初始位置恰为 [0, 4, 20]。
 * 视角可由手势（掌心坐标）、鼠标拖拽、滚轮驱动；全部平滑阻尼。
 */
export function CameraRig() {
  const { gl } = useThree()

  useEffect(() => {
    const el = gl.domElement
    el.style.touchAction = 'none'
    let dragging = false
    let pid = -1
    let lx = 0
    let ly = 0

    const isUI = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-ui]')

    const onDown = (e: PointerEvent) => {
      if (isUI(e.target)) return
      if (e.button !== 0) return
      dragging = true
      pid = e.pointerId
      lx = e.clientX
      ly = e.clientY
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        /* noop */
      }
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return
      const dx = e.clientX - lx
      const dy = e.clientY - ly
      lx = e.clientX
      ly = e.clientY
      view.targetYaw = clamp(view.targetYaw - dx * 0.0048, -1.25, 1.25)
      view.targetPitch = clamp(view.targetPitch + dy * 0.0032, -0.3, 0.52)
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === pid) {
        dragging = false
        pid = -1
      }
    }
    const onWheel = (e: WheelEvent) => {
      if (isUI(e.target)) return
      e.preventDefault()
      view.targetDist = clamp(view.targetDist + e.deltaY * 0.012, 12, 30)
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('wheel', onWheel)
    }
  }, [gl])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const dbg = (window as unknown as { __TREE__?: Record<string, unknown> }).__TREE__
    if (dbg && dbg.camera !== state.camera) dbg.camera = state.camera
    view.yaw = THREE.MathUtils.damp(view.yaw, view.targetYaw, 3.2, dt)
    view.pitch = THREE.MathUtils.damp(view.pitch, view.targetPitch, 3.2, dt)
    view.dist = THREE.MathUtils.damp(view.dist, view.targetDist, 3.0, dt)

    const cp = Math.cos(view.pitch)
    state.camera.position.set(
      Math.sin(view.yaw) * cp * view.dist,
      4 + Math.sin(view.pitch) * view.dist,
      Math.cos(view.yaw) * cp * view.dist,
    )
    state.camera.lookAt(0, LOOK_Y, 0)
  })

  return null
}
