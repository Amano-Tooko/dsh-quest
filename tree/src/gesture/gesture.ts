import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { useUI, view } from '../state'

/**
 * 摄像头手势：张开手掌 → unleash（CHAOS）；握拳 → 归位成树（FORMED）。
 * 掌心在画面里的位置 → 相机方位/俯仰偏移。全部本地推理，不上传画面。
 */

const CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]

const OPEN_THRESHOLD = 1.55
const FIST_THRESHOLD = 1.15
const STABLE_FRAMES = 5
const MAX_YAW = 0.52 // ±30°
const MAX_PITCH = 0.26 // ±15°

interface Session {
  stop: () => void
}
let session: Session | null = null

export function isGestureRunning(): boolean {
  return session !== null
}

export function stopGesture(): void {
  if (session) {
    session.stop()
    session = null
  }
  const ui = useUI.getState()
  ui.setGestureStatus('off')
  ui.setGesture('NONE')
  ui.setGestureMsg(null)
}

function describeError(err: unknown): string {
  const e = err as { name?: string; message?: string }
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return '摄像头权限被拒绝 —— 已切换为鼠标拖拽/按钮操作'
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return '没有检测到摄像头 —— 已切换为鼠标拖拽/按钮操作'
  if (e?.name === 'NotReadableError') return '摄像头被其他程序占用 —— 请关闭占用后重试'
  return `手势引擎启动失败：${e?.message || String(err)} —— 鼠标拖拽/按钮仍可用`
}

