<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong></p>

<p align="center">
  <a href="#快速开始--quick-start"><img src="assets/quest-cover.png" alt="dsh-quest · AI 任务编排与验收" width="640"></a>
</p>

<h3 align="center">现有 AI Agent 的可靠任务执行层</h3>

<p align="center">
  让 AI 在后台跑构建、测试和批处理任务，按你设定的标准逐步验收。<br>Quest 在本地运行，支持 MCP。每一步的进度、日志和验收结果都能在控制台查看。
</p>

<p align="center">
  <a href="#快速开始--quick-start">快速开始</a> &nbsp;·&nbsp;
  <a href="https://amano-tooko.github.io/dsh-quest/?case=build"><strong>应用发布流水线</strong></a> · <a href="#codex-team">多 Agent 协作</a> · <a href="#examples">示例</a> · <a href="#demo">控制台</a> &nbsp;·&nbsp;
  <a href="PLAN-TEMPLATE.md">Plan 示例</a> &nbsp;·&nbsp;
  <a href="README-MCP.md">MCP 指南</a> &nbsp;·&nbsp;
  <a href="plugins/orca-quest/">Orca 插件</a> &nbsp;·&nbsp;
  <a href="https://github.com/Amano-Tooko/dsh-quest/issues">反馈</a>
</p>

<p align="center">
  <a href="https://github.com/Amano-Tooko/dsh-quest/releases"><img alt="version" src="https://img.shields.io/github/v/tag/Amano-Tooko/dsh-quest?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&amp;sort=semver"></a>
  <a href="https://www.npmjs.com/package/dsh-quest-service"><img alt="npm" src="https://img.shields.io/npm/v/dsh-quest-service"></a>
  <a href="https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Amano-Tooko%2Fdsh-quest/versions/latest"><img alt="Official MCP Registry: io.github.Amano-Tooko/dsh-quest" src="https://img.shields.io/badge/MCP%20Registry-listed-237d54"></a>
  <br>
  <a href="https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest"><img alt="Glama score" src="https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest/badges/score.svg"></a>
  <a href="https://mcprush.com/to/dsh-quest-mcp?ref=badge"><img alt="Dsh Quest MCP on mcprush" src="https://mcprush.com/badge/dsh-quest-mcp/score.svg"></a>
  <a href="https://www.tensorblock.co/mcp/servers/github-amano-tooko-dsh-quest-a95ab611"><img alt="Indexed on TensorBlock MCP Index" src="https://mcp-index.tensorblock.co/v1/servers/github-amano-tooko-dsh-quest-a95ab611/badge.svg"></a>
</p>

---

<p align="center">
  <a href="https://amano-tooko.github.io/dsh-quest/?case=build"><img alt="Open Live Demo" src="https://img.shields.io/badge/Live_Demo-Open_Workbench-007d73?style=for-the-badge"></a><br>
  <sub>点击「下一步」，看集成测试失败后，Quest 如何暂停后续任务、重试并完成打包。演示使用模拟数据。 <a href="https://amano-tooko.github.io/dsh-quest/?case=simulation">工程仿真实验室</a></sub>
</p>
<p align="center"><a href="https://amano-tooko.github.io/dsh-quest/?case=build"><img src="assets/workbench.gif" width="100%" alt="Quest · workflow, verification and recovery"></a></p>

## 为什么用 Quest

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>后台执行与断点续跑</strong><br><br>
      关掉对话，训练、仿真或编译仍在后台运行。机器重启后，支持断点恢复的任务可从上次保存的位置继续。
    </td>
    <td width="50%" valign="top">
      <strong>依赖调度与条件分支</strong><br><br>
      仿真结束后自动检查数据，检查通过再启动训练。如果缺了几组数据，就按预设分支补跑对应工况。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>自动验收与失败修复</strong><br><br>
      命令结束后，Quest 按约定检查日志、文件或指标。验收失败时，可按预设次数尝试自动修复并重跑。
    </td>
    <td width="50%" valign="top">
      <strong>多 Agent 协作与岗位权限</strong><br><br>
      为每个 Agent 配置岗位与权限，回执定向返回派单对话。谁派单、谁执行、验收是否通过，都能在任务账本里查到。
    </td>
  </tr>
