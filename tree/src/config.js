// 设计参数（可以改）；业务数据（节点、方向、关键词、数字…）一律不从这里的常量来。
export const CONFIG = {
  camera: { position: [0, 4, 20], fov: 40, target: [0, 1.2, 0] },
  tree: { height: 13.2, radius: 4.6, topY: 7.3, baseY: -5.9 },
  needlesPerNode: 6,
  cards: { count: 64, domainQuota: 2, seed: 20261225 },
  ornaments: { balls: 150, lights: 240, gifts: 36, seed: 7 },
};

export const VERDICT_LABEL = {
  0: '成功',
  1: '存疑',
  2: '失败',
  3: '取消',
  4: '未结',
};