export async function startGesture(video: HTMLVideoElement, overlay: HTMLCanvasElement): Promise<void> {
  if (session) return
  const ui = useUI.getState()
  ui.setGestureStatus('requesting')
  ui.setGestureMsg(null)

  let stream: MediaStream | null = null
  let landmarker: HandLandmarker | null = null
  let raf = 0
  let cancelled = false

  const cleanup = () => {
    cancelled = true
    cancelAnimationFrame(raf)
    if (stream) {
      for (const t of stream.getTracks()) t.stop()
    }
    try {
      landmarker?.close()
    } catch {
      /* noop */
    }
    try {
      video.srcObject = null
    } catch {
      /* noop */
    }
    const ctx = overlay.getContext('2d')
    ctx?.clearRect(0, 0, overlay.width, overlay.height)
  }

  // 先挂上会话：即使用户在加载途中点“关闭手势”，也能立即取消
  session = { stop: cleanup }

  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前浏览器不支持摄像头')
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    })
    if (cancelled) return
    video.srcObject = stream
    video.muted = true
    video.playsInline = true
    await video.play()

    ui.setGestureStatus('loading')
    const wasmBase = new URL('mediapipe/wasm', document.baseURI).toString().replace(/\/+$/, '')
    const modelPath = new URL('mediapipe/hand_landmarker.task', document.baseURI).toString()
    const vision = await FilesetResolver.forVisionTasks(wasmBase)
    const options = {
      baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' as const },
      runningMode: 'VIDEO' as const,
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    }
    try {
      landmarker = await HandLandmarker.createFromOptions(vision, options)
    } catch {
      // 某些机器/无 GPU 的浏览器 → 退回 CPU
      landmarker = await HandLandmarker.createFromOptions(vision, {
        ...options,
        baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' as const },
      })
    }
    if (cancelled || !landmarker) return

    ui.setGestureStatus('on')
    ui.setGestureMsg('张开手掌 → Unleash · 握拳 → 归位成树')

    const ctx = overlay.getContext('2d')
    const W = overlay.width
    const H = overlay.height
    let lastVideoTime = -1
    let lastDetectAt = 0
    let current: 'OPEN' | 'FIST' | 'NONE' = 'NONE'
    let openCount = 0
    let fistCount = 0
    let smoothCx = 0.5
    let smoothCy = 0.5
    let haveSmooth = false

    const draw = (lm: { x: number; y: number }[], open: number) => {
      if (!ctx) return
      ctx.clearRect(0, 0, W, H)
      // 画的是镜像后的坐标（与 CSS 的 scaleX(-1) 预览一致）
      const px = (x: number) => (1 - x) * W
      const py = (y: number) => y * H
      ctx.lineWidth = 1.6
      ctx.strokeStyle = 'rgba(255, 215, 130, 0.78)'
      ctx.beginPath()
      for (const [a, b] of CONNECTIONS) {
        ctx.moveTo(px(lm[a].x), py(lm[a].y))
        ctx.lineTo(px(lm[b].x), py(lm[b].y))
      }
      ctx.stroke()
      ctx.fillStyle = 'rgba(255, 243, 200, 0.95)'
      for (const p of lm) {
        ctx.beginPath()
        ctx.arc(px(p.x), py(p.y), 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = 'rgba(255,215,130,0.9)'
      ctx.font = '600 11px Inter, "Microsoft YaHei", sans-serif'
      ctx.fillText(`张开度 ${open.toFixed(2)}`, 8, H - 9)
    }

    const detect = () => {
      if (cancelled) return
      raf = requestAnimationFrame(detect)
      if (!landmarker || !landmarkerReady()) return
      if (video.readyState < 2) return
      if (video.currentTime === lastVideoTime) return
      lastVideoTime = video.currentTime
      const now = performance.now()
      if (now - lastDetectAt < 24) return // 约 30~40fps 上限，别堵主线程
      lastDetectAt = now

      let result
      try {
        result = landmarker.detectForVideo(video, now)
      } catch {
        return
      }
      const lm = result.landmarks?.[0]
      const ui = useUI.getState()
      if (!lm || lm.length < 21) {
        if (current !== 'NONE') {
          current = 'NONE'
          ui.setGesture('NONE')
        }
        openCount = 0
        fistCount = 0
        ctx?.clearRect(0, 0, W, H)
        return
      }

      // —— 张开度：四根手指（食指/中指/无名指/小指）指尖到腕的距离 ÷ 掌长
      const dist = (a: number, b: number) => {
        const dx = lm[a].x - lm[b].x
        const dy = lm[a].y - lm[b].y
        const dz = (lm[a].z ?? 0) - (lm[b].z ?? 0)
        return Math.sqrt(dx * dx + dy * dy + dz * dz)
      }
      const palm = Math.max(1e-4, dist(0, 9))
      const openness = (dist(8, 0) + dist(12, 0) + dist(16, 0) + dist(20, 0)) / (4 * palm)

      if (openness > OPEN_THRESHOLD) {
        openCount++
        fistCount = 0
      } else if (openness < FIST_THRESHOLD) {
        fistCount++
        openCount = 0
      } else {
        openCount = Math.max(0, openCount - 1)
        fistCount = Math.max(0, fistCount - 1)
      }

      if (openCount >= STABLE_FRAMES && current !== 'OPEN') {
        current = 'OPEN'
        ui.setGesture('OPEN')
        ui.setPhase('CHAOS') // 张开 → unleash
      } else if (fistCount >= STABLE_FRAMES && current !== 'FIST') {
        current = 'FIST'
        ui.setGesture('FIST')
        ui.setPhase('FORMED') // 握拳 → 变回圣诞树
      }

      // —— 掌心（腕 + 四指根的平均）坐标 → 相机视角
      let cx = 0
      let cy = 0
      for (const i of [0, 5, 9, 13, 17]) {
        cx += lm[i].x
        cy += lm[i].y
      }
      cx /= 5
      cy /= 5
      if (!haveSmooth) {
        smoothCx = cx
        smoothCy = cy
        haveSmooth = true
      }
      smoothCx += (cx - smoothCx) * 0.28
      smoothCy += (cy - smoothCy) * 0.28
      // 镜像：预览里手往右 → mx 变大 → 相机往右绕
      const mx = 1 - smoothCx
      const my = smoothCy
      view.targetYaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, (mx - 0.5) * 2 * MAX_YAW * 1.15))
      view.targetPitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, (0.5 - my) * 2 * MAX_PITCH * 1.15))

      draw(lm, openness)
    }

    const landmarkerReady = () => landmarker !== null

    detect()
  } catch (err) {
    const wasCancelled = cancelled
    cleanup()
    session = null
    if (!wasCancelled) {
      ui.setGestureStatus('error')
      ui.setGestureMsg(describeError(err))
      ui.setGesture('NONE')
    }
  }
}
