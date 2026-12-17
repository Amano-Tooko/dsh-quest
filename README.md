# dsh-quest

<!-- mcp-name: io.github.Amano-Tooko/dsh-quest -->

<p align="center">
  <img src="assets/dashboard-tasks.png" alt="dsh-quest 控制台" width="760">
</p>

<h3 align="center">给 AI 的任务工作流：能验收、能留痕</h3>

<p align="center">
给任何 MCP 客户端（Claude Code / Codex / Cursor / DSH…）一条任务执行车道：命令在后台独立进程里跑，<br>
跑完由机器按你定的判据核对，回执送回派单的会话；服务重启也会接着跑。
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

[![version](https://img.shields.io/github/v/tag/Amano-Tooko/dsh-quest?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&sort=semver) ](https://github.com/Amano-Tooko/dsh-quest/releases) [![npm](https://img.shields.io/npm/v/dsh-quest-service)](https://www.npmjs.com/package/dsh-quest-service)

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

---

## 更多能力 / Highlights

- **多 Agent 协作有章法**：子对话并行推进大阶段、失败自动修复（带预算）、控制台画板随时可查
- **实验账本与环境指纹**：每次终态自动记一条（命令 / 车道 / 解释器版本 + git HEAD / 判定），append-only，翻会话也能查"试过什么、结果如何"
- **运行中守护**：`watch_rules` 盯 NaN/OOM（可配击杀）、`progress_minutes` 进度推送、五级判定 + 超时护栏
- **断点恢复**：机器重启后检测被腰斩的任务，可续跑（`resume_on_boot`）
- **通知出口 provider 无关**：Telegram / 钉钉 / 飞书 / 企业微信 / ntfy 的 webhook 模板
- **17 个 MCP 工具，客户端中立**：Claude Code / Codex / ZCode / Cursor 都能用，quest 本体零模型依赖

## 快速开始 / Quick Start

- **非 DSH 用户（Claude Code / Cursor / ZCode 等任意 MCP 客户端）**：请看 **[README-MCP.md](README-MCP.md)**
- **GUI 安装向导**：终端执行 `npx dsh-quest-service install`，浏览器里勾选组件一键安装（含镜像加速，国内网络友好）
- **从源码手动安装**（DSH 插件 / 服务运维）：见下文[手动安装](#manual-setup)

## 5 分钟上手 / First run

1. **装**：终端执行 `npx dsh-quest-service install`，按浏览器向导勾选组件。
   非 DSH 客户端（Claude Code / Cursor / Codex …）的 `mcpServers` 配置见 [README-MCP.md](README-MCP.md)。
2. **确认连通**：在 AI 客户端的 MCP 工具列表里能看到 `quest_run`、`quest_plan`、`quest_log` 等 17 个工具。
3. **跑一个最小任务**：建一个 `hello.py`（内容 `print("hello")`），然后对 AI 说：

   > 用 quest_run 跑 `python hello.py`，success 关键词 `hello`。

   打开 http://127.0.0.1:3110/dashboard ，应能看到这条任务、判定（ok）和日志尾。
   这就是最小闭环：派单 → 后台跑 → 机器判 → 看回执。
4. **多步任务**：用 `quest_plan` 写任务线（`---node: 节点id---` 格式，见下文「任务线格式」），用 `after:` 串依赖。
5. **让 AI 自觉用**：把 [README-MCP.md](README-MCP.md) 里的「采用纪律」贴进你的项目 `AGENTS.md` / `CLAUDE.md`。

## 生态模块 / Ecosystem

可选生态模块（独立仓库，按需安装，向导里可勾选）：

| 模块 | 功能 | 仓库 |
|---|---|---|
| paper-fetch-mcp | 论文全文 PDF（OA 优先+订阅机构路由+全文 txt） | [Amano-Tooko/paper-fetch-mcp](https://github.com/Amano-Tooko/paper-fetch-mcp) |
| cae-lanes | CAE 仿真辅助（网格/TikZ 流程图/Abaqus-Comsol 接口/3D 结果在线查看） | [Amano-Tooko/cae-lanes](https://github.com/Amano-Tooko/cae-lanes) |
| mcp-libre | docx↔pdf 文档转换（公式感知路由保真） | [Amano-Tooko/mcp-libre](https://github.com/Amano-Tooko/mcp-libre) |
| qq-bridge-work | QQ 桥工作版（群→工作区映射/审批推送/晨报） | [Amano-Tooko/qq-bridge-work](https://github.com/Amano-Tooko/qq-bridge-work) |

### MCP 目录 / MCP Directory

[![dsh-quest MCP server](https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest/badges/score.svg)](https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest)

收录状态：[官方 MCP Registry](https://registry.modelcontextprotocol.io) 已收录 `io.github.Amano-Tooko/dsh-quest`（见 [`server.json`](server.json)）；[Glama](https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest)、[MCP Servers Directory](https://mcpservers.org) 已提交。在 Glama 目录页你可以：

- 在线浏览本服务器的全部工具列表与质量评分，**无需本地安装**即可先看再决定；
- 用 [MCP Inspector](https://glama.ai/mcp/inspector) 在线试跑工具。

## 截图 / Screenshots

### 控制台：全盘技术图谱

![quest 控制台「技术图谱」页](assets/tech-radar.png)

（图中工作区方向名已做脱敏替换。）

### 生态安装向导

![quest 生态安装向导](assets/installer.png)

## 架构 / Architecture

### 运行时拓扑

```
┌ DSH（AI 对话服务，3080）────────────┐   ┌ quest 服务（独立进程，3110）──────────────┐
│ 主对话：quest_plan / dispatch /     │   │ plan.md（任务线定义，人可改）              │
│        status / log 四个工具        │──→│ ledger.jsonl（追加式事件账本）            │
│                                    │   │ 作业执行器（独立进程/超时护栏/预检）       │
│ worker / fixer 一次性会话 ←─────────┼───│ 判定器（ok/crashed/timeout/suspect）     │
│ （读交接+日志→总结/最小修复→归档）    │   │ auto_fix（预算+.bak备份+diff审计+重派）  │
└────────────────────────────────────┘   │ after 依赖链（DAG 自动流转/失败冻结）     │
                                          └───────┬─────────────────────────────────┘
                                                  ↓ QQ 直推（带 AI 总结）
                                              你的手机
```

核心设计原则：**状态进文件不进会话**（账本在磁盘，主对话只在被问时拉取一次）；**推送的东西永远不进会话，进会话的永远是你拉取的**。

### 分层治理模型

![dsh-quest 多Agent分层治理与任务执行架构](docs/architecture.svg)

> 完整架构说明（五层权责分工、决策三级制、岗位授权、数据三分区治理与跨工作区防乒乓护栏）见 **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**；可直接复用的通用行为条令模板见 **[AGENTS.example.md](AGENTS.example.md)**。

## 为什么做这个 / Why

在 AI 对话客户端里跑长实验有三个老毛病：

1. **通知污染**：任务完成通知直接注入主对话（followup 模式），主对话越喂越大——一个 1049 轮的会话每轮要吃 44 万 token 上下文；
2. **轮询风暴**：插件轮询进程表/会话文件做检测，拖垮宿主（我们在生产环境实测过 63% CPU 被 GC 吃掉的案例）；
3. **单终端排队**：多个实验挤一个共享终端，互相阻塞。

dsh-quest 用一套**事件驱动 + 多 agent 分层**架构解决：进程退出由操作系统事件感知（零轮询），总结由**一次性 worker 会话**完成（用完归档，主对话零增长），失败由**带预算的 fixer 会话**自动修复（改前 .bak 备份 + 客观 diff 上报）。**多 agent 协作**是它的核心形态：主对话做决策与验收，`quest_spawn` 派出的子对话独立推进大阶段（简报契约保证有界返回），子代理做一次性检索——三层各司其职，回执与账本把审计权留给你。

### 为什么不是用 agent 自带的后台就够了 / Why not just the agent's own background jobs

Claude Code、Codex、ZCode 这类 agent 都自带后台执行（`run_in_background`、Bash 后台、Task 子代理）。**跑个命令过会儿回来看**这件事它们确实能办——但那个后台是**会话的私有财产**：

| 维度 | agent 自带后台 | quest |
|---|---|---|
| **活多久** | 会话/CLI 结束即消失（或成无人管的孤儿进程） | 独立服务，**跨会话、跨 agent、跨进程重启**都在 |
| **谁看护** | 没人——要模型自己 Sleep 轮询（假死根源） | 服务自己判：超时杀、失败修、跑完通知 |
| **状态在哪** | 内存，会话一关就蒸发 | 账本 + plan.md + progress.md，全部落盘 |
| **换 agent 之后** | 断片：Claude Code 的任务，Codex 完全不知道 | 同一份任务线，谁接手都看得见（见下文 MCP） |
| **无人时** | 无任何机制 | 过夜跑、崩溃自愈、结果推手机 |
| **判定与编排** | 无（靠模型现场判断） | 关键词/产物判定、条件分支 `when:`、带预算自动修复、断点续跑 |

一句话分工：

```
活着的会话里、分钟级、人在旁边  →  agent 自带的后台就够了（更轻）
跨会话 / 跨 agent / 过夜 / 人不在场  →  quest（账本 + 看护 + 通知）
```

换个说法：**agent 的后台是"内存里的待办"，quest 是"磁盘上的任务线"**——前者属于某一次对话，后者属于你的工作区。这也是它能被不同 agent 轮流驱动而状态连续的原因。

## 功能 / Features

- **多 agent 协作三层**：主对话（决策/验收）→ `quest_spawn` 真子对话（独立上下文推进大阶段，简报契约有界返回、超期看护、`quest_tell` 中途引导）→ 子代理（会话内一次性检索）。行为纪律模板见 [AGENTS.example.md](AGENTS.example.md)（决策分级/小组制/冒烟归属，复制进你的 DSH 全局指令即可复现同款作业方式）
- **后台执行与自动派发**：`quest_run` 快速单发与 plan 节点都是后台进程（独立于任何对话，宿主重启任务照跑、回来自动接管认领）；DAG `after:` 依赖链成功自动流转、失败冻结下游；`when:` 条件门控分支
- **监控与守护**：五级判定（ok/crashed/startup-failed/timeout/suspect，纯代码零 token）+ `success:` 判据硬核对（含子目录产物直查）+ `watch_rules` 运行中盯梢（NaN/OOM 可配击杀）+ `progress_minutes` 进度推送与停滞警报（替代 AI 轮询）+ 超时护栏 + 日志封顶
- **auto_fix 自动修复**（节点级开关）：失败 → fixer 做**机械性最小修复**（显存/NaN/路径；**绝不碰实验逻辑**）→ `.bak` 备份 → 语法验证 → 自动重派；预算烧尽或判断需人工则停手告警；修复后服务端做**客观逐行 diff** 上报
- **回执与通知路由**：署名派发的任务成败都回执派发者（`dispatchedBy`），失败上报定向链（派发者→登记主对话→死信复活）；收敛通知可配置/关闭——"什么时候汇报"的主动权可完全交给 AI
- **实验登记簿与环境指纹**（`quest_exp_log` / `quest_exp_query`）：任务终态自动落一条实验骨架——命令、车道、**环境指纹**（解释器版本 + git HEAD，复现凭证）、判定；假设/metrics/结论由 AI 收尾时补记。`experiments.jsonl` append-only 永不改写（事件溯源），翻页/换会话后用 `quest_exp_query` 查"试过什么、结果多少、为什么败"，不靠翻聊天记录——实验记忆从会话上下文里解耦出来
- **跨 agent（MCP）**：17 个工具以标准 MCP 暴露，Claude Code / Codex / ZCode / Cursor 等可直接调用；quest 本体零模型依赖——执行、判定、指标、超时、重试、通知全程不需要 AI
- **中断恢复**：机器重启后检测被腰斩的任务（系统开机时刻判定），有断点存档且节点声明 `resume_on_boot` 时提示续跑；重派自动注入 `QUEST_RESUME_FROM`
- **通知出口 provider 无关**：bridge / webhook（Telegram/钉钉/飞书/企微/ntfy 模板见下文），推送带重试+落盘队列（图片同）
- **崩溃韧性**：账本追加式 + 状态可重建；WSL 车道负载由 systemd 认养（quest 重启免疫）；quest 自带守护循环

> 下方详细文档面向 DSH（DeepSeek Harness）插件用户与服务运维参考。

<a id="manual-setup"></a>
## 手动安装（从源码） / Manual setup

要求：Node.js ≥ 20。**DSH 不是必需的**——quest 可独立运行（纯机械模式），DSH 只用于可选的任务总结与自动修复；Windows 与 Linux 都能跑（WSL 执行车道为 Windows 专属）。

```bash
# 1. 启动服务（数据目录 ~/.dsh/quests/ 与令牌自动生成）
git clone https://github.com/Amano-Tooko/dsh-quest.git && cd dsh-quest
node server.mjs

#    服务起来后：仪表盘 http://127.0.0.1:3110/dashboard
#              MCP 服务器 node mcp-server.mjs（本仓库内；接 Claude Code / Codex / ZCode 等 MCP 宿主）

# 2. 编辑 ~/.dsh/quests/quest-config.json（通知出口等；默认关闭，配法见下文「通知出口」），重启服务生效

# 3. 挂 DSH 插件：把 dsh-plugin/ 目录 link 或复制到你的 DSH profile，
#    package.json 的 dsh.profile.bundles 加 "dsh-quest"

# 4. 装 preset：presets/quest-worker 与 presets/quest-fixer 复制到 ~/.dsh/.agent-presets/

# 5. 在 DSH 对话里说："用 quest 建任务线跑 xxx，然后派发"
# 6.（推荐）把 AGENTS.example.md 的条令合并进你的 user-global AGENTS.md——
#    工具给机制，条令给判断：决策分级、小组制、冒烟归属都在里面
```

## 通知出口（可选，provider 无关） / Notification sink

**quest 不依赖任何 IM 桥**：它对外只有"发通知"这一个 HTTP 调用，**默认关闭**（`notify.kind` 缺省即 off），失败也绝不影响任务流转。

```jsonc
// quest-config.json
{
  "notify": {
    "kind": "off"            // 默认：不通知，查仪表盘或 API
    // "kind": "bridge"      // 任何实现了 POST /api/send/private 的通知端
    // "kind": "webhook"     // 任何 HTTP 端点（Telegram / 钉钉 / 飞书 / 企业微信 / 自建）
  }
}
```

<details><summary><b>webhook 模式：常见服务商模板</b></summary>

```jsonc
{
  "notify": {
    "kind": "webhook",
    "url": "https://api.telegram.org/bot<BOT_TOKEN>/sendMessage",
    "bodyTemplate": "{\"chat_id\":\"<CHAT_ID>\",\"text\":\"{{message}}\"}"
  }
}
```

| 服务 | url | bodyTemplate |
|---|---|---|
| Telegram | `https://api.telegram.org/bot<BOT_TOKEN>/sendMessage` | `{"chat_id":"<CHAT_ID>","text":"{{message}}"}` |
| 钉钉机器人 | `https://oapi.dingtalk.com/robot/send?access_token=<TOKEN>` | `{"msgtype":"text","text":{"content":"{{message}}"}}` |
| 飞书机器人 | `https://open.feishu.cn/open-apis/bot/v2/hook/<TOKEN>` | `{"msg_type":"text","content":{"text":"{{message}}"}}` |
| 企业微信 | `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=<KEY>` | `{"msgtype":"text","text":{"content":"{{message}}"}}` |
| ntfy（自建/公共实例，手机 App 真推送） | `https://ntfy.sh/<topic>` | `{{message}}` |
| Apprise API（一个端点转发到 100+ 服务） | `http://<host>:8000/notify/<key>` | `{"title":"quest","body":"{{message}}"}` |

ntfy 这类"把请求体本身当消息"的服务用**裸** `{{message}}`；Telegram/钉钉这类要求 JSON 信封的用"带引号"写法。

`{{message}}` 两种写法都支持：**带引号**（`"{{message}}"`，填 JSON 内层转义）或**裸放**（`{{message}}`，填完整 JSON 串）。照服务商文档抄哪种都对。消息里的引号、换行、反斜杠都会正确转义。

</details>

> **图片产物直推**目前只在 `bridge` 模式可用（webhook 模式会明确提示不支持，而不是静默丢弃）。
> **长度**：通知不消耗 token，默认上限 `notify.maxChars: 4000`（QQ 单条约 4000 字的安全值）。超过时**保留头+尾**（头部是任务线前缀与判定，尾部通常是总结结论），并在中间标「中段省略」。兼容的通知端应自行按 IM 硬上限拆条，而不是拒收——qq-bridge 已如此处理。

## 让它常驻（监督器） / Keep it running

**quest 是一个服务，而服务无法监督自己**——进程死了就没人再判定、通知、认领。任务侧的崩溃存活（句柄直挂 / systemd 认养 / 重启后按账本认领）是 quest 自己的机制，不需要外部帮忙；但 quest 进程本身必须由外部拉起来。

**Linux / macOS（推荐，用 systemd 而不是自己写守护）**：'guard/quest.service' 是现成的用户级单元（`Restart=always` + 重启风暴保护 + 日志落盘）。装法见文件头注释，四行命令。

**Windows（没有 systemd：计划任务 + 一个自愈批处理）**：`start-quest.bat` 是最小监督器——崩了 5 秒重起、按端口做单实例守卫（避免两个实例互抢端口刷屏）、日志超 32MB 自动归档。`quest-autostart.vbs` 负责以**隐藏窗口**把批处理拉起来。

```bat
rem 计划任务：登录时启动（每小时的复查见下面的 XML 说明）
schtasks /Create /TN "quest-service" /SC ONLOGON ^
  /TR "wscript.exe \"C:\path\to\quest\quest-autostart.vbs\"" /F
```

想要"每小时复查一次、但不重复起实例、也不因任务超时被杀"，用 XML 定义三个设置更精确：`MultipleInstancesPolicy=IgnoreNew`、`ExecutionTimeLimit=PT0S`、`LogonType=InteractiveToken`（触发器给"登录"加一个"每小时重复"）。这样**监督链断了会在下一次复查时自己回来**，而正在跑的链不会被重复拉起。

> ⚠️ **不要**把 quest 做成 Windows 服务（NSSM）或用"不管用户是否登录都运行"的计划任务：这两种都跑在 session 0，而 Store 版 WSL 在 session 0 里不可用（`wsl.exe` 会失败）——quest 的 WSL 车道正是靠 `wsl.exe` 派发的，会被打断。用"仅在用户登录时运行"就能两全。代价是：注销后 quest 停止（WSL 虚拟机本来也会随会话消失）。

**更轻的替代**：`guard/quest-guard.ps1` 是一个探活 `/api/status` 的极简监督器（任何 HTTP 响应都算活着，含 401），适合"只要能死而复活"的场景——每 5 分钟轮询一次，注册方式见文件头注释。它和上面的批处理**二选一**，别同时上（两个拉起者会互相抢端口）。

> 注意：监督器只管 **quest 进程**。它不负责"任务不要中断"——那是 quest 自己的事（见「崩溃韧性」与「中断恢复」）。二者互不替代。
## 任务线格式 / Plan Format

```markdown
# 任务线：<一句话说清在验证什么>
workspace: <实验目录绝对路径>

---node: train---
command: <python 绝对路径> train.py --lr 1e-4
cwd: <工作目录>
expect_minutes: 240          # 超时护栏 = 2 倍
after: gen-data              # 依赖：上游成功自动跑本节点、失败冻结下游
success: 日志尾含"训练完成"且产出 model.pt   # 成功判据：判定器会强制核对（见 PLAN-TEMPLATE）
freeze_on: hard-fail-only    # 可选：只有真失败才冻结下游，上游"疑似"时放行（可写 plan 头）
auto_fix: true               # 失败后自动修复（可选）
fix_budget: 2                # 修复次数上限（默认 2）
handoff: |                   # 给 worker 的交接上下文（决定总结质量的上限）
  验证 X 方法在 Y 条件下的效果；
  看 val_loss，健康范围 < 1e-3；
  OOM 会先打印 batch retry……
```

完整字段说明与五段科研流水（生成→训练→后处理→评估→可视化）标准骨架见 [PLAN-TEMPLATE.md](PLAN-TEMPLATE.md)；设计取舍（为什么不用现成工作流引擎、判定器与冻结策略怎么定的）见 [docs/DESIGN.md](docs/DESIGN.md)。

节点全程留痕的流程见图（每个节点都有回执，谁派的任务就回给谁）：

![plan 节点留痕流程](docs/plan-node-trace.png)

写完 `plan.md` 可以用 `node tools/plan-lint.mjs plan.md` 自检（缺 `success` / 未知 `after` / 依赖成环 → 报错）。

## 重启服务前必读（2026-09-14 实测） / Before restarting

**杀掉 quest 会连带杀死 Windows 车道的任务。** quest 用 fd 持有 stdio 派发的 Windows 子进程被放在 job object 里（libuv 的 KILL_ON_JOB_CLOSE 语义），父进程一死子进程立刻消失——实测确认（父进程被杀后 1.5 秒，子进程已不存在）。

| 车道 | 重启 quest 的后果 |
|---|---|
| **Windows 车道**（缺省） | 任务被打断，**不会自愈**，只能重派 |
| **WSL 车道**（`shell: wsl`） | 不受影响：负载由 systemd 单元持有，重启后启动对账按单元名认领并继续判定 |

所以：

- 重启前先跑 `node tools/restart-when-idle.mjs` —— 有任何节点在跑就**拒绝**并列出它们（已跑多久、在哪个工作区）；确认要打断才加 `--force`。
- **不能白跑的长任务（训练、长扫描）请用 `shell: wsl`**；Windows 车道留给几分钟内能跑完的活。
- 判定侧是诚实的：被重启打断的节点会标成 `suspect`，`via` 里写明"quest 重启期间进程已消失，按产物/关键词判定"，不会假装成功。

## 跨 Agent 使用（MCP） / Agent-agnostic via MCP

quest 本体不绑定任何 AI 工具——它自己派进程、判定、重试、通知，全部零模型参与。因此**任何**能发 HTTP 的 agent（Claude Code、Codex、ZCode、Cursor、一段脚本）都能驱动它；仓库里的 `mcp-server.mjs` 进一步把这套能力做成标准 **MCP 工具**，模型不用再自己拼 curl。

```bash
# 依赖：node ≥ 20
npm install            # 安装 @modelcontextprotocol/sdk / zod / fzstd
node server.mjs        # 启动 quest 服务（3110）
node mcp-server.mjs    # MCP 服务器（stdio，由 agent 拉起，无需手动运行）
```

暴露 17 个工具：`quest_plan` `quest_specify` `quest_dispatch` `quest_run` `quest_spawn` `quest_tell` `quest_track` `quest_status` `quest_log` `quest_probe` `quest_files` `quest_cancel` `quest_notify` `quest_lit` `quest_flip` `quest_register_main` `quest_register_role`。

**接入方式**（把路径换成你的实际路径）：

<details><summary>Claude Code（.mcp.json 或 ~/.claude.json）</summary>

```json
{
  "mcpServers": {
    "quest": {
      "command": "node",
      "args": ["/path/to/quest/mcp-server.mjs"],
      "env": { "QUEST_URL": "http://127.0.0.1:3110" }
    }
  }
}
```
</details>

<details><summary>Codex（~/.codex/config.toml）</summary>

```toml
[mcp_servers.quest]
command = "node"
args = ["/path/to/quest/mcp-server.mjs"]
env = { QUEST_URL = "http://127.0.0.1:3110" }
```
</details>

<details><summary>其它 MCP 客户端（ZCode / Cursor / …）</summary>

在客户端的 MCP 配置里新增一个 stdio server：命令 `node`，参数 `["/path/to/quest/mcp-server.mjs"]`，环境变量同上。
</details>

**环境变量**：`QUEST_URL`（默认 `http://127.0.0.1:3110`）、`QUEST_TOKEN`（缺省读 `<QUEST_HOME>/.token`）、`QUEST_HOME`（默认 `~/.dsh/quests`）。

> **绑定关系说明**：quest 的执行/判定/监控/通知**完全不依赖任何 agent**（零模型参与）。只有两件事需要模型——任务结束后的**总结**与失败后的**自动修复**——这两件事在 v0.5 起做成可插拔后端：

```jsonc
// quest-config.json
{
  "workerBackend": "dsh",       // dsh（默认）| openai | cli | off
  "fixerBackend": "dsh",        // dsh（默认）| cli | off
  "summarizer": { "baseUrl": "https://api.deepseek.com/v1", "apiKey": "", "model": "deepseek-chat" },
  "fixer": { "command": "claude -p" }
}
```

| 后端 | 总结（worker） | 修复（fixer） | 说明 |
|---|---|---|---|
| `dsh` | ✅ | ✅ | 开 DSH 子会话（默认，与 v0.4 行为一致） |
| `openai` | ✅ | — | 任意 OpenAI 兼容 chat completions（官方 API / 兼容服务） |
| `cli` | ✅ | ✅ | 调命令行 headless agent（`claude -p`、`codex exec -`…） |
| `off` | — | — | **纯机械模式**：判定、指标提取、超时、重试、通知照常，只是没有 AI 写的总结 |

实测（机械模式）：`python mech_test.py` → `completed | ok | finish-keyword`，loss 指标 `1.5 → 1.05` 自动提取——**全程零模型调用**。

## 更新日志 / Changelog

历史版本见 [CHANGELOG.md](CHANGELOG.md)。

## 安全边界 / Safety

- fixer 只做机械性修复（prompt 级纪律 + 服务端 diff 审计 + 预算硬停三层约束），公式/模型结构级的改动永远留给人类
- 所有修复有 `.bak` 备份，可随时回滚
- 主对话上下文不受任何自动化流量污染（一晚 N 个任务 = 主对话固定 +2 轮）

## 已知限制 / Known Limitations

- quest 服务是任务的管理者但不再是存活依赖：quest 崩溃后子进程靠句柄直挂存活，但**趁 quest 死亡期间新起的任务**要等 quest 回来才能被派发
- worker 会话归档后仍出现在 DSH 会话列表（archived 语义：脱离工作区，不删除）
- 目前仅 Windows（taskkill 树杀、cmd /c 包装）；Linux/macOS 需替换进程管理部分
- 经 `cmd /c` 派发的命令若含双引号段（嵌套引号、`$var`）会被 Windows 引号规则剥掉——命令请写成朴素形式（`python 脚本.py 参数`），复杂逻辑放进脚本文件

## 上架 / Listing

本仓库可作为一个 DSH 插件收录到社区目录（awesome-dsh-plugin）：投稿材料、要求对照与已知限制见 [docs/market-submission.md](docs/market-submission.md)。

## 远程控制命令（示例实现：QQ 桥） / Remote control

> **这是可选的外挂，不是本仓库的组件。** quest 自身不依赖任何 IM：它只提供 HTTP 端点，命令由**通知端**实现（零 token、不经过模型）。下表是一个通知端的参考实现——用来在手机上用聊天命令操作 quest。任何通知端都能实现同一套命令。
>
> 下表对应的实现来自 **qq-bridge（第三方项目，不在本仓库内、不随本包分发，本仓库也不包含它的代码或配置）**。README 只描述"要实现哪些命令、调用了 quest 的哪些端点"，你需要自己准备一个通知端；不想弄就配 `notify.kind: webhook` 用只读通知，控制改走仪表盘。

```
/q帮助          — 命令速查
/q状态          — 任务线全景（最近活跃工作区，零 token，DSH 挂了也能用）
/q派发 <节点>   — 派发/重派
/q停 <节点> [原因] — 人工终止（cancelled 终态，不触发自动修复）
/q翻页 [工作区] — 归档卡死会话并开新会话（前台失联时的逃生通道）
/q确认 <id>     — 放行 quest_run 门禁挂起的命令
/q拒绝 <id>     — 作废挂起的命令（从未执行）
/q续跑 [节点]   — 机器重启后从断点续跑被中断的任务（无参数=全部）
/q令牌          — 取 quest 访问令牌（远程填 token 时用）
/q网址          — 当前远程访问地址（同屏 + 直通，含最新令牌）
```

## License

[MIT](LICENSE)

如果这个项目对你有用，点个 star 会让更多人看到它。
