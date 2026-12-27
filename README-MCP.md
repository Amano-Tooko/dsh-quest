# quest-mcp —— AI 任务执行与治理层

控制台 → **Quest 版本信息** 查看服务、最近 15 分钟上报的 MCP 桥和 GitHub 稳定版。手动检查只查询公开 Release，不发送工作区数据。旧桥或空闲桥可能显示未知。版本一致仅指上报值相同。确认各工作区空闲后，按原安装方式升级（npm 全局安装可用 `npm install -g dsh-quest-service@latest`，npx 固定版本需同步修改配置），重启服务并重连 MCP，调用一次 Quest 工具后刷新。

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

**升级**时先等运行中的任务结束，备份 Quest 数据目录，再更新服务、MCP 桥和源码插件。按原方式重启服务并新开 Codex 会话。0.15.0 配套的 Codex 插件仍为 0.7.0。若未看到新工具参数，请核对 `quest_capabilities` 返回的 `serviceVersion`、`bridgeVersion` 和已安装的插件版本。

使用[严格验收](docs/STRICT-SUCCESS.md)前，请确认 `quest_capabilities` 顶层返回 `strictSuccess: true`，且 `quest_run` 提供布尔参数 `strict_success`。旧桥可能丢弃新参数。可在本机[多智能体工作台](docs/AGENT-HUB.md)按工作区查看主对话、成员和任务。

**验收**先用 `quest_capabilities` 确认 nodeWait、peek、requestId 和 guardedCancel。服务没有返回能力表时 `legacy` 为 true。各操作按能力标志判断，缺少 `requestId` 支持时，桥会拒绝带该参数的派单以免重复执行。再在 Codex 里说「用 Quest 查看当前工作区最近完成的节点，取其中一个的判定，不派新任务」。也可以运行 `node tests/codex-mcp.mjs` 在独立沙箱测试完整派单流程。运行 `node tests/codex-retry.mjs` 验证多客户端、重试、重派、审批、断连和服务重启。

- MCP 根据客户端名或 Codex 环境变量判定来源。可在 MCP 环境中设 `QUEST_CLIENT=codex` 强制启用，其他非空值禁用自动识别。派单优先用显式 `by`，否则用 `codex:<线程标识>` 或 `codex:local`。署名只用于记录来源，不能作为回调地址。
- 单发和手动派发后保留 `ws` 和节点 ID。用 `quest_wait` 取结果，传 `seconds: 0` 立即读，默认等 10 秒，最多设 25 秒。`waitExpired` 不表示任务超时。`gate-pending` 表示等待审批。`terminal` 包含失败、跳过和取消，需结合状态、判定和产物验收。
- 默认用 `pull` 查询结果。需要回到原线程时，可按下文开启回执。DSH 会话路由独立。
- 卸载本地插件可用 `codex plugin remove quest@dsh-quest-local` 和 `codex plugin marketplace remove dsh-quest-local`。仅在不再需要 MCP 时运行 `codex mcp remove quest`。

### Codex 岗位治理

[离线示例：两个开发任务、只读审核和独立验收](examples/05-codex-team/README.md)

支持 `codexFirstMain` 时，全新工作区内可核实的本地顶层用户线程首次派工或申请 main 可自动登记，查询不占位。DSH 登记独立。不能自动登记时走用户审批，换届和识别出的删除操作仍需用户确认。主对话管理子岗位，登记后的施工和修复可直接单发。V2 控制台的「岗位与审批」可查看岗位、任务归属和审核意见，使用独立工作区密钥解锁本机审批。见[角色权限、审批与回退](docs/CODEX-GOVERNANCE.zh-CN.md)。

### 原线程回执（可选）

先调用 `quest_capabilities`。需要 `threadBound: true` 和 `codexWake: "opt-in-best-effort"`。这表示请求携带线程 UUID 且 Quest 支持投递，无法据此判断 Codex 端在线。MCP 按每次请求的 `_meta.threadId` 寻址，只有环境变量或手写署名时拒绝主动投递。共享本机 Quest 令牌的程序仍在同一信任范围内。

在 `quest_plan`、`quest_dispatch`、`quest_run` 或目标为 Codex 的 `quest_spawn` 传 `receipt: "queue"` 向原线程排队，传 `"resume"` 还会尝试恢复线程，可能触发模型调用。自动下游继承计划设置。同线程手动派发省略 receipt 时继承计划，显式 `"pull"` 可关闭本次投递。单独给一个节点开启回执只覆盖该节点及其修复重试。

