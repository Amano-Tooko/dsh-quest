import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TREE } from '../config'
import { anim } from '../state'
import { mulberry32 } from '../data/select'
import { staged } from '../motion'

interface Item {
  chaos: THREE.Vector3
  target: THREE.Vector3
  qChaos: THREE.Quaternion
  qTarget: THREE.Quaternion
  axis: THREE.Vector3
  spin: number
  seed: number
  delay: number
  swirl: number
  color: THREE.Color
  /** gifts: 非均匀缩放；balls/lights: 用 radius 统一缩放 */
  scale?: THREE.Vector3
  radius?: number
  twinkleSpeed?: number
}

const GIFT_COUNT = 72
const BALL_COUNT = 168
const LIGHT_COUNT = 520

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const ORN_SEED = 0x0c4a5e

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

const _v = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _qs = new THREE.Quaternion()
const _dummy = new THREE.Object3D()

function buildItems() {
  const rng = mulberry32(ORN_SEED)
  const H = TREE.H
  const R = TREE.R
  const baseY = TREE.baseY
  const cy = TREE.chaosY
  const cr = TREE.chaosR

  // ———————————————— 礼物盒（重） ————————————————
  const giftPalette = ['#0c5c40', '#f0e2c0', '#a1112b', '#c79a3a', '#123f60', '#efe7d7']
  const gifts: Item[] = []
  for (let i = 0; i < GIFT_COUNT; i++) {
    const yLocal = H * Math.pow(rng(), 1.55) * 0.84 + 0.16
    const theta = i * GOLDEN + (rng() - 0.5) * 0.9
    const rad = R * (1 - yLocal / H) + 0.1 + rng() * 0.14
    const w = 0.34 + rng() * 0.3
    const h = w * (0.78 + rng() * 0.36)
    const d = w * (0.82 + rng() * 0.3)
    gifts.push({
      chaos: randSphere(rng, cr * 0.94, cy, new THREE.Vector3()),
      target: new THREE.Vector3(Math.cos(theta) * rad, baseY + yLocal, Math.sin(theta) * rad),
      qChaos: new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2),
      ),
      qTarget: new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rng() - 0.5) * 0.26, -theta + (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.26),
      ),
      axis: randAxis(rng),
      spin: 0.25 + rng() * 0.55,
      seed: rng(),
      delay: 0.16 + rng() * 0.1,
      swirl: 0.04 + rng() * 0.05,
      color: new THREE.Color(giftPalette[Math.floor(rng() * giftPalette.length)]),
      scale: new THREE.Vector3(w, h, d),
    })
  }

  // ———————————————— 彩球（轻） ————————————————
  const ballPalette = ['#ffd267', '#ffe6a8', '#c21433', '#0f9d6e', '#f1e6cc', '#1e7f8a']
  const balls: Item[] = []
  for (let i = 0; i < BALL_COUNT; i++) {
    const yLocal = H * (0.03 + 0.9 * rng()) + 0.08
    const theta = i * GOLDEN + (rng() - 0.5) * 0.8
    const rad = R * (1 - yLocal / H) + 0.12 + rng() * 0.12
    balls.push({
      chaos: randSphere(rng, cr * 0.97, cy, new THREE.Vector3()),
      target: new THREE.Vector3(Math.cos(theta) * rad, baseY + yLocal, Math.sin(theta) * rad),
      qChaos: new THREE.Quaternion(),
      qTarget: new THREE.Quaternion(),
      axis: randAxis(rng),
      spin: 0.4 + rng(),
      seed: rng(),
      delay: 0.04 + rng() * 0.06,
      swirl: 0.1 + rng() * 0.08,
      color: new THREE.Color(ballPalette[Math.floor(rng() * ballPalette.length)]),
      radius: 0.13 + rng() * 0.151,
    })
  }

  // ———————————————— 点缀灯（极轻） ————————————————
  const lights: Item[] = []
  const lightTints: [number, number, number][] = [
    [2.7, 1.8, 0.72],
    [2.2, 2.0, 1.55],
    [2.8, 1.32, 0.45],
    [2.35, 1.9, 1.05],
    [1.9, 2.25, 1.2],
  ]
  for (let i = 0; i < LIGHT_COUNT; i++) {
    const yLocal = H * (0.02 + 0.94 * rng()) + 0.06
    const theta = i * GOLDEN + (rng() - 0.5) * 0.5
    const rad = R * (1 - yLocal / H) + 0.14 + rng() * 0.12
    const t = lightTints[Math.floor(rng() * lightTints.length)]
    const gain = 0.8 + rng() * 0.5
    lights.push({
      chaos: randSphere(rng, cr, cy, new THREE.Vector3()),
      target: new THREE.Vector3(Math.cos(theta) * rad, baseY + yLocal, Math.sin(theta) * rad),
      qChaos: new THREE.Quaternion(),
      qTarget: new THREE.Quaternion(),
      axis: randAxis(rng),
      spin: 0.5 + rng() * 1.2,
      seed: rng(),
      delay: rng() * 0.02,
      swirl: 0.16 + rng() * 0.2,
      color: new THREE.Color().setRGB(t[0] * gain, t[1] * gain, t[2] * gain),
      radius: 0.024 + rng() * 0.05,
      twinkleSpeed: 1.2 + rng() * 2.6,
    })
  }

  // ———————————————— 几何与材质 ————————————————
  const giftBoxGeom = new THREE.BoxGeometry(1, 1, 1)
  const stripA = new THREE.BoxGeometry(0.145, 1.025, 1.025)
  const stripB = new THREE.BoxGeometry(1.025, 1.025, 0.145)
  const knot = new THREE.SphereGeometry(0.11, 10, 8).translate(0, 0.5, 0)
  const ribbonGeom = mergeGeometries([stripA, stripB, knot], false) ?? stripA.clone()

  const giftMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.28, envMapIntensity: 1.15 })
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: '#f7d37a',
    metalness: 1.0,
    roughness: 0.22,
    emissive: '#7a5412',
    emissiveIntensity: 0.35,
    envMapIntensity: 1.4,
  })
  const ballMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    metalness: 0.95,
    roughness: 0.12,
    clearcoat: 0.65,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.35,
  })
  const lightMat = new THREE.MeshBasicMaterial({ toneMapped: false })

  const makeInstanced = (geom: THREE.BufferGeometry, mat: THREE.Material, items: Item[]) => {
    const mesh = new THREE.InstancedMesh(geom, mat, items.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    return mesh
  }

  const giftMesh = makeInstanced(giftBoxGeom, giftMat, gifts)
  const ribbonMesh = makeInstanced(ribbonGeom, ribbonMat, gifts)
  const ballMesh = makeInstanced(new THREE.SphereGeometry(1, 28, 18), ballMat, balls)
  const lightMesh = makeInstanced(new THREE.IcosahedronGeometry(1, 1), lightMat, lights)

  gifts.forEach((g, i) => giftMesh.setColorAt(i, g.color))
  balls.forEach((b, i) => ballMesh.setColorAt(i, b.color))
  lights.forEach((l, i) => lightMesh.setColorAt(i, l.color))
  for (const m of [giftMesh, ribbonMesh, ballMesh, lightMesh]) {
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }

  return { gifts, balls, lights, giftMesh, ribbonMesh, ballMesh, lightMesh, giftBoxGeom, ribbonGeom }
}

