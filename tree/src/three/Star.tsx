import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TREE } from '../config'

/** 树尖的金色五角星 + 柔光晕 */
export function Star() {
  const ref = useRef<THREE.Mesh>(null)

  const { starGeometry, starMaterial, glowTexture } = useMemo(() => {
    const shape = new THREE.Shape()
    const outer = 0.62
    const inner = 0.28
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner
      const a = Math.PI / 2 + (i * Math.PI) / 5
      const x = Math.cos(a) * r
      const y = Math.sin(a) * r
      if (i === 0) shape.moveTo(x, y)
      else shape.lineTo(x, y)
    }
    shape.closePath()
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.04,
      bevelThickness: 0.035,
      curveSegments: 4,
    })
    g.translate(0, 0, -0.09)

    const starMaterial = new THREE.MeshStandardMaterial({
      color: '#ffd266',
      metalness: 0.95,
      roughness: 0.16,
      emissive: '#ffb238',
      emissiveIntensity: 1.15,
      envMapIntensity: 1.6,
    })

    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const ctx = c.getContext('2d')!
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, 'rgba(255,236,180,1)')
    grad.addColorStop(0.25, 'rgba(255,205,110,0.55)')
    grad.addColorStop(0.6, 'rgba(255,170,60,0.16)')
    grad.addColorStop(1, 'rgba(255,150,40,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 128)
    const glowTexture = new THREE.CanvasTexture(c)
    glowTexture.colorSpace = THREE.SRGBColorSpace

    return { starGeometry: g, starMaterial, glowTexture }
  }, [])

  useFrame((state) => {
    if (ref.current) {
      ref.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.45) * 0.55
      ref.current.position.y = Math.sin(state.clock.elapsedTime * 0.9) * 0.05
    }
  })

  const y = TREE.baseY + TREE.H + 0.7
  return (
    <group position={[0, y, 0]}>
      <mesh ref={ref} geometry={starGeometry} material={starMaterial} />
      <sprite scale={[2.9, 2.9, 1]}>
        <spriteMaterial
          map={glowTexture}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          opacity={0.62}
        />
      </sprite>
      <pointLight color="#ffd88a" intensity={42} distance={18} decay={2} position={[0, 0.2, 0]} />
    </group>
  )
}
