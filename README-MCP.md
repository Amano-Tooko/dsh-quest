# quest-mcp —— AI 任务执行与治理层

**English:** An MCP server that gives any AI agent (Claude Code / Codex / Cursor / ZCode / …) a real task-execution lane: dependency-chained plans, success-criteria judging, receipts, crash-takeover, and a live dashboard. Long commands run as supervised processes — the agent delegates and gets receipts, instead of babysitting a terminal. The quest service auto-starts on first use; zero config, zero daemon to manage.

给任何 MCP 客户端的 AI 一个**任务执行与治理层**：模型只管派单和收回执，命令在带判定/守护/重试的进程车道里跑。

### 派单与恢复

- Codex 写操作显式指定工作区。单发默认用 cwd。`quest_run` 和 `quest_dispatch` 支持可选的 `requestId`，建议每次新派单生成一个 UUID。仅在传入键时启用防重。每个工作区独立保存请求指纹和原始响应（含拒绝及审批），路径为工作区账本目录下的 `requests/`。同键同参数重放原响应，改参数或切换 API 返回 409。重试时保持署名一致。
- 若提交中途进程崩溃，仍处于预留状态的键返回 `request-uncertain`。先按节点、日志及账本核实，避免自动重派。审批回执只说明原请求已提交，当前状态用原 nodeId 查。
- 已启动的任务返回 `jobId`。单节点 `quest_wait` 和 `quest_cancel` 可传 jobId 锁定该次运行。节点已经重派时返回 `job-changed`，不读取新结果或取消新任务。带 jobId 取消时仅处理活动作业。fixing 为 true 时 terminal 为 false。快照只保留最近一次执行，历史以账本为准。

## 为什么需要它

裸 agent 跑长命令的三大死法：回合被挂死命令冻住；进程随会话退出而死；干没干成全凭模型自述。quest 治这三个：**后台执行+成功判据强制核对+崩溃自动接管**，账本留痕、画板可视。

## Codex

从源码安装需要 Node.js、npm 和支持 `codex plugin` 的 Codex CLI。在仓库根目录运行

```sh
npm ci
node tools/install-codex.mjs
```

安装器通过 CLI 添加本地市场 `dsh-quest-local` 和工作流插件 `quest`。插件包含一个 Skill。MCP 单独注册，已有同名配置会原样保留。安装后保留源码目录。如已有配置指向旧副本，请用 `codex mcp get quest` 核对入口是否是本仓库根目录的 `mcp-server.mjs`。

**升级**时先等运行中的任务结束，再重启旧版 Quest 服务并新开 Codex 会话。安装器不会中断任务。旧进程不支持 `/api/node`，也不具备未读消息隔离。若缺少 `quest_wait`，检查 MCP 入口和会话是否已重新连接。

**验收**先用 `quest_capabilities` 确认 nodeWait、peek、requestId 和 guardedCancel。新桥连接旧服务时 legacy 为 true，旧服务不支持带 requestId 的派单，桥会拒绝此类请求以免重复执行。再在 Codex 里说「用 Quest 查看当前工作区最近完成的节点，取其中一个的判定，不派新任务」。也可以运行 `node tests/codex-mcp.mjs` 在独立沙箱测试完整派单流程。运行 `node tests/codex-retry.mjs` 验证多客户端、重试、重派、审批、断连和服务重启。

- MCP 根据客户端名或 Codex 环境变量判定来源。可在 MCP 环境中设 `QUEST_CLIENT=codex` 强制启用，其他非空值禁用自动识别。派单优先用显式 `by`，否则用 `codex:<线程标识>` 或 `codex:local`。署名只用于记录来源，不能作为回调地址。
- 单发和手动派发后保留 `ws` 和节点 ID。用 `quest_wait` 取结果，传 `seconds: 0` 立即读，默认等 10 秒，最多设 25 秒。`waitExpired` 不表示任务超时。`gate-pending` 表示等待审批。`terminal` 包含失败、跳过和取消，需结合状态、判定和产物验收。
- Codex 不会被完成事件自动唤醒。DSH 的主对话、子对话和收敛通知仍由 DSH 管理。下方依赖主动回执的规则只适合已配置回执投递的客户端。
- 卸载本地插件可用 `codex plugin remove quest@dsh-quest-local` 和 `codex plugin marketplace remove dsh-quest-local`。仅在不再需要 MCP 时运行 `codex mcp remove quest`。

## 安装

**方式一（推荐）：GUI 安装向导** —— 终端跑：

```
npx dsh-quest-service install
```

浏览器自动打开组件选择页：勾选 quest 核心 + 按需勾选生态模块（论文下载/CAE 工具/文档转换/QQ 全家桶），点安装——GitHub 走三路镜像加速，Python 依赖走清华源，实时日志可看。装完按完成页话术发给你的 AI 收尾注册。

**方式二：手动 MCP 客户端注册**（Claude Code 等任意 `mcpServers` 形态）：

```json
{
  "mcpServers": {
    "quest": {
      "command": "npx",
      "args": ["-y", "dsh-quest-service"]
    }
  }
}
```

首次调用时 quest 服务自动拉起并常驻（`~/.dsh/quests/`），无需手工建服务或守护。数据目录可用环境变量 `QUEST_HOME` 自定义。

### 非 DSH 客户端：worker / fixer 后端默认是 `dsh`

`workerBackend` / `fixerBackend` 内置默认都是 `dsh`——没装 DSH 的机器上，任务照常执行和判定，但"收尾总结 / 失败自动修复"两个后端不会工作。在 `~/.dsh/quests/quest-config.json` 里改成别的即可（也可以设 `off` 关掉）：