/**
 * 装饰物系统：InstancedMesh
 *  - 礼物盒（重，delay 最大 / 旋搅最少）
 *  - 彩球（轻）
 *  - 点缀灯（极轻，最先被推走、飞得最远、归位最早）
 * 三类各自分配 ChaosPosition 与 TargetPosition，每帧按全局进度 Lerp。
 */
export function Ornaments() {
  const built = useMemo(() => buildItems(), [])

  useFrame((state) => {
    const th = state.clock.elapsedTime
    const prog = anim.progress
    const { gifts, balls, lights } = built

    // —— 礼物盒 + 金丝带（共用同一组矩阵）
    for (let i = 0; i < gifts.length; i++) {
      const it = gifts[i]
      const p = staged(prog, it.delay)
      const ca = (th * it.swirl + it.seed * Math.PI * 2) * (1 - p)
      const c = Math.cos(ca)
      const s = Math.sin(ca)
      _v.set(it.chaos.x * c + it.chaos.z * s, it.chaos.y, -it.chaos.x * s + it.chaos.z * c)
      _v.lerp(it.target, p)
      _q.copy(it.qChaos)
      _qs.setFromAxisAngle(it.axis, th * it.spin + it.seed * 10.0)
      _q.multiply(_qs)
      _q.slerp(it.qTarget, p)
      _dummy.position.copy(_v)
      _dummy.quaternion.copy(_q)
      _dummy.scale.copy(it.scale!)
      _dummy.updateMatrix()
      built.giftMesh.setMatrixAt(i, _dummy.matrix)
    }
    built.giftMesh.instanceMatrix.needsUpdate = true
    ;(built.ribbonMesh.instanceMatrix.array as Float32Array).set(built.giftMesh.instanceMatrix.array as Float32Array)
    built.ribbonMesh.instanceMatrix.needsUpdate = true

    // —— 彩球
    for (let i = 0; i < balls.length; i++) {
      const it = balls[i]
      const p = staged(prog, it.delay)
      const ca = (th * it.swirl + it.seed * Math.PI * 2) * (1 - p)
      const c = Math.cos(ca)
      const s = Math.sin(ca)
      _v.set(it.chaos.x * c + it.chaos.z * s, it.chaos.y, -it.chaos.x * s + it.chaos.z * c)
      _v.lerp(it.target, p)
      _dummy.position.copy(_v)
      _dummy.quaternion.identity()
      _dummy.scale.setScalar(it.radius!)
      _dummy.updateMatrix()
      built.ballMesh.setMatrixAt(i, _dummy.matrix)
    }
    built.ballMesh.instanceMatrix.needsUpdate = true

    // —— 点缀灯（闪烁：缩放呼吸）
    for (let i = 0; i < lights.length; i++) {
      const it = lights[i]
      const p = staged(prog, it.delay)
      const ca = (th * it.swirl + it.seed * Math.PI * 2) * (1 - p)
      const c = Math.cos(ca)
      const s = Math.sin(ca)
      _v.set(it.chaos.x * c + it.chaos.z * s, it.chaos.y, -it.chaos.x * s + it.chaos.z * c)
      _v.lerp(it.target, p)
      const tw = 0.62 + 0.55 * (0.5 + 0.5 * Math.sin(th * (it.twinkleSpeed ?? 1.5) + it.seed * 40))
      _dummy.position.copy(_v)
      _dummy.quaternion.identity()
      _dummy.scale.setScalar(it.radius! * tw)
      _dummy.updateMatrix()
      built.lightMesh.setMatrixAt(i, _dummy.matrix)
    }
    built.lightMesh.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <primitive object={built.giftMesh} />
      <primitive object={built.ribbonMesh} />
      <primitive object={built.ballMesh} />
      <primitive object={built.lightMesh} />
    </>
  )
}
