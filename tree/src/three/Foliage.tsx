import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TREE } from '../config'
import { anim } from '../state'
import type { TreeData } from '../data/types'
import { mulberry32 } from '../data/select'

/** 每个节点长成一簇针叶（5 粒） */
const NEEDLES_PER_NODE = 5
const FOLIAGE_SEED = 0xf01a6e

const vertexShader = /* glsl */ `
uniform float uProgress;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uOpacity;

attribute vec3 aChaos;
attribute vec3 aTarget;
attribute vec3 aColor;
attribute float aSeed;
attribute float aSize;
attribute float aDelay;

varying vec3 vColor;
varying float vGlow;
varying float vTone;

void main() {
  float p = clamp((uProgress - aDelay) / (1.0 - aDelay), 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);

  vec3 c = aChaos;
  float chaos = 1.0 - p;
  // 混沌态：绕 Y 轴缓慢旋搅，每粒有自己的速度与初始相位
  float ang = (uTime * (0.03 + 0.11 * fract(aSeed * 7.31)) + aSeed * 6.2831) * chaos;
  float cs = cos(ang);
  float sn = sin(ang);
  c.xz = vec2(c.x * cs + c.z * sn, -c.x * sn + c.z * cs);
  c.y += sin(uTime * 0.55 + aSeed * 41.0) * 0.3 * chaos;

  vec3 pos = mix(c, aTarget, p);
  // 成形后极轻微的呼吸，让树是“活的”
  pos.x += sin(uTime * 0.7 + aSeed * 17.0) * 0.012 * (1.0 - chaos);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float shimmer = 0.72 + 0.28 * sin(uTime * (0.8 + 2.4 * fract(aSeed * 13.7)) + aSeed * 60.0);
  vGlow = mix(0.5 + 0.5 * chaos, shimmer, 0.72);
  vColor = aColor;
  vTone = 0.86 + 0.28 * shimmer;

  gl_PointSize = aSize * uPixelRatio * (uSize / -mv.z) * (0.82 + 0.3 * shimmer);
}
`

const fragmentShader = /* glsl */ `
uniform float uOpacity;
varying vec3 vColor;
varying float vGlow;
varying float vTone;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  if (d > 0.5) discard;

  float halo = smoothstep(0.5, 0.0, d);
  float core = smoothstep(0.24, 0.0, d);
  vec3 col = vColor * vTone + vec3(1.0, 0.8, 0.45) * core * 0.28;
  float alpha = (halo * halo * 0.85 + core * 0.3) * vGlow * uOpacity;
  gl_FragColor = vec4(col * (0.85 + 0.3 * vGlow), alpha);
}
`

/**
 * 针叶系统：THREE.Points + 自定义 ShaderMaterial。
 * 全量 10,833 个节点 → 每节点 5 粒针叶（≈5.4 万粒）。
 * 顶点着色器里完成双坐标 lerp（aChaos ↔ aTarget），uProgress 由 useFrame 更新。
 */
export function Foliage({ data }: { data: TreeData }) {
  const built = useMemo(() => {
    const { nodes, domains } = data
    const count = nodes.length * NEEDLES_PER_NODE
    const rng = mulberry32(FOLIAGE_SEED)

    const targets = new Float32Array(count * 3)
    const chaos = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const seeds = new Float32Array(count)
    const sizes = new Float32Array(count)
    const delays = new Float32Array(count)

    const emerald = new THREE.Color('#0f8a5c')
    const gold = new THREE.Color('#ffd76a')
    const domColor = new THREE.Color()
    const col = new THREE.Color()

    const H = TREE.H
    const R = TREE.R
    const baseY = TREE.baseY
    const cy = TREE.chaosY
    const cr = TREE.chaosR
    const GOLDEN = Math.PI * (3 - Math.sqrt(5))

    let p = 0
    for (let n = 0; n < nodes.length; n++) {
      const node = nodes[n]
      const dom = domains[node.d] ?? domains[domains.length - 1]
      domColor.set(dom.color)

      // —— TargetPosition：圆锥面上的一个点（按侧面积均匀 → 底部更密）
      const u = rng()
      const yLocal = H * (1 - Math.sqrt(1 - u))
      const theta = n * GOLDEN + (rng() - 0.5) * 0.7
      const rad = R * (1 - yLocal / H) * (0.86 + rng() * 0.14)
      const bx = Math.cos(theta) * rad
      const bz = Math.sin(theta) * rad
      const by = baseY + yLocal

      // 颜色：深祖母绿打底，按方向色染一点；成功节点更亮，失败/取消更沉
      const mix = 0.16 + rng() * 0.17
      col.copy(emerald).lerp(domColor, mix)
      col.lerp(gold, node.v === 0 ? 0.035 : 0.0)
      const vScale = node.v === 0 ? 1.0 : node.v === 1 ? 0.84 : node.v === 3 || node.v === 4 ? 0.6 : 0.7

      const delay = 0.015 + rng() * 0.2

      for (let k = 0; k < NEEDLES_PER_NODE; k++) {
        // 针叶簇：在节点目标点周围一小团抖动（朝外/朝下偏一点，像针叶）
        const jx = (rng() - 0.5) * 0.24
        const jy = (rng() - 0.5) * 0.2 - 0.03
        const jz = (rng() - 0.5) * 0.24
        targets[p * 3] = bx + jx
        targets[p * 3 + 1] = by + jy
        targets[p * 3 + 2] = bz + jz

        // —— ChaosPosition：球形空间内的均匀随机点
        const z = rng() * 2 - 1
        const a = rng() * Math.PI * 2
        const rr = cr * Math.cbrt(rng())
        const s = Math.sqrt(Math.max(0, 1 - z * z))
        chaos[p * 3] = Math.cos(a) * s * rr
        chaos[p * 3 + 1] = cy + z * rr
        chaos[p * 3 + 2] = Math.sin(a) * s * rr

        const shade = (0.74 + rng() * 0.42) * vScale
        colors[p * 3] = col.r * shade
        colors[p * 3 + 1] = col.g * shade
        colors[p * 3 + 2] = col.b * shade

        seeds[p] = rng()
        sizes[p] = 1.0 + rng() * 1.55
        delays[p] = delay
        p++
      }
    }

    const geometry = new THREE.BufferGeometry()
    const targetAttr = new THREE.BufferAttribute(targets, 3)
    geometry.setAttribute('position', targetAttr)
    geometry.setAttribute('aTarget', targetAttr)
    geometry.setAttribute('aChaos', new THREE.BufferAttribute(chaos, 3))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1))
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5.2, 0), 16)

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uSize: { value: 62 },
        uOpacity: { value: 1.0 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    })

    return { geometry, material, count }
  }, [data])

  useFrame((state) => {
    const u = built.material.uniforms
    u.uProgress.value = anim.progress
    u.uTime.value = state.clock.elapsedTime
    u.uPixelRatio.value = state.gl.getPixelRatio()
  })

  return <points geometry={built.geometry} material={built.material} frustumCulled={false} />
}
