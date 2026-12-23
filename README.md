<!-- mcp-name: io.github.Amano-Tooko/dsh-quest -->

<p align="center">
  <a href="#快速开始--quick-start"><img src="assets/quest-cover.png" alt="dsh-quest · DSH 与 Codex 的 AI 任务编排与验收" width="640"></a>
</p>

<h3 align="center">让 AI 在后台跑任务，按你的标准验收。</h3>

<p align="center">
  在 DeepSeek Harness（DSH）和 Codex 里，把仿真、训练、评估串成一条工作流。<br>本地运行，支持 MCP。每一步的日志和验收结果都能在控制台查看。
</p>

<p align="center">
  <a href="#快速开始--quick-start">快速开始</a> &nbsp;·&nbsp;
  <a href="#demo">控制台</a> &nbsp;·&nbsp;
  <a href="PLAN-TEMPLATE.md">Plan 示例</a> &nbsp;·&nbsp;
  <a href="README-MCP.md">MCP 指南</a> &nbsp;·&nbsp;
  <a href="https://github.com/Amano-Tooko/dsh-quest/issues">反馈</a>
</p>

<p align="center">
  <sub><strong>简体中文</strong> · <a href="README.en.md">English</a></sub>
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

## 为什么用 Quest

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>Quick · 后台执行</strong><br><br>
      把训练、仿真或编译交给独立进程。对话可以继续，随时能查进度和日志。
    </td>
    <td width="50%" valign="top">
      <strong>Plan · 依赖调度</strong><br><br>
      先跑仿真，检查数据，再训练模型。用 <code>after</code> 指定顺序，用 <code>when</code> 设置分支。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>验收与回执</strong><br><br>
      即使命令正常退出，也要检查约定的日志关键词、文件或指标。DSH 接收定向回执，Codex 默认按节点查询。
    </td>
    <td width="50%" valign="top">
      <strong>多 Agent 协作与岗位权限</strong><br><br>
      DSH 和 Codex 各自管理其下 Agent 的岗位与权限。主对话负责派单，执行者按授权操作，审核员独立复核，减少重复接手和漏派。
    </td>
  </tr>
</table>

---

<a id="demo"></a>

## 在控制台查看一次运行

<p align="center">
  <a href="assets/dashboard-tasks.png"><img src="assets/dashboard-tasks.png" alt="Quest 控制台中的任务状态、判定与日志" width="100%"></a>
</p>

例如，计划跑 50 组仿真。即使输出目录里有 50 个文件，也可能有一组重复、一组漏跑。把工况编号核对脚本设为训练的前置步骤，检查通过后再启动训练。

---

## 快速开始 / Quick Start

准备好 Node.js 20 或更高版本和 npm，然后按客户端选择一种方式。

| 客户端 | 安装方式 |
| --- | --- |
| **DeepSeek Harness (DSH)** | 运行 `npx dsh-quest-service install`，按[浏览器向导](assets/installer.png)选择组件。也可[手动安装](docs/GUIDE.md#manual-setup)。 |
| **Codex** | 用下方脚本安装工作流插件、Skill 和 MCP 服务。 |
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

## 更多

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