Quest 服务进程需要能运行支持 `codex queue` 的 CLI，并能访问原线程所在的 Codex 服务。可在 quest-config.json 顶层的 `codexReceipts` 对象设置 `executable` 为可执行文件绝对路径，或用 `remote` 指向已有的可信本机 App Server（仅 ws://127.0.0.1:端口）。每个节点仍单独记账，只有通知会合并。工作区、原线程、投递模式和计划版本分别隔离。`enabled: false` 暂停投递。改配置后等任务结束再重启 Quest。

默认通知节奏如下，配置项均位于 `codexReceipts` 中。

- 计划中同一路由还有任务运行时先攒成功回执。最后一项结束后等 10 秒（`planQuietMs`），期间接续的自动评测和汇总也会并入。草稿和未派发节点不会阻塞通知。
- Quick 单发从首条成功回执起合并 90 秒（`quickBatchMs`）。它与计划分开通知。
- 失败、超时、冻结或等待人工派发等事件默认 3 秒内集中投递（`batchMs`），会带上本批已有的结果。旧配置显式设置了 `batchMs` 时，它也作为前两项未设置时的窗口。
- 从每批第一条回执起最多等 30 分钟（`maxBatchMs`），超时先发阶段汇总。重启沿用原始时间。用批内任一 ID 查询 `quest_receipts` 可取回整批。

可选的 `codexReceipts.autoStartDaemon: true` 仅用于本机 `resume`。用完整安装的 Codex CLI 可执行文件设置 `executable`，先通过 `codex app-server daemon start` 和 `codex app-server daemon version` 验证本地服务可用。桌面应用内置 CLI 可能缺少安装守护服务所需的包。此选项默认关闭。指定 remote 时不启动本机守护服务。启动失败仍尝试入队一次，已入队的消息不会自动重发。

`queued` 只表示队列确认，`resume: requested` 只表示 CLI 没有报告唤醒失败。`resume: owner-active` 表示该线程已有写入者，CLI 未接管，消息保留在原队列，不保证线程会立刻执行。`fetchedAt` 表示原线程通过指定 receiptId 查询了回执，轮询列表不会设置这个字段。验收时必须在目标线程看到后续轮次和实际处理动作。若 `resume: failed`，查看 reason 和本地守护服务状态，避免重复派单。

收到提醒后用 `quest_receipts({receiptId})` 查整批，省略 ID 返回当前线程最近 25 条。再用 `quest_wait` 核实 jobId、判定和修复状态。已运行的节点可查看 delivery。queued 仅表示入队，resume 为 failed 表示恢复失败。遇 uncertain 请先核对原线程，Quest 不会盲目重发。未收到提醒仍可按工作区和节点查询。运行 `node tests/codex-receipts.mjs` 可在隔离沙箱验证回执路由。

### 派给独立的 Codex 工人

需要用户明确授权委派，会消耗服务所在账户的 Codex 用量。检查 `quest_capabilities` 的 `spawnTargets` 包含 `codex`。下面的示例使用只读权限，工作区应为本机可信 Git 仓库，每次新任务生成新的 requestId。

```js
quest_spawn({
  target: "codex",
  ws: "C:/work/my-project",
  title: "核对测试覆盖",
  handoff: "只读检查重试测试是否覆盖重复提交，列出文件、证据和遗漏。",
  requestId: "86621715-189c-40c7-a85e-2a82d3766d99",
  receipt: "queue",
  deadline_minutes: 30
})
```

Quest 启动独立的 `codex exec` 线程，交接内容通过标准输入传递。工人不会继承主对话历史。传入同一 requestId 和原参数可安全取回派单结果。用 `quest_wait({ ws, node: nodeId, jobId })` 查看 `codexWorker.threadId` 和简报，用 `quest_log` 取报告（最多保留 32000 个字符），用带 jobId 的 `quest_cancel` 取消。完成要求 CLI 正常退出并交回带证据的完成报告。按范围写入还须交付实际文件改动，主对话负责最终验收。服务重启丢失工人输出时标记 unknown，核实线程后再决定是否重派。

普通文件夹也可以单独授权。管理员在服务配置 `quest-config.json` 的 `codexWorker` 下设置 `"readOnlyNonGitRoots": ["D:/demo/project"]`，使用真实绝对路径。这项设置仅给精确匹配目录的只读子任务添加 `--skip-git-repo-check`。默认关闭，不扩展到子目录、写入任务或其他项目，不修改 Git 或 Codex 全局信任设置。只读沙箱仍允许读取文件，请仅授权可信目录。`scoped-write` 另用临时副本，Git 检查的豁免只对该副本生效。

若控制台显示「CLI 未返回线程 ID」，先看启动诊断。Windows 桌面版升级后，带版本号的 WindowsApps 路径可能失效，建议将 `codexWorker.command` 指向独立安装的稳定 CLI。非 Git 目录可能被 CLI 的信任检查拦截，使用已确认可信的 Git 工作目录即可，不需要上传 GitHub。派发方 ID 表示回执归属，不能当作子线程 ID。历史失败不会自动重试。