- `workerBackend`: `dsh`（默认） | `openai` | `cli` | `off`
- `fixerBackend`: `dsh`（默认） | `cli` | `off`

```jsonc
{
  "workerBackend": "openai",
  "summarizer": { "baseUrl": "https://api.deepseek.com/v1", "apiKey": "...", "model": "deepseek-chat" },
  "fixerBackend": "cli",
  "fixer": { "command": "claude -p" }
}
```

详见 `backends.mjs` 注释。

## ★ 采用纪律（重要——贴到你的 AGENTS.md / CLAUDE.md）

工具装上 ≠ 会被用。把下面这段粘进你的项目规则文件，模型才会自觉走车道：

```markdown
## 任务执行纪律（quest）
1. 预计超过 1 分钟的命令，一律用 quest_run（带 success 判据），禁止直接跑 shell 长命令。
2. 多步骤/有依赖的活写成 quest_plan 节点（---node: id--- 格式），用 after 串依赖链。
3. 秒级诊断才允许直接 shell；查询任务进度用 quest_status / quest_log，不轮询。
4. 派出的任务只认 quest 回执，不重复盯梢。
```

不想手抄的话：`node tools/gen-agents-md.mjs` 会在当前目录生成 `AGENTS.md`（已存在时加 `--force` 才覆盖）。
写完 `plan.md` 可以先自检：`node tools/plan-lint.mjs plan.md`（缺 `success` / 未知 `after` / 依赖成环 / `when` 语法可疑 → 报错；缺 `handoff` / `expect_minutes` → 只告警）。

## 工具速览

| 工具 | 用途 |
|---|---|
| `quest_run` | 单发后台任务（命令+判据+超时+回执） |
| `quest_plan` / `quest_dispatch` | 多节点计划（依赖链/条件分支/意图节点）与派发 |
| `quest_capabilities` | 查询桥和服务能力、客户端署名与回执方式 |
| `quest_wait` | 按工作区和节点 ID 取判定，不消费未读回执 |
| `quest_status` / `quest_log` | 全景状态 / 节点日志尾（不轮询） |
| `quest_probe` | 30 秒白名单诊断探针 |
| `quest_notify` / `quest_track` | 点名用户 / 外部任务登记 |
| `quest_lit` | 已下线，改为工具指引 → 指向 paper-fetch-mcp 的 `paper_search` / `paper_fetch` |

完整节点格式与判据语法见 `PLAN-TEMPLATE.md`（quest_plan 工具描述内亦有精简版）。

## 通知通道（可选，把回执/点名推到你的 IM）

`quest-config.json` 的 `notify` 段三选一（默认 off）：

```jsonc
// A. webhook（推荐，任何 IM 机器人）：Telegram/钉钉/飞书/企微模板见 notify.mjs 注释
"notify": { "kind": "webhook", "url": "https://open.feishu.cn/open-webhook/bot/v2/hook/<TOKEN>",
            "bodyTemplate": "{\"msg_type\":\"text\",\"content\":{\"text\":\"{{message}}\"}}" }

// B. bridge（qq-bridge 用户）：POST /api/send/private 形态的任何通知端
"notify": { "kind": "bridge", "bridgeUrl": "http://127.0.0.1:3100", "userId": <你的QQ号> }

// C. off：不推送，回执只留账本/画板
```

### QQ 全套（和 DSH 用户同款体验，可选）

想要 QQ 群交互（群→工作区映射、/q 命令、审批推送、晨报）需两件：

1. **SnowLuma**（QQ 协议端，OneBot v11）：`github.com/SnowLuma/SnowLuma` 的 Releases 下载解压，`launcher.bat` 启动；
2. **qq-bridge-work**（工作版桥）：`git clone https://github.com/Amano-Tooko/qq-bridge-work && npm install`（fork 自 Derpyu520/qq-bridge，含自动换届/看护/防循环等工作版增强）。

把本段交给你的 AI，它可自行完成安装与配置；人工安装同样适用。装好后在 quest 配置里设 `notify.kind=bridge` 指向桥（默认 `http://127.0.0.1:3100`）。

## 生态工具（同系列，按需另装）

| 工具 | 干什么 | 获取 |
|---|---|---|
| paper-fetch-mcp | 论文全文 PDF（Unpaywall OA+订阅机构 IP 路由+出版社墙情报+全文 txt 提取） | `github.com/Amano-Tooko/paper-fetch-mcp` |
| cae-lanes | CAE 仿真工具集（TikZ 学术流程图/mermaid 渲染/网格 refine/Abaqus-Comsol 接口） | `github.com/Amano-Tooko/cae-lanes` |
| mcp-libre / office | 文档转换矩阵（docx↔pdf↔xlsx，公式感知路由保真） | 见各仓库 README |

文献**检索 + 全文获取**统一归 `paper-fetch-mcp`（`paper_search` 搜元数据、`paper_fetch` 按 DOI 下全文）。quest 不再内置文献检索（`quest_lit` 只返回一段指引，不联网）。

## 与 DSH 的关系

本包同时是 DSH（DeepSeek Harness）的插件形态仓库。DSH 用户按插件方式安装可获得额外能力（`quest_spawn` 派真子对话、自动换届等，依赖 DSH 会话 API）；MCP 形态对客户端中立，无 DSH 时这些 DSH 特有工具会给出明确指引。

## License

MIT

如果这个项目对你有用，点个 star 会让更多人看到它。
