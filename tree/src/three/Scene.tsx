import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { TreeData } from '../data/types'
import { anim, useUI } from '../state'
import { Foliage } from './Foliage'
import { Ornaments } from './Ornaments'
import { NodeCards } from './NodeCards'
import { Star } from './Star'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'
import { Stage } from './Stage'

/** 全场景的进度驱动器：progress 0=CHAOS，1=FORMED，damp 平滑推进 */
function Director() {
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const target = useUI.getState().phase === 'FORMED' ? 1 : 0
    anim.progress = THREE.MathUtils.damp(anim.progress, target, 2.0, dt)
    if (Math.abs(anim.progress - target) < 0.0004) anim.progress = target
    anim.time = state.clock.elapsedTime
  })
  return null
}

export function Scene({ data }: { data: TreeData }) {
  return (
    <>
      <Director />
      <Stage />
      <CameraRig />
      <Foliage data={data} />
      <Ornaments />
      <NodeCards data={data} />
      <Star />
      <Effects />
    </>
  )
}
