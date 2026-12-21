import type { Domain } from './types'

/**
 * 「大标题」：2026 年的十个阶段性项目。
 * 与年报的十条研究方向一一对应；卡片上最醒目的大字就是它，节点名退为小字副标题。
 */
export const STAGE_TITLES: Record<string, string> = {
  active_ctrl: '声学/流体主动控制',
  music_ai: '自动扒谱/音频AI',
  neural_op: '声学神经算子',
  quant_rl: '量化交易与RL博弈',
  piml_mech: 'PIML触觉力学',
  thesis_doc: '毕业论文与文档自动化',
  lit_radar: '文献计量与热点流向',
  duct_inv: '管道逆设计自动化',
  agent_infra: 'Agent/MCP工程基础设施',
  other: '零散试验',
}

export function stageTitleOf(domain: Domain): string {
  return STAGE_TITLES[domain.id] ?? domain.name
}
