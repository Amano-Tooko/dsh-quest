import { EffectComposer, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'

/**
 * 后期处理：Bloom 阈值 0.8、强度 1.2（硬指标）+ ACES 色调映射 + 暗角。
 */
export function Effects() {
  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      <Bloom
        mipmapBlur
        luminanceThreshold={0.8}
        luminanceSmoothing={0.22}
        intensity={1.2}
        radius={0.62}
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette eskil={false} offset={0.24} darkness={0.72} />
    </EffectComposer>
  )
}
