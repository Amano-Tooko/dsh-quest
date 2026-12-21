import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { TREE } from '../config'
import { anim, useUI } from '../state'
import type { Domain, RawNode, TreeData } from '../data/types'
import { CARD_COUNT, CARD_SEED, mulberry32, selectFeaturedNodes } from '../data/select'
import { cleanSummary, formatDuration, formatFullDate, serialOf, verdictOf, withAlpha } from '../data/format'
import { stageTitleOf } from '../data/stage'
import { staged } from '../motion'

export const CARD_W = 0.8
export const CARD_H = 1.0

const CW = 224
const CH = 280
const COLS = 8
const PAGE_CAP = 64
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

interface Card {
  nodeIdx: number
  chaos: THREE.Vector3
  target: THREE.Vector3
  qChaos: THREE.Quaternion
  qTarget: THREE.Quaternion
  axis: THREE.Vector3
  spin: number
  seed: number
  delay: number
  swirl: number
  radial: THREE.Vector3
  scaleNow: number
  focusNow: number
}

function randSphere(rng: () => number, radius: number, cy: number, out: THREE.Vector3): THREE.Vector3 {
  const z = rng() * 2 - 1
  const a = rng() * Math.PI * 2
  const r = radius * Math.cbrt(rng())
  const s = Math.sqrt(Math.max(0, 1 - z * z))
  return out.set(Math.cos(a) * s * r, cy + z * r, Math.sin(a) * s * r)
}

function randAxis(rng: () => number): THREE.Vector3 {
  const z = rng() * 2 - 1
  const a = rng() * Math.PI * 2
  const s = Math.sqrt(Math.max(0, 1 - z * z))
  return new THREE.Vector3(Math.cos(a) * s, z, Math.sin(a) * s)
}

/** 生成挂在圆锥上的 160 张节点拍立得（确定性） */
function buildCards(data: TreeData): Card[] {
  const rng = mulberry32(CARD_SEED ^ 0x7a11)
  const selected = selectFeaturedNodes(data, CARD_COUNT)
  const cards: Card[] = []
  const n = selected.length
  for (let j = 0; j < n; j++) {
    const nodeIdx = selected[j]
    const u = (j + 0.5) / n
    // 按圆锥侧面积均匀 → 底部更密
    const yLocal = TREE.H * (1 - Math.sqrt(1 - u)) + 0.24
    const theta = j * GOLDEN + 0.42
    const layer = j % 2 === 0 ? 0.16 : 0.06
    const rad = TREE.R * (1 - yLocal / TREE.H) + layer
    const nx = Math.cos(theta)
    const nz = Math.sin(theta)
    const target = new THREE.Vector3(nx * rad, TREE.baseY + yLocal, nz * rad)

    // 让卡片正面朝外：局部 X=切线方向，Y=世界上，Z=外法线
    const xAxis = new THREE.Vector3(nz, 0, -nx)
    const yAxis = new THREE.Vector3(0, 1, 0)
    const zAxis = new THREE.Vector3(nx, 0, nz)
    const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
    const qTarget = new THREE.Quaternion().setFromRotationMatrix(basis)
    // 随手歪一点，像真的拍立得
    qTarget.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rng() - 0.5) * 0.26))

    cards.push({
      nodeIdx,
      chaos: randSphere(rng, TREE.chaosR * 0.96, TREE.chaosY, new THREE.Vector3()),
      target,
      qChaos: new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2),
      ),
      qTarget,
      axis: randAxis(rng),
      spin: 0.18 + rng() * 0.4,
      seed: rng(),
      delay: 0.02 + rng() * 0.06,
      swirl: 0.12 + rng() * 0.16,
      radial: zAxis,
      scaleNow: 1,
      focusNow: 0,
    })
  }
  return cards
}

