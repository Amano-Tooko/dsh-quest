import { useEffect, useRef } from 'react'
import { isGestureRunning, startGesture, stopGesture } from '../gesture/gesture'
import { useUI } from '../state'

/**
 * 右下角手势小窗：镜像摄像头 + 21点骨架 + 当前手势。
 * 摄像头只在用户点击后请求；拒绝/不可用时给出降级说明。
 */
export function GesturePanel() {
  const status = useUI((s) => s.gestureStatus)
  const gesture = useUI((s) => s.gesture)
  const msg = useUI((s) => s.gestureMsg)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const start = () => {
    const v = videoRef.current
    const c = canvasRef.current
    if (v && c) void startGesture(v, c)
  }

  useEffect(() => {
    return () => {
      if (isGestureRunning()) stopGesture()
    }
  }, [])

  const active = status === 'on' || status === 'loading' || status === 'requesting'
  const btnLabel =
    status === 'off'
      ? '◉ 开启手势摄像头'
      : status === 'error'
        ? '↻ 重试手势摄像头'
        : active
          ? '■ 关闭手势'
          : '◉ 开启手势摄像头'

  return (
    <div
      data-ui
      className="absolute bottom-6 right-6 z-30 flex w-[230px] flex-col items-end gap-2 md:bottom-8 md:right-10"
    >
      <div
        className={
          active
            ? 'relative w-full overflow-hidden rounded-2xl border border-[#e8c877]/30 bg-black/60 shadow-[0_18px_50px_rgba(0,0,0,0.55)]'
            : 'hidden'
        }
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-[152px] w-full object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />
        <canvas
          ref={canvasRef}
          width={230}
          height={152}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        {status !== 'on' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#03130f]/75 px-4 text-center text-[12px] leading-relaxed text-[#ffe3a0]">
            {status === 'requesting' ? '请在浏览器顶部允许使用摄像头…' : '正在唤醒手势引擎…'}
          </div>
        )}
        {status === 'on' && (
          <div className="absolute left-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-[9.5px] tracking-[0.18em] text-[#ffe3a0]/85">
            CAM · 本地推理
          </div>
        )}
      </div>

      {status === 'on' && (
        <div className="pointer-events-none flex w-full items-center justify-between gap-2 rounded-xl border border-[#e8c877]/15 bg-[#03130f]/60 px-3 py-2 text-[11px] backdrop-blur-md">
          <span className="text-[#cfe2d5]/65">当前手势</span>
          <span
            className={
              'font-semibold ' +
              (gesture === 'OPEN'
                ? 'text-[#7fe8ff]'
                : gesture === 'FIST'
                  ? 'text-[#ffe3a0]'
                  : 'text-[#cfe2d5]/50')
            }
          >
            {gesture === 'OPEN' ? '✋ 张开 · UNLEASH' : gesture === 'FIST' ? '✊ 握拳 · 成树' : '等待手掌…'}
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={status === 'off' || status === 'error' ? start : stopGesture}
        className={
          status === 'on'
            ? 'pointer-events-auto cursor-pointer rounded-full border border-[#e8c877]/35 bg-[#03130f]/70 px-4 py-2 text-[11.5px] font-semibold tracking-[0.08em] text-[#ffe3a0]/85 backdrop-blur-md transition-colors hover:border-[#e8c877]/70 hover:text-[#fff2c8]'
            : 'pointer-events-auto cursor-pointer rounded-full border border-[#e8c877]/45 bg-gradient-to-b from-[#0d3326] to-[#062018] px-4 py-2 text-[11.5px] font-semibold tracking-[0.08em] text-[#ffe3a0] shadow-[0_0_24px_rgba(255,207,106,0.12)] backdrop-blur-md transition-colors hover:border-[#e8c877]/80'
        }
      >
        {btnLabel}
      </button>

      {msg && (
        <p className="pointer-events-none max-w-[240px] text-right text-[10px] leading-[1.6] text-[#cfe2d5]/55">{msg}</p>
      )}

      <p
        className={
          'pointer-events-none max-w-[240px] text-right text-[10px] leading-[1.6] text-[#cfe2d5]/45 ' +
          (active ? 'hidden' : '')
        }
      >
        张开手掌 → 星散 · 握拳 → 成树
        <br />
        掌心移动 → 调整视角（画面仅在本机处理）
      </p>
    </div>
  )
}
