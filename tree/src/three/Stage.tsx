import { Suspense, useMemo } from 'react'
import { Environment, MeshReflectorMaterial, Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import { GLOW_GOLD } from '../config'

/**
 * 舞台：Lobby HDRI 环境光（st_fagans_interior = drei 的 lobby 预设）+ 墨绿大理石反射地面
 * + 金圈底座 + 金色浮尘。
 */
export function Stage() {
  const hdri = useMemo(() => new URL('hdri/st_fagans_interior_1k.hdr', document.baseURI).toString(), [])
  const glowGold = useMemo(() => new THREE.Color().setRGB(GLOW_GOLD[0] * 0.56, GLOW_GOLD[1] * 0.56, GLOW_GOLD[2] * 0.56), [])
  const glowGold2 = useMemo(() => new THREE.Color().setRGB(1.15, 0.82, 0.32), [])

  return (
    <>
      <color attach="background" args={['#02120d']} />
      <fog attach="fog" args={['#02120d', 28, 60]} />

      <Suspense fallback={null}>
        <Environment files={hdri} environmentIntensity={1.05} resolution={256} />
      </Suspense>

      {/* 灯光：顶部暖主光 + 祖母绿轮廓光 + 暖色补光 */}
      <ambientLight intensity={0.16} color="#b6dcc8" />
      <spotLight
        position={[0, 17, 9]}
        angle={0.58}
        penumbra={0.95}
        intensity={1200}
        distance={60}
        decay={2}
        color="#fff0c8"
      />
      <pointLight position={[-7.2, 7.2, -3.5]} intensity={140} distance={34} decay={2} color="#1ed9a2" />
      <pointLight position={[6.8, 4.2, 4.5]} intensity={85} distance={30} decay={2} color="#ffb95a" />

      {/* 金色浮尘 */}
      <Sparkles
        count={130}
        scale={[24, 13, 20]}
        position={[0, 6.6, 0]}
        size={2.6}
        speed={0.25}
        opacity={0.6}
        color="#ffd68a"
        noise={0.6}
      />

      {/* 墨绿大理石反射地面 */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.42, 0]}>
        <circleGeometry args={[34, 96]} />
        <MeshReflectorMaterial
          resolution={512}
          blur={[300, 80]}
          mixBlur={0.85}
          mixStrength={7}
          depthScale={1.4}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.6}
          color="#05201a"
          metalness={0.74}
          roughness={0.56}
          mirror={0.45}
        />
      </mesh>

      {/* 底座 */}
      <mesh position={[0, -0.2, 0]}>
        <cylinderGeometry args={[4.85, 5.15, 0.46, 96]} />
        <meshStandardMaterial color="#062a1f" metalness={0.82} roughness={0.28} envMapIntensity={1.05} />
      </mesh>
      <mesh position={[0, 0.045, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[4.86, 0.035, 12, 180]} />
        <meshBasicMaterial color={glowGold} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.035, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[3.35, 0.018, 10, 160]} />
        <meshBasicMaterial color={glowGold2} toneMapped={false} />
      </mesh>
    </>
  )
}