/* ———————————————— Canvas 2D 画卡 ———————————————— */

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const chars = Array.from(text)
  let out = ''
  for (const ch of chars) {
    if (ctx.measureText(out + ch + '…').width > maxWidth) break
    out += ch
  }
  return out + '…'
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const chars = Array.from(text)
  const lines: string[] = []
  let cur = ''
  let i = 0
  while (i < chars.length) {
    const ch = chars[i]
    if (cur.length > 0 && ctx.measureText(cur + ch).width > maxWidth) {
      lines.push(cur)
      cur = ''
      if (lines.length === maxLines) break
      continue
    }
    cur += ch
    i++
  }
  if (lines.length < maxLines) {
    if (cur) lines.push(cur)
    return lines
  }
  if (i < chars.length || cur.length > 0) {
    let last = lines[maxLines - 1]
    while (last.length > 0 && ctx.measureText(last + '…').width > maxWidth) last = Array.from(last).slice(0, -1).join('')
    lines[maxLines - 1] = last + '…'
  }
  return lines
}

const SANS = '"Inter", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
const SERIF = '"Cormorant Garamond", "Playfair Display", Georgia, "Times New Roman", "SimSun", serif'

function drawCard(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  node: RawNode,
  domain: Domain,
  nodeIndex: number,
) {
  ctx.save()
  ctx.translate(ox, oy)

  // —— 象牙白厚相纸 + 烫金滚边
  const paper = ctx.createLinearGradient(0, 0, CW, CH)
  paper.addColorStop(0, '#eee1c2')
  paper.addColorStop(0.45, '#e0d0a9')
  paper.addColorStop(1, '#cbb689')
  rr(ctx, 1.2, 1.2, CW - 2.4, CH - 2.4, 13)
  ctx.fillStyle = paper
  ctx.fill()
  ctx.lineWidth = 2.2
  ctx.strokeStyle = 'rgba(203,158,70,0.98)'
  ctx.stroke()
  rr(ctx, 5.2, 5.2, CW - 10.4, CH - 10.4, 9.5)
  ctx.lineWidth = 0.8
  ctx.strokeStyle = 'rgba(150,110,40,0.5)'
  ctx.stroke()

  // —— 「照片」位置：深祖母绿窗，里面冲印的是节点
  const px = 13
  const py = 13
  const pw = CW - 26
  const ph = 174
  rr(ctx, px, py, pw, ph, 7)
  const inner = ctx.createLinearGradient(px, py, px + pw, py + ph)
  inner.addColorStop(0, '#0a2c22')
  inner.addColorStop(0.5, '#0c3a2b')
  inner.addColorStop(1, '#051c15')
  ctx.fillStyle = inner
  ctx.fill()

  ctx.save()
  rr(ctx, px, py, pw, ph, 7)
  ctx.clip()
  // 方向色辉光
  const glow = ctx.createRadialGradient(px + 14, py + 6, 2, px + 14, py + 6, 168)
  glow.addColorStop(0, withAlpha(domain.color, 0.46))
  glow.addColorStop(1, withAlpha(domain.color, 0))
  ctx.fillStyle = glow
  ctx.fillRect(px, py, pw, ph)
  // 装饰弧线
  ctx.strokeStyle = 'rgba(255,215,130,0.09)'
  ctx.lineWidth = 1
  for (let k = 0; k < 4; k++) {
    ctx.beginPath()
    ctx.arc(px + pw, py + ph, 30 + k * 18, Math.PI * 0.58, Math.PI * 1.03)
    ctx.stroke()
  }
  // 顶部金色细高光
  const sheen = ctx.createLinearGradient(px, py, px + pw, py + 58)
  sheen.addColorStop(0, 'rgba(255,240,200,0.06)')
  sheen.addColorStop(1, 'rgba(255,240,200,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(px, py, pw, 62)
  ctx.restore()

  rr(ctx, px + 0.5, py + 0.5, pw - 1, ph - 1, 7)
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(255,220,140,0.25)'
  ctx.stroke()

  // —— 顶部：阶段性项目标签（左）+ 判定徽章（右）
  const v = verdictOf(node.v)
  ctx.font = `700 10.5px ${SANS}`
  const badgeText = `${v.symbol} ${v.label}`
  const bw = Math.max(42, ctx.measureText(badgeText).width + 17)
  const bh = 18
  const bx = px + pw - 8 - bw
  const by = py + 7
  rr(ctx, bx, by, bw, bh, 9)
  ctx.fillStyle = v.color
  ctx.fill()
  ctx.fillStyle = v.ink
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(badgeText, bx + bw / 2, by + bh / 2 + 0.5)

  ctx.fillStyle = domain.color
  rr(ctx, px + 9, py + 10, 3, 12, 1.5)
  ctx.fill()
  ctx.font = `600 10.5px ${SANS}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(232,244,235,0.82)'
  ctx.fillText('归属', px + 17, py + 20)

  // —— 中间：大标题（我们的大标题＝阶段性项目名，自适应字号最多 3 行）
  const title = stageTitleOf(domain)
  let fs = 34
  let lines: string[] = []
  let lh = 38
  for (; fs >= 15; fs--) {
    ctx.font = `700 ${fs}px ${SANS}`
    lines = wrapLines(ctx, title, pw - 22, 3)
    lh = Math.round(fs * 1.14)
    // 避免最后一行只剩一个孤字（例如 34px 的「声学神经算子」会变成 5+1）——宁可再缩一点
    const lastLen = Array.from(lines[lines.length - 1] || '').length
    const orphan = lines.length > 1 && lastLen < 2
    if (lines.length * lh <= 64 && !orphan) break
  }
  ctx.fillStyle = '#fff7e2'
  ctx.font = `700 ${fs}px ${SANS}`
  ctx.textBaseline = 'alphabetic'
  ctx.shadowColor = 'rgba(0,0,0,0.45)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 1
  lines.forEach((line, k) => ctx.fillText(line, px + 11, py + 48 + fs * 0.86 + k * lh))
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0

  // —— 小字副标题：真实的节点名（小一号字，最多两行，超长才省略）
  const nodeName = (node.i || '—').replace(/\s+/g, ' ').trim()
  ctx.font = `500 9.5px ${SANS}`
  ctx.fillStyle = 'rgba(190,225,205,0.8)'
  const nameLines = wrapLines(ctx, nodeName, pw - 22, 2)
  nameLines.forEach((line, k) => ctx.fillText(line, px + 11, py + 122 + k * 10.5))

  // —— 摘要（最多 2 行）
  const summary = cleanSummary(node.m) || '（这条节点没有留下摘要）'
  ctx.font = `500 11.5px ${SANS}`
  ctx.fillStyle = 'rgba(224,238,224,0.76)'
  const sumLines = wrapLines(ctx, summary, pw - 22, 2)
  sumLines.forEach((line, k) => ctx.fillText(line, px + 11, py + ph - 27 + k * 14))

  // —— 下沿留白：编号 + 日期 + 耗时
  ctx.font = `600 24px ${SERIF}`
  ctx.fillStyle = '#8a6420'
  ctx.fillText(`No. ${serialOf(nodeIndex)}`, px + 1, 226)

  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(176,131,44,0.92)'
  ctx.font = `600 14px ${SERIF}`
  ctx.fillText('✦', px + pw, 224)

  ctx.textAlign = 'left'
  ctx.font = `600 11.5px ${SANS}`
  ctx.fillStyle = '#6f5622'
  ctx.fillText(formatFullDate(node.t), px + 1, 249)

  ctx.textAlign = 'right'
  ctx.fillStyle = '#6f5622'
  ctx.fillText(`耗时 ${formatDuration(node.s)}`, px + pw, 249)

  ctx.restore()
}

/* ———————————————— 页面（atlas） ———————————————— */

interface Page {
  start: number
  count: number
  geometry: THREE.BufferGeometry
  material: THREE.MeshBasicMaterial
  texture: THREE.CanvasTexture
  positions: Float32Array
}

function buildPages(cards: Card[], data: TreeData): Page[] {
  const pages: Page[] = []
  for (let start = 0; start < cards.length; start += PAGE_CAP) {
    const count = Math.min(PAGE_CAP, cards.length - start)
    const rows = Math.ceil(count / COLS)
    const canvas = document.createElement('canvas')
    canvas.width = COLS * CW
    canvas.height = rows * CH
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D 不可用，无法绘制节点拍立得')

    for (let i = 0; i < count; i++) {
      const gi = start + i
      const card = cards[gi]
      const node = data.nodes[card.nodeIdx]
      const domain = data.domains[node.d] ?? data.domains[data.domains.length - 1]
      const col = i % COLS
      const row = Math.floor(i / COLS)
      drawCard(ctx, col * CW, row * CH, node, domain, card.nodeIdx)
    }

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.needsUpdate = true

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      toneMapped: false,
    })

    const positions = new Float32Array(count * 4 * 3)
    const uvs = new Float32Array(count * 4 * 2)
    const indices = new Uint16Array(count * 6)
    const Wt = canvas.width
    const Ht = canvas.height
    for (let i = 0; i < count; i++) {
      const col = i % COLS
      const row = Math.floor(i / COLS)
      const u0 = (col * CW) / Wt
      const u1 = (col * CW + CW) / Wt
      const vTop = 1 - (row * CH) / Ht
      const vBottom = 1 - (row * CH + CH) / Ht
      // 顶点顺序：0=左上 1=右上 2=左下 3=右下
      uvs.set([u0, vTop, u1, vTop, u0, vBottom, u1, vBottom], i * 8)
      indices.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 2, i * 4 + 3, i * 4 + 1], i * 6)
    }

    const geometry = new THREE.BufferGeometry()
    const posAttr = new THREE.BufferAttribute(positions, 3)
    posAttr.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', posAttr)
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    // 卡片一直在动，给它一个足够大的包围球，避免被视锥剔除/射线检测误判
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TREE.chaosY, 0), 30)

    pages.push({ start, count, geometry, material, texture, positions })
  }
  return pages
}

const _v = new THREE.Vector3()
const _ex = new THREE.Vector3()
const _ey = new THREE.Vector3()
const _qt = new THREE.Quaternion()
const _qs = new THREE.Quaternion()
const _camDir = new THREE.Vector3()
const _camUp = new THREE.Vector3()
const _focusCenter = new THREE.Vector3()

/**
 * 节点拍立得：把「照片」换成我们 2026 年的真实项目节点。
 *  · 每张卡一张 CanvasTexture，8×8 拼成 atlas，每页一个 mesh；
 *  · 每张卡都有 ChaosPosition 与 TargetPosition；
 *  · 悬停/点击：卡片抬起放大并转向相机，右侧浮层读完整档案。
 */
export function NodeCards({ data }: { data: TreeData }) {
  const cards = useMemo(() => buildCards(data), [data])
  const pages = useMemo(() => buildPages(cards, data), [cards, data])
  const nodeToCard = useMemo(() => {
    const m = new Map<number, number>()
    cards.forEach((c, i) => m.set(c.nodeIdx, i))
    return m
  }, [cards])

  // 卸载时释放显存
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  useEffect(() => {
    return () => {
      for (const p of pagesRef.current) {
        p.geometry.dispose()
        p.material.dispose()
        p.texture.dispose()
      }
    }
  }, [])

  useFrame((state, delta) => {
    const th = state.clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    const prog = anim.progress
    const ui = useUI.getState()
    const hiNode = ui.hovered ?? ui.pinned
    const hiCard = ui.pinned !== null || hiNode === null ? -1 : (nodeToCard.get(hiNode) ?? -1)
    // 只读调试出口：给录制脚本定位可点击卡片的屏幕坐标用（不影响画面）
    const dbg = (window as unknown as { __TREE__?: Record<string, unknown> }).__TREE__
    if (dbg && !dbg.cards) {
      dbg.cards = cards.map((c) => ({
        nodeIdx: c.nodeIdx,
        target: [c.target.x, c.target.y, c.target.z],
        chaos: [c.chaos.x, c.chaos.y, c.chaos.z],
        seed: c.seed,
        delay: c.delay,
        swirl: c.swirl,
      }))
    }

    for (const page of pages) {
      const pos = page.positions
      for (let li = 0; li < page.count; li++) {
        const gi = page.start + li
        const c = cards[gi]
        const p = staged(prog, c.delay)

        // —— CHAOS 湍流：绕 Y 轴旋转 + 轻微上下浮动
        const ang = (th * c.swirl + c.seed * Math.PI * 2) * (1 - p)
        const cs = Math.cos(ang)
        const sn = Math.sin(ang)
        let x = c.chaos.x * cs + c.chaos.z * sn
        let z = -c.chaos.x * sn + c.chaos.z * cs
        let y = c.chaos.y + Math.sin(th * 0.5 + c.seed * 30) * 0.22 * (1 - p)

        // —— 双坐标 Lerp
        x += (c.target.x - x) * p
        y += (c.target.y - y) * p
        z += (c.target.z - z) * p
        y += Math.sin(th * 0.8 + c.seed * 22) * 0.018 * p

        // —— 朝向：混沌时翻滚 → 成形时朝外 → 被指到时转向相机
        _qt.copy(c.qChaos)
        _qs.setFromAxisAngle(c.axis, th * c.spin + c.seed * 10.0)
        _qt.multiply(_qs)
        _qt.slerp(c.qTarget, p)

        const tScale = gi === hiCard ? 1.85 : 1
        c.scaleNow = THREE.MathUtils.damp(c.scaleNow, tScale, 9, dt)
        const s = c.scaleNow
        if (s > 1.002) {
          // 悬停时：沿外法线抬出 + 微微上浮 + 转向相机（pinned 时不做，由 HTML 大卡片接管）
          x += c.radial.x * 0.4 * (s - 1)
          z += c.radial.z * 0.4 * (s - 1)
          y += 0.12 * (s - 1)
          _qt.slerp(state.camera.quaternion, Math.min(1, Math.max(0, (s - 1) / 0.8)))
        }

        // —— 写入四个角的顶点
        const hw = CARD_W * 0.5 * s
        const hh = CARD_H * 0.5 * s
        _ex.set(hw, 0, 0).applyQuaternion(_qt)
        _ey.set(0, hh, 0).applyQuaternion(_qt)
        const o = li * 12
        // 左上 = pos - ex + ey
        pos[o] = x - _ex.x + _ey.x
        pos[o + 1] = y - _ex.y + _ey.y
        pos[o + 2] = z - _ex.z + _ey.z
        // 右上 = pos + ex + ey
        pos[o + 3] = x + _ex.x + _ey.x
        pos[o + 4] = y + _ex.y + _ey.y
        pos[o + 5] = z + _ex.z + _ey.z
        // 左下 = pos - ex - ey
        pos[o + 6] = x - _ex.x - _ey.x
        pos[o + 7] = y - _ex.y - _ey.y
        pos[o + 8] = z - _ex.z - _ey.z
        // 右下 = pos + ex - ey
        pos[o + 9] = x + _ex.x - _ey.x
        pos[o + 10] = y + _ex.y - _ey.y
        pos[o + 11] = z + _ex.z - _ey.z
      }
      page.geometry.attributes.position.needsUpdate = true
    }
    // 避免 TS 对 _v 未使用的告警（保留给后续调试）
    void _v
  })

  const onMove = (page: Page) => (e: ThreeEvent<PointerEvent>) => {
    const fi = e.faceIndex ?? 0
    const li = Math.floor(fi / 2)
    if (li < 0 || li >= page.count) return
    const gi = page.start + li
    const nodeIdx = cards[gi].nodeIdx
    e.stopPropagation()
    const ui = useUI.getState()
    if (ui.hovered !== nodeIdx) ui.setHovered(nodeIdx)
  }

  const onOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    useUI.getState().setHovered(null)
  }

  const onClick = (page: Page) => (e: ThreeEvent<MouseEvent>) => {
    const fi = e.faceIndex ?? 0
    const li = Math.floor(fi / 2)
    if (li < 0 || li >= page.count) return
    e.stopPropagation()
    const nodeIdx = cards[page.start + li].nodeIdx
    const ne = (e as unknown as { nativeEvent?: MouseEvent }).nativeEvent
    anim.pinnedFrom = ne ? { x: ne.clientX, y: ne.clientY } : null
    const ui = useUI.getState()
    ui.setPinned(ui.pinned === nodeIdx ? null : nodeIdx)
  }

  return (
    <>
      {pages.map((page, i) => (
        <mesh
          key={i}
          geometry={page.geometry}
          material={page.material}
          frustumCulled={false}
          onPointerMove={onMove(page)}
          onPointerOut={onOut}
          onClick={onClick(page)}
        />
      ))}
    </>
  )
}