需要支持 `exec --json --no-subagents --ignore-user-config --output-schema` 的 Codex CLI。使用服务账户的登录凭据，跳过用户 config.toml。可在 quest-config.json 顶层用 `codexWorker.command` 数组指定可执行文件及固定前置参数。设置 `codexWorker.enabled` 或 `workersEnabled` 为 false 可关闭。默认只读。启用 `codexWorker.allowScopedWrite: true` 后，主对话可将 `sandbox: "scoped-write"`、`writePaths: ["lib/view.mjs", "tests/view/"]` 与必填的 `verification` 一起传给施工或修复工人。指定工人必测用 `verification: {checks: [{command: "node --test tests/view.mjs"}]}`。主对话自行复测可选 `verification: "parent"`，此时 `delivered` 仅表示交付。只把授权内容复制进副本，交付或撤销后失效。启用后会拒绝旧版整区写入。详见[按任务授权](docs/CODEX-GOVERNANCE.zh-CN.md#按任务授权)。服务端令牌应仅交给可信客户端。超时默认 30 分钟，可设 1–240 分钟。

Codex 客户端省略 target 或指定 dsh 都会拒绝派发，避免简报误投 DSH 主对话。其他客户端省略 target 仍走 DSH。若出现 cli-not-found，请检查服务账户的 PATH，或在 codexWorker.command 中指定可执行文件的绝对路径。Codex 工人独立执行一次，暂不支持 `quest_tell` 或自动接管修复。使用 `node tests/codex-worker.mjs` 和 `node tests/codex-grants.mjs` 离线验证。

## 安装

**方式一（推荐）：GUI 安装向导** —— 终端跑：

```
npx dsh-quest-service install
```

勾选需要的组件，完成后在「连接客户端」核对入口。向导不写入客户端配置，也不启动或替换后台服务。默认优先 PyPI，失败再尝试清华、阿里云。GitHub Release 附件单独下载。[隔离安装、升级及回退](docs/INSTALLER.md)。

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
| `quest_plan` / `quest_dispatch` | 按目标写短流程，查状态后派发就绪链头。支持 codexCompletedArchive 的 Codex 主对话换计划时可自动归档 completed，运行中节点须保留 |
| `quest_capabilities` | 查询桥和服务能力、客户端署名与回执方式 |
| `quest_team` | Codex 主对话按需建组、分配人设、合并和封存，已登记成员可查询自己的组 |
| `quest_codex_role` / `quest_codex_review` | 查询和申请 Codex 岗位、提交独立审核意见 |
| `quest_receipts` | 查询当前 Codex 线程的回执和投递状态 |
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
"notify": { "kind": "bridge", "bridgeUrl": "http://127.0.0.1:3100", "userId": "<接收者 QQ 号>", "tokenFile": "<本机桥控制台令牌文件绝对路径>" }

// C. off：不推送，回执只留账本/画板
```

### QQ 通知与现有部署（可选）

[公开桥](https://github.com/Amano-Tooko/qq-bridge-work)支持 DSH 消息、群工作区路由及 DSH 工具审批。已有部署请先核对本机桥的访问控制和私聊接口，再选择上面的 bridge 配置。Quest 通知并不授予 QQ 远程派单或 Codex 审批权限。原 SnowLuma 下载入口已不可用，新用户可先用 webhook 或本地回执。

## 生态工具（同系列，按需另装）

| 工具 | 干什么 | 获取 |
|---|---|---|
| paper-fetch-mcp | 论文全文 PDF（Unpaywall OA+订阅机构 IP 路由+出版社墙情报+全文 txt 提取） | `github.com/Amano-Tooko/paper-fetch-mcp` |
| cae-lanes | 参数化建模、网格、CalculiX 求解、收敛与数值验收 | `github.com/Amano-Tooko/cae-lanes` |
| mcp-libre | 文档处理与 LibreOffice 转换 | [GitHub Release](https://github.com/Amano-Tooko/mcp-libre/releases) |

文献**检索 + 全文获取**统一归 `paper-fetch-mcp`（`paper_search` 搜元数据、`paper_fetch` 按 DOI 下全文）。quest 不再内置文献检索（`quest_lit` 只返回一段指引，不联网）。

## 与 DSH 的关系

本包同时提供 DSH（DeepSeek Harness）插件。DSH 的多轮子对话和自动换届依赖 DSH 会话 API。显式选择 Codex 工人时无需连接 DSH。

## License

MIT

如果这个项目对你有用，点个 star 会让更多人看到它。