</table>

---

<a id="codex-team"></a>

## 两人开发，一人只读审核，主对话验收

在[多 Agent 示例](examples/05-codex-team/README.md#zh)里，一个工人清理姓名中的空格，另一个工人生成问候语。审核员只读检查两个文件能否配合。**三个回执都到了，验收通过数仍是零。** 主对话还要用带空格的姓名和空白输入独立测试。

下载源码，用 Node.js 22+ 执行 `npm ci`，再运行 `node examples/05-codex-team/run.mjs`。示例使用真实的本地 Quest 服务和 MCP 桥，工人由脚本模拟，无需模型账号。

实际使用 Codex 时，子对话默认只读。管理员启用按任务写入后，主对话可逐次指定允许修改的文本文件，并选择由工人运行必测命令或由主对话复测。用 `quest_wait` 核对结果。`queue` 只请求向派单线程排队投递通知，`resume` 才会尝试唤醒，可能消耗模型额度。

<a id="demo"></a>

## 可视化工作台与 Windows 托盘

**0.15.0 新增** · 在本机打开[多智能体工作台](docs/AGENT-HUB.md)，选择 Codex 或 DSH，再按工作区查看主对话、成员和任务。如果只想在指标达标后生成报告，给上游节点开启[严格验收](docs/STRICT-SUCCESS.md)。例如，设置 `strict_success: true` 和 `success: val_loss < 0.1` 后，即使程序正常退出，缺少指标也会冻结报告。旧计划默认保持原有行为。

在本机 Quest 服务地址打开 `/workbench/`。切换工作区跟踪进度和日志，点开依赖图查看哪个节点阻塞了下游。验收记录和回执按执行批次区分。任务摘要和 Python 资源监控按需接入，原控制台仍然可用。

Windows 11 用户可以直接点托盘图标，查看进度、处理提醒或切换工作区。便携程序独立安装，通过本地签名握手连接服务。默认不开机启动，EXE 尚未进行数字签名。

<p align="center"><img src="assets/tray-light.png" width="38%" alt="Quest Tray · light"> &nbsp; <img src="assets/tray-dark.png" width="38%" alt="Quest Tray · dark"></p>

[Windows x64 ZIP · v0.13.1](https://github.com/Amano-Tooko/dsh-quest/releases/download/v0.13.1/QuestTray-0.13.1-win-x64.zip) · [安装与卸载](desktop/README.md) · [SHA-256](https://github.com/Amano-Tooko/dsh-quest/releases/tag/v0.13.1)

<a id="examples"></a>

<a id="四个可复现的用例"></a>

## 另外四个可复现的用例

下载源码后，在仓库根目录使用 Node.js 22+ 执行 `npm ci`。每个示例都会创建临时工作区，前三个仅使用本地脚本。

1. [后台执行](examples/01-background-task/)　运行一条命令，检查输出标记。
2. [并行工作流](examples/02-workflow/)　两条分支都完成后再合并结果。
3. [失败与恢复](examples/03-failure-recovery/)　缺少交付物时阻塞下游，修复后重新验收。
4. [开源仿真](examples/04-cae-simulation/)　通过 cae-lanes 运行 CalculiX 悬臂梁算例并独立复核结果。

## 快速开始 / Quick Start

> [从 0.12.2 升级？如需保留未读通知，请在停服前查看迁移步骤。](docs/UPGRADE-0.13.md)

准备好 Node.js 20 或更高版本和 npm，然后按客户端选择一种方式。

| 客户端 | 安装方式 |
| --- | --- |
| **DeepSeek Harness (DSH)** | 运行 `npx dsh-quest-service install`，按[浏览器向导](docs/INSTALLER.md)选择组件。也可[手动安装](docs/GUIDE.md#manual-setup)。 |
| **Codex** | 用下方脚本安装工作流插件、Skill 和 MCP 服务。 |
| **dsh-Go** | [Quest 手机只读插件](plugins/dsh-go-quest/)可以查看进度、验收结果和节点冻结原因。在运行 Quest 的电脑上用独立的 DSH Web 配置安装。 |
| **Orca** | [安装 Quest 插件](plugins/orca-quest/)。Orca 可能默认对新工作区启用它的 MCP 服务。请在 **设置 → MCP servers → From plugins** 中仅向受信任的 Agent 和工作区开放。已有手动配置时只保留一个 Quest 连接。 |
| 其他 MCP 客户端 | 按 [MCP 指南](README-MCP.md) 配置 `mcpServers`。 |

### Codex 源码安装

需要 Git 和支持 `codex plugin` 的 Codex CLI。已有源码时，在仓库根目录从 `npm ci` 开始。

```sh
git clone https://github.com/Amano-Tooko/dsh-quest.git
cd dsh-quest
npm ci
node tools/install-codex.mjs
codex mcp get quest
```

**安装后请保留源码目录。** 安装器会保留同名 MCP 配置。用最后一条命令确认入口指向当前仓库的 `mcp-server.mjs`。默认用 `quest_wait` 查询结果，也可[配置原线程回执](README-MCP.md#codex)。

### 5 分钟上手 / First run

新开一个会话，确认能看到 `quest_run`、`quest_plan` 和 `quest_log`，然后发出这条指令。

> 用 quest_run 在当前工作区执行 `node -e "console.log(42)"`，把 42 设为成功关键词。运行结束后，给我看判定和日志。

打开[本机控制台](http://127.0.0.1:3110/dashboard)，检查日志中是否出现 `42`，判定是否为 `ok`。

---

## Quest Verifier

[独立验收包](plugins/quest-verifier/README.zh.md) 可离线核验本轮产物、测试、数值指标、外部操作回执与工具调用轨迹，无需启动 Quest 服务。支持 JavaScript、CLI、只读 MCP 和 DSH。宿主决定是否交单，Quest 负责调度、[调用预算](docs/TASK-BUDGET.md)、自动修复、[中断恢复](docs/EFFECT-RECOVERY.md)及通知。

## 更多

- **DSH Super Kanban** · [把指定节点的回执导出到看板任务卡](docs/SUPER-KANBAN.md)（手动快照，仅限支持回执的 DSH 看板）。
- **使用指南** · [详细文档](docs/GUIDE.md) · [岗位与审批](docs/CODEX-GOVERNANCE.zh-CN.md) · [工作区模板](templates/) · [产物归档](docs/ARCHIVE.md)
- **开发文档** · [架构](docs/ARCHITECTURE.md) · [设计取舍](docs/DESIGN.md) · [更新日志](CHANGELOG.md)
- **相关项目** · [cae-lanes](https://github.com/Amano-Tooko/cae-lanes) · [paper-fetch-mcp](https://github.com/Amano-Tooko/paper-fetch-mcp) · [mcp-libre](https://github.com/Amano-Tooko/mcp-libre) · [qq-bridge-work](https://github.com/Amano-Tooko/qq-bridge-work)
- 🎄 [年度节点圣诞树](tree/README.md)
- **许可** · [MIT](LICENSE)

如果 Quest 帮你跑通了工作流，欢迎点个 Star，或在 [Issues](https://github.com/Amano-Tooko/dsh-quest/issues) 分享你的使用场景。

<details>
<summary><strong>Star 趋势</strong></summary>

<p align="center">
  <a href="https://www.star-history.com/#Amano-Tooko/dsh-quest&amp;Date"><img src="https://api.star-history.com/svg?repos=Amano-Tooko/dsh-quest&amp;type=Date" alt="dsh-quest GitHub star history" width="760"></a>
</p>

</details>
