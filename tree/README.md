# 🎄 tree · 年度节点圣诞树（dsh-quest 彩蛋）

用**你自己本机 quest 账本里的年度节点**长成一棵 3D 圣诞树：针叶 = 每个节点（按方向上色，成功更亮）；礼物盒 / 彩球 / 灯 = 装饰；树上挂的是节点拍立得。

爆炸（CHAOS）时点击任意一张卡片 → 同一张「大卡片」从点击位置 FLIP 放大到画面正中：归属 → 当前节点 → 干了什么 / 输出 → 关键词 GitHub 徽章 → 每周实验节奏柱状图；树收回（FORMED）时卡片沿原路缩回消失，回到树里。

> **所有业务数据来自 `tree/public/data/` 的三个 JSON（或本机 quest API 现生成）——代码里不写死节点数、方向名、关键词、次数、摘要、工作区等。换一份同 schema 的数据，不用改代码。**
> `tree/public/data/` 与 `tree/dist/` 含节点摘要 / 工作区 / 构建产物，已 gitignore，**不进公开仓库**。

## 一键复现（本机）

前置：Node.js ≥ 20；**quest 服务在跑**（默认 `http://127.0.0.1:3110`），令牌 `~/.dsh/quests/.token` 可读。方向归并规则与 quest 控制台共用 `~/.dsh/quests/tech-radar-domains.json`（没有就按工作区目录名分组）。

在**仓库根目录**执行：

```sh
cd tree
npm install
npm run data     # 调本机 quest API → public/data/{tree-data,direction-report,quest-details}.json
npm run build    # tsc --noEmit && vite build → tree/dist/
cd ..
# 重启 quest 服务（若在跑）后打开：http://127.0.0.1:3110/tree/
```

`server.mjs` 已经加了 `/tree/` 静态路由：`/tree` → 重定向到 `/tree/`；dist 不存在时会返回一段「怎么构建」的提示页。`tree/dist` 没有提交进仓库，所以克隆后要先按上面步骤构建。

开发模式（Vite 热更新，不依赖 quest 服务托管）：

```sh
cd tree
npm run data     # 先生成数据
npm run dev      # http://127.0.0.1:5173/
# 或 npm run tree：data + dev 一条龙
```

**录屏 / 展示用清洁版**：在 `/tree/` 后加 `?clean=1` → 隐藏 HUD，只剩 3D 场景。

## 交互

| 操作 | 效果 |
|---|---|
| `空格` | `CHAOS`（unleash 爆炸） ⇄ `FORMED`（归位成树） |
| `R` | 相机复位到 `[0,4,20]`、fov 40 |
| 鼠标拖拽 / 滚轮 | 旋转视角 / 缩放 |
| CHAOS 中悬停卡片 | 卡片抬出放大、转向相机 |
| CHAOS 中**点击任意节点卡** | 同一张「大卡片」用 FLIP 从点击处 0.48s 放大到画面正中（同一时刻只有这一张卡，没有第二块面板、没有 A→B 换卡/闪切） |
| 再按空格让树收回 | 大卡片 0.34s 沿原路缩回点击处并淡出 → 取消 pinned → 树完整归位，终帧只剩树 |
| 点击空白 | 关闭大卡片 |
| 手势（HUD 版） | 张开手掌 = unleash → CHAOS；握拳 = 归位 → FORMED；掌心移动调视角（MediaPipe，本地推理） |

大卡片（象牙白相纸 + 烫金边 + 深祖母绿窗）内，从上到下全在一张卡里：

1. 小标签「归属」→ 大字方向名 → 工作区路径；
2. 小标签「当前节点」→ 小一号字节点名 + 判定徽章 + 耗时 / 日期 / 退出码 / via；
3. 「干了什么 / 输出」→ quest 原始摘要（清理 markdown 记号后约 230 字截断）；
4. 「01 涉猎方向（关键词）」→ 14 个 GitHub 风格徽章（左深灰标签 + 右蓝色次数，名称与次数从数据读）；
5. 「02 每周实验节奏（节点数）」→ 堆叠柱形图（柱上方周总数、下方 MM-DD），当前方向高亮、其它方向压暗；
6. 底部数据来源小字。

## 数据（本地生成，不进仓库）

`npm run data` → `scripts/build-tree-data.mjs` → 写 `public/data/`：

