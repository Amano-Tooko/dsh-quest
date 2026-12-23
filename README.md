# dsh-quest

<!-- mcp-name: io.github.Amano-Tooko/dsh-quest -->

<p align="center">
  <img src="assets/quest-cover.png" alt="dsh-quest · DSH 与 Codex 的 AI 任务编排与验收" width="800">
</p>

<p align="center">
用 <strong>Quick</strong> 把训练、仿真或编译放到后台，用 <strong>Plan</strong> 按依赖顺序执行多个步骤。<br>
Quest 按你设定的日志关键词、输出文件或指标验收每一步，并在控制台保留运行记录。
</p>

<p align="center">
  <a href="#快速开始--quick-start">快速开始</a> &nbsp;·&nbsp;
  <a href="README-MCP.md">MCP 指南</a> &nbsp;·&nbsp;
  <a href="https://www.npmjs.com/package/dsh-quest-service">npm</a> &nbsp;·&nbsp;
  <a href="docs/ARCHITECTURE.md">架构</a> &nbsp;·&nbsp;
  <a href="PLAN-TEMPLATE.md">任务线格式</a>
</p>

<p align="center">
  <sub>
    <strong>简体中文</strong> ·
    <a href="README.en.md">English</a>
  </sub>
</p>

[![version](https://img.shields.io/github/v/tag/Amano-Tooko/dsh-quest?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&sort=semver) ](https://github.com/Amano-Tooko/dsh-quest/releases) [![npm](https://img.shields.io/npm/v/dsh-quest-service)](https://www.npmjs.com/package/dsh-quest-service) [![Dsh Quest MCP on mcprush](https://mcprush.com/badge/dsh-quest-mcp/score.svg)](https://mcprush.com/to/dsh-quest-mcp?ref=badge)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-amano-tooko-dsh-quest-a95ab611/badge.svg)](https://www.tensorblock.co/mcp/servers/github-amano-tooko-dsh-quest-a95ab611)


---

## 它能帮你做什么

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>1. 长任务不占终端</strong><br><br>
      训练、仿真、编译在后台独立进程跑，对话回合不被挂死，会话退出进程也不死。
    </td>
    <td width="50%" valign="top">
      <strong>2. 成没成，机器说了算</strong><br><br>
      派单时写死 success 判据（关键词 / 产物 / 指标），结束时强制执行——不听模型自述。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>3. 多节点任务线</strong><br><br>
      <code>after</code> 串依赖、<code>when</code> 做条件分支；意图节点可以在代码没写之前先立上画布。
    </td>
    <td width="50%" valign="top">
      <strong>4. 回执找对人 + 控制台</strong><br><br>
      谁派的活回给谁；控制台有任务线路线图、正在跑什么、每个节点的状态 / 判定 / 耗时，点开就是日志。
    </td>
  </tr>
</table>

<p align="center">
  <img src="assets/dashboard-tasks.png" alt="dsh-quest 控制台" width="760">
</p>

---

## 更多能力 / Highlights

- **多 Agent 协作有章法**：子对话并行推进大阶段、失败自动修复（带预算）、控制台画板随时可查
- **实验账本与环境指纹**：每次终态自动记一条（命令 / 车道 / 解释器版本 + git HEAD / 判定），append-only，翻会话也能查"试过什么、结果如何"
- **运行中守护**：`watch_rules` 盯 NaN/OOM（可配击杀）、`progress_minutes` 进度推送、五级判定 + 超时护栏
- **断点恢复**：机器重启后检测被腰斩的任务，可续跑（`resume_on_boot`）
- **通知出口 provider 无关**：Telegram / 钉钉 / 飞书 / 企业微信 / ntfy 的 webhook 模板
- **[Codex 岗位与权限](docs/CODEX-GOVERNANCE.zh-CN.md)**（默认关闭）可按工作区区分主对话、执行者和审核员，明确谁能派单、谁能执行、谁负责独立审核。

## 快速开始 / Quick Start

按使用的客户端任选一种安装方式。

### DeepSeek Harness（DSH）

运行 `npx dsh-quest-service install`，在浏览器向导中勾选所需组件。向导支持镜像加速。需要从源码部署插件或管理服务时，见[手动安装](docs/GUIDE.md#manual-setup)。

### Codex

需要 Node.js、npm 和支持 `codex plugin` 的 Codex CLI。已有源码的用户可直接在仓库根目录从 `npm ci` 开始。

```sh
git clone https://github.com/Amano-Tooko/dsh-quest.git
cd dsh-quest
npm ci
node tools/install-codex.mjs
codex mcp get quest
```

安装器会添加本地插件市场 `dsh-quest-local`，安装含 Skill 的 `quest` 工作流插件，并单独注册 MCP。**安装后请保留源码目录**。如果已有同名 MCP 配置，安装器会保留它。请用最后一条命令确认入口指向当前仓库的 `mcp-server.mjs`。

Codex 默认用 `quest_wait` 查询结果。需要向原线程投递回执或启用岗位权限时，见 [Codex 配置与验收](README-MCP.md#codex)。

### 其他 MCP 客户端

按 [MCP 接入指南](README-MCP.md) 配置 `mcpServers`。

## 5 分钟上手 / First run

1. **连接 Quest**。完成上面的安装后，在客户端新开一个会话。
2. **检查工具**。确认能看到 `quest_run`、`quest_plan` 和 `quest_log`。
3. **跑一个最小任务**：建一个 `hello.py`（内容 `print("hello")`），然后对 AI 说：

   > 用 quest_run 跑 `python hello.py`，success 关键词 `hello`。

   打开 http://127.0.0.1:3110/dashboard ，应能看到这条任务、判定（ok）和日志尾。
   这就是最小闭环：派单 → 后台跑 → 机器判 → 看回执。
4. **多步任务**：用 `quest_plan` 写任务线（`---node: 节点id---` 格式，见下文「任务线格式」），用 `after:` 串依赖。
5. **让 AI 自觉用**：把 [README-MCP.md](README-MCP.md) 里的「采用纪律」贴进你的项目 `AGENTS.md` / `CLAUDE.md`。


---

## 🎄 彩蛋：年度节点圣诞树（`tree/`）

控制台右上角 **「🎄 圣诞树」** → http://127.0.0.1:3110/tree/ 。它把你**本机 quest 账本里的年度节点**长成一棵 3D 圣诞树：爆炸（`空格` 或手势）时点任意节点卡 → 同一张「大卡片」从点击处放大到画面正中（归属 → 当前节点 → 干了什么/输出 → 关键词 GitHub 徽章 → 每周实验节奏柱状图）；树收回时卡片沿原路缩回树里。录屏/展示可用 `/tree/?clean=1`（隐藏 HUD，只留 3D 场景）。

源码、数据口径与复现步骤见 **[tree/README.md](tree/README.md)**。仓库只含源码与静态资源，**不含你的节点数据/构建产物**（已在 `.gitignore`）；克隆后需要自己生成数据并构建：

```sh
cd tree && npm install && npm run data && npm run build
# 重启 quest 服务后打开 http://127.0.0.1:3110/tree/
```

## 文档

- [详细文档 docs/GUIDE.md](docs/GUIDE.md) —— 架构 / 功能 / 手动安装 / 通知出口 / 任务线格式 / 跨 Agent / 安全边界
- [产物流转与车道核对 docs/ARCHIVE.md](docs/ARCHIVE.md) —— out/verified/rejected 约定、参考脚本 `tools/quest_archive.py`（review / promote / reject / check）
- [工作区模板 templates/](templates/) —— PROJECT.md 宪章、冒烟 handoff、组共享记忆、组配置示例
- [MCP 指南 README-MCP.md](README-MCP.md) —— 任意 MCP 客户端（Claude Code / Cursor / Codex …）的接入方式
- [任务线格式 PLAN-TEMPLATE.md](PLAN-TEMPLATE.md)
- [架构说明 docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [设计取舍 docs/DESIGN.md](docs/DESIGN.md)
- [更新日志 CHANGELOG.md](CHANGELOG.md)

## 术语

| 词 | 意思 |
|---|---|
| 任务线 / plan | `plan.md` 里的一串节点，`after` 串依赖、`when` 做分支 |
| 节点 / node | 任务线里的一步：命令 + success 判据 |
| 判据 / success | 机器能核对的成功条件：关键词 / 产物 / 指标 |
| 判定 / verdict | 跑完的机器结论：ok / crashed / timeout / suspect / aborted |
| 回执 / receipt | 节点终态通知，按 by 署名送回派单的会话 |
| 门禁 / gate | 危险或可疑命令挂起、等人确认 |
| 工人 / worker | 执行节点的那一步（也可以是子对话） |
| 账本 / ledger | 工作区的 append-only 事件记录 |

[![dsh-quest MCP server](https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest/badges/score.svg)](https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest)
官方 MCP Registry 已收录 `io.github.Amano-Tooko/dsh-quest`。

## 生态

可选生态模块（独立仓库）：[cae-lanes](https://github.com/Amano-Tooko/cae-lanes)（CAE 仿真辅助） · [paper-fetch-mcp](https://github.com/Amano-Tooko/paper-fetch-mcp)（论文全文获取） · [mcp-libre](https://github.com/Amano-Tooko/mcp-libre)（docx↔pdf） · [qq-bridge-work](https://github.com/Amano-Tooko/qq-bridge-work)（QQ 桥）

## License

MIT

如果这个项目对你有用，点个 star 会让更多人看到它。
