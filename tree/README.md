# quest-tree · 年度圣诞树 🎄（彩蛋）

用你自己 **quest 账本**里的一年节点，生成一棵 3D 圣诞树：
针叶 = 每个节点（按方向上色，成功更亮）；彩球 / 灯 / 礼物 = 装饰；树上卡片 = 节点拍立得——
炸开后点一张卡片，会放大到画面正中，看到它的归属方向、判定、耗时、摘要、关键词徽章和每周实验节奏。

> 所有业务数据（节点数、方向名、关键词、次数、周、摘要…）都来自 `public/data/` 里的三个 JSON，
> **代码里不写死**。换一份同 schema 的数据，不用改代码。

## 一键跑

前置：Node.js ≥ 20；本机 **quest 服务在跑**（默认 `http://127.0.0.1:3110`），令牌 `~/.dsh/quests/.token` 可读。

```sh
cd tree
npm install
npm run data     # 调本机 quest API → 写 public/data/*.json（不跑就看不到数据）
npm run dev      # 或者直接 npm run tree（data + dev 一条龙）
```

打开终端打印的地址。**录屏/截图用清洁版**：地址后面加 `?clean=1`（隐藏 HUD，只剩 3D 场景）。

- 空格：炸开（CHAOS）⇄ 归位（FORMED）
- 拖拽旋转 / 滚轮缩放
- 炸开后点任意卡片：一张大卡片 FLIP 放大到正中；切回归位 / 点空白处：沿原路缩回
- R：复位视角

## 生成的数据（不提交进仓库）

`npm run data` 会生成到 `public/data/`（已 gitignore——里面有你的节点摘要，别公开发）：

| 文件 | 内容 |
|---|---|
| `tree-data.json` | `meta`（year / from / to / total / ok / okRate / hours / workspaces / longest / weeks / span）、`domains[]`（id name color nodes hours okRate）、`nodes[]`（`i` 节点名 `m` 摘要 `t` 时间戳ms `s` 运行秒 `v` 判定 0成功/1存疑/2失败/3取消/4未结 `d` 方向索引） |
| `direction-report.json` | `domains[]`、`techs[]`、`matrix`（domains × techs 命中次数）、`weeks[]`（`week` `total` `byDomain`）、`keywords[domainId]` |
| `quest-details.json` | 以节点 id 为键的详情：完整 `summary`、`command`、`via`、`exitCode`、`runSeconds`、`startedAt/endedAt`、`workspace`、`status`、`verdict` |

生成脚本：`scripts/build-tree-data.mjs`
- 取 `/api/workspaces` → 每个非空工作区 `/api/status?ws=…` 的 `plan.nodes`（只算真正跑过有判定的节点）
- 方向归类复用 `../lib/tech-radar.mjs` 的 `TECH_RULES` 和 `~/.dsh/quests/tech-radar-domains.json`；没有自定义规则时用工作区目录名
- 参数：`--out <dir>`（默认 `public/data`）、`--year 2026`、`--base http://127.0.0.1:3110`、`--quest-home <dir>`
- 只读 token，不写进仓库 / 前端

## 结构

```
tree/
├── scripts/build-tree-data.mjs   # quest API → 三个 JSON
├── src/
│   ├── config.js                 # 设计参数（相机、树高、数量、种子…）——不是业务数据
│   ├── data.js                   # 加载三个 JSON
│   ├── select.js                 # 选卡片（每方向保底 / 全局最长 / 种子洗牌）+ 格式化
│   ├── textures.js               # 节点拍立得 Canvas 纹理
│   ├── TreeScene.jsx             # R3F 场景：针叶 Shader Points、彩球/灯/礼物 Instanced、卡片 Sprite、OrbitControls
│   ├── BigCard.jsx               # 节点大卡片（FLIP / 关键词徽章 / 每周柱状图）
│   ├── App.jsx / main.jsx / styles.css
├── index.html / vite.config.js / package.json
└── README.md
```

## 已知限制 / TODO

- 本版是 **MVP**：没有 MediaPipe 手势（张开手掌/握拳）、没有 Playwright→MP4 录制脚本、没有 HDRI / Bloom 后处理
- 卡片只有炸开态可点；相机交互用 three 的 OrbitControls
- `?clean=1` 隐藏全部 HUD；Space / R 仍可用
- 静态部署：`npm run build` 出 `dist/`；`public/data` 不随仓库走，需要自己生成或另放

## 关联

- 主项目：[dsh-quest](../../README.md)
- 数据来源：quest 账本 + `docs/ARCHIVE.md`（产物流转）等