| 文件 | 内容 |
|---|---|
| `tree-data.json` | `meta`（year / from / to / total / ok / okRate / hours / workspaces / longest / external / weeks / generatedAt）、`domains[]`（id、name、color、count、hours）、`nodes[]`（`i` 节点名、`m` 摘要、`t` 时间戳 ms、`s` 运行秒、`v` 判定 0成功/1存疑/2失败/3取消/4未结、`d` 方向索引） |
| `direction-report.json` | `meta`（span/generatedAt/totalNodes/totalHours/okRate/workspaceCount）、`domains[]`（id/name/nodes/hours/color）、`techs[]`（id/short/name）、`matrix`（domains × techs 命中次数）、`weeks[]`（week/total/byDomain）、`keywords[domainId]`（全部 techs 的计数，按次数降序） |
| `quest-details.json` | 以选中卡片在 `tree-data.json nodes[]` 的全局索引为键：完整 `summary`、`command`、`via`、`exitCode`、`runSeconds`、`startedAt/endedAt`、`workspace`、`wsKey`、`status`、`verdict` |

生成口径（`scripts/build-tree-data.mjs`）：

- 取 `/api/workspaces` → 过滤 `!junk && nodes > 0` → 并发 6 路 `/api/status?ws=…` 的 `plan.nodes`；只收集**真正跑过**（有 verdict / startedAt / endedAt / 终态）且归属当前年份的节点；
- 方向归类复用 `../lib/tech-radar.mjs` 的 `TECH_RULES` 与 `tech-radar-domains.json`；没有自定义规则就用工作区目录名；
- 关键词矩阵由 `TECH_RULES` 匹配每个节点的 `id + command + summary` 动态统计；每周节奏按 ISO 周（周一起）统计并补齐空周；
- 选卡（140 张）与 `src/data/select.ts` 使用同一套确定性规则（每方向保底 12、成功优先/耗时降序、全局最长 24、固定种子洗牌补齐），所以 `quest-details.json` 的键与页面上的卡片索引一一对应；
- 令牌只从 `~/.dsh/quests/.token` 读，不写在代码里、不进前端。参数 `--out <dir>`、`--year`、`--base <url>`、`--quest-home <dir>` 可改。

> 数据随账本/时间变化：每次 `npm run data` 现算；本仓库不附带任何业务数据。

## 目录

```
tree/
├── scripts/build-tree-data.mjs   # quest API → public/data 三份 JSON（不进仓库）
├── src/
│   ├── App.tsx                   # 加载数据 + 场景/UI；?clean=1 走 CleanOverlay
│   ├── state.ts                  # useUI / anim / view；phase、pinned、pinnedFrom
│   ├── config.ts                 # 设计参数（相机、树高、Bloom…）
│   ├── data/                     # types / load / quest / report / select / stage / format
│   ├── three/                    # Scene、Foliage(Shader Points)、Ornaments(Instanced)、NodeCards(拍立得 atlas+FLIP 目标)、Stage、Star、CameraRig、Effects
│   ├── ui/                       # Hud、CleanOverlay（单张大卡片）、FocusDetail、GesturePanel
│   └── gesture/gesture.ts        # MediaPipe HandLandmarker
├── public/hdri/                  # Lobby HDRI（本地）
├── public/mediapipe/             # wasm + hand_landmarker.task（本地）
├── public/data/                  # 本地生成，gitignore
├── dist/                         # 本地构建，gitignore
├── index.html / vite.config.ts / tsconfig.json / package.json
└── README.md
```

## 在 quest 控制台里的入口

- `server.mjs`：`GET /tree/` 静态托管 `tree/dist/`（无令牌检查，纯静态资源；`tree/dist` 缺失时提示构建步骤）。
- `dashboard-v2.html` 页头：右侧「🎄 圣诞树」小链接 → `/tree/`。

## 隐私 / 发布注意

- `public/data/*.json` 含节点名、摘要、命令、工作区路径——**不要提交**；`.gitignore` 已忽略 `tree/public/data/` 与 `tree/dist/`。
- 仓库只保留源码、数据生成脚本与本地化静态资源（HDRI、MediaPipe wasm/model，均公开第三方资源）。
- 团队里其他人要预览：克隆后按上面「一键复现」跑 `npm run data && npm run build`（需要能访问他们自己的 quest 服务与令牌）。

## 已知限制

- 需要桌面 Chrome/Edge（WebGL2）；1080p 约 60fps 需硬件加速。
- 手势（HUD 版）需要摄像头权限；拒绝或无摄像头时自动降级为鼠标/按钮；MediaPipe 全部本地推理，视频不上传。
- 本目录不包含录屏/自动 QA 脚本（录制是在外部工作区用 Playwright + CDP screencast + ffmpeg 完成的）；需要时可另加。
