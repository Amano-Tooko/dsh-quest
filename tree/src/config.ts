/** 树体与场景的公共尺寸（单位：世界单位） */
export const TREE = {
  /** 圆锥高 */
  H: 10,
  /** 底面半径 */
  R: 4.25,
  /** 树根的世界 y */
  baseY: 0.16,
  /** CHAOS 球形空间的球心与半径 */
  chaosY: 5.15,
  chaosR: 10.6,
  /** 相机默认距离（初始位置恰为 [0, 4, 20]） */
  camDist: 20,
  /** 相机看向的高度 */
  lookY: 4.8,
}

/** 屏幕上的金色光晕：颜色分量可以 >1，由 Bloom 接管 */
export const GLOW_GOLD = [2.6, 1.75, 0.72] as const

/** 品牌色（与 CSS 中的深祖母绿 / 高光金呼应） */
export const EMERALD = '#0c6a48'
export const EMERALD_DEEP = '#053526'
export const GOLD = '#ffd76a'
