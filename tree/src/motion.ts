export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)

export const smoothstep = (t: number) => {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}

/**
 * 带延迟的分段进度：delay 越大，动得越晚（越“重”）。
 * p ∈ [0, 1] → 经 smoothstep 缓动后的 [0, 1]
 */
export function staged(p: number, delay: number): number {
  const d = Math.min(0.35, Math.max(0, delay))
  return smoothstep((p - d) / (1 - d))
}
