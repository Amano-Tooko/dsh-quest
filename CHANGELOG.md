# 更新日志 / Changelog

## v0.16.0（2026-12-28）

- Quest 为接入的宿主提供预算预留、外部写入回执复核与中断恢复。宿主负责采集可信证据和实际账单。
- [Quest Verifier 0.3.0](plugins/quest-verifier/README.zh.md) 可独立使用。启用测试完整性保护后，可信宿主在修复前登记测试集和源码，核对本轮结果，再决定是否放行。
- [手机和桌面交互演示](https://amano-tooko.github.io/dsh-quest/?case=verifier) 回放六种处理方式，无需上传代码。

Quest adds host-managed budget reservations and recovery checks for external writes. Standalone Verifier 0.3.0 supports optional suite baselines, trace and receipt checks. The [interactive demo](https://amano-tooko.github.io/dsh-quest/en/?case=verifier) replays synthetic runs.

## v0.15.0（2026-12-27）

- [Strict checks](docs/STRICT-SUCCESS.md) are opt-in for plans and single jobs. A missing or invalid metric blocks dependent success steps. Quest distinguishes missing evidence from a measured failure. Existing jobs retain their previous behavior by default.
- The [local multi-agent workbench](docs/AGENT-HUB.md) groups Codex and DSH activity by workspace. It shows registered main chats even before their first plan, separates one-off workers from members and keeps group details behind the workspace key.
- [严格验收](docs/STRICT-SUCCESS.md)可按节点或单次任务开启。即使退出码为 0，缺少本次执行的必需证据或指标不达标时，依赖成功的下游步骤也会被冻结。旧计划默认不变。
- [多智能体工作台](docs/AGENT-HUB.md)可在本机按 Codex、DSH 和工作区查看主对话、常驻成员、一次性工人与任务。已登记的 Codex 工作区尚无计划时也会显示。工作组详情仍需对应管理密钥。
- Update the service and bundled MCP bridge together. Verify `strictSuccess: true` before enabling strict checks. / 服务与内置 MCP 桥需同步升级。独立手机查看插件沿用自己的版本，手机端只读。

## v0.14.3（2026-12-26）

- [Export a Quest receipt to DSH Super Kanban](docs/SUPER-KANBAN.md) with `kanban-export`. The opt-in CLI writes one local snapshot and never dispatches or accepts tasks. Try the synthetic retry example with `npx -y dsh-quest-service@0.14.3 kanban-export --demo`.
- 新增 [DSH Super Kanban 只读回执导出](docs/SUPER-KANBAN.md)。指定卡片和节点后手动导出，旧任务迟到的回执不会覆盖新一次运行。看板仍需人工验收。示例使用临时目录和虚构数据。
- Git tag v0.14.2 was reserved for the Orca catalog. The previous npm release was 0.14.1. / v0.14.2 是 Orca 目录快照，上一个 npm 版本为 0.14.1。

## v0.14.1（2026-12-26）

- Windows administrators can opt in to MXC for read-only Codex CLI workers with `codexWorker.readOnlyWindowsSandbox` set to `"mxc"`. Existing defaults and write policies are unchanged. Conflicting command prefixes fail before launch. Denied commands are never retried automatically.
- Clarified the [reviewer enrollment process](docs/CODEX-GOVERNANCE.zh-CN.md) and separated CLI approval errors from pending role requests. A one-off reviewer task does not register a team member.
- Windows 只读 Codex 工人可由服务管理员显式选择 MXC。默认行为与写入策略保持不变。命令前缀冲突时拒绝启动，失败后不会自动重试。
- 补充[常驻审核员登记与沙箱诊断步骤](docs/CODEX-GOVERNANCE.zh-CN.md)。一次性审核任务不会创建岗位申请，CLI 命令审批失败和岗位审批分别提示。

## v0.14.0（2026-12-26）

- Codex can register a verified local user thread as the first main in a new workspace. Status queries never claim a role. Handover and deletion checks remain in place.
- Codex workers can edit selected text files in disposable copies when the administrator opts in. Reviewers stay read-only. Required checks must match CLI evidence and the final copy before write-back.
- Receipts and the workbench distinguish delivery, reports and verified results. Try the [offline team example](examples/05-codex-team/README.md). The Codex plugin is now 0.7.0. The optional Windows tray stays at 0.13.1.
- 全新工作区首个可核实的本地用户线程可自动登记为 Codex 主对话。只查询不占位，换届和删除仍受门禁约束。
- 按任务写入默认关闭。启用后，施工和修复工人可在临时副本中修改指定文本文件，审核保持只读。指定必测时，写回前核对 CLI 执行证据与最终副本。
- 回执和工作台区分交付、只读报告及验收通过。[离线协作示例](examples/05-codex-team/README.md#zh)无需模型账号。Codex 插件更新为 0.7.0，Windows 托盘沿用 0.13.1。

## v0.13.2（2026-12-25）

- 修复 DSH 状态、计划和派发的返回值校验，避免保存或派发成功后误报失败。没有计划时也会显示未读提醒。
- 按标签取消支持运行中和待执行节点。Windows 探针按 30 秒上限终止，DSH 和 MCP 为清理进程预留时间。
- 在原生车道预检直接调用的 Node.js 脚本。修正文档读取标题和实验查询空结果提示，保留翻页权限限制。
- Fixed DSH validation for status, saved plans and dispatched jobs. Unread notices remain visible without a plan.
- Fixed batch cancellation by tag and aligned probe deadlines across Windows, DSH and MCP.
- Added preflight checks for direct Node.js scripts on the native lane. Corrected file titles and empty search results. User-only session rollover remains restricted.

## v0.13.1（2026-12-25）

- 可选组件独立安装，验证成功再切换，保留原有环境和用户文件。
- 工作区选择器优先显示已登记工作区，历史记录仍可查看。
- 托盘和网页工作台增加反馈入口。评分默认仅保存在本机，提交前可预览并自行确认。
- Optional installs now use isolated environments. The workspace picker prioritizes registered workspaces and keeps history accessible. Feedback drafts are editable and ratings stay local by default.

## v0.13.0（2026-12-25）

- 普通未读队列持久化。[停服前迁移 / Preserve unread messages before stopping 0.12.2](docs/UPGRADE-0.13.md)

- 工作台、可选原生托盘与离线演示。Workspace dashboard, optional native tray and offline demo.
- 执行批次核对、签名连接和通知合并。Run-aware logs, signed discovery and grouped alerts.
- [验收范围与回滚 / Verification scope and rollback](RELEASE-NOTES-0.13.0.md)

从 README 抽出的历史版本更新记录。

## v0.12.2（2026-12-24）

- 使用 Codex 子任务的用户建议升级。管理员可以在 `codexWorker.readOnlyNonGitRoots` 中逐个授权可信的普通项目目录。仅精确匹配的只读任务会跳过 Git 检查，默认关闭。子目录和写入任务不继承此授权。
- 控制台区分 CLI 独立任务和派发方，显示未找到 CLI、目录未受信任、登录或参数问题等启动诊断。仅记录错误类别，不保存原始标准错误输出。历史失败不会自动重派。
- 升级后在空闲时重启服务。Windows 用户请核对 `codexWorker.command` 的可执行文件路径。无需迁移账本，DSH 派发方式不变。

## v0.12.1（2026-12-24）

- 控制台增加版本信息、全工作区运行数和手动检查更新。仅展示近 15 分钟上报的 MCP 桥版本，不自动安装或重启。
- Codex 主对话换计划时，已完成节点随旧计划存档，不再单独申请删除审批。存档失败保留原计划。运行中的节点不可移出，其他未完成节点仍受冲突和审批保护。
- 已启用 Codex 岗位治理的工作区请留意权限变化。登记的施工和修复岗位可在授权工作区直接单发普通任务，检测到删除需交主对话处理。用户仍审批主对话登记、换届和删除。命令识别不提供文件系统隔离。
- 同一路由的成功回执合并通知，Plan 和 Quick 分开聚合。异常事件优先通知。V2 控制台聚焦当前分支，支持查看最近活动、完整计划及 Codex 子任务。
- 无需迁移账本。空闲时升级并重启服务，重新连接 MCP 可更新工具说明。服务能力标志为 `codexCompletedArchive`。仓库内 Codex 插件为 0.6.2。

## v0.12.0（2026-12-22）

- 新增 `quest_team`，共 23 个 MCP 工具。Codex 主对话按需建组、分配已登记成员和专业人设、合并或封存工作组。默认不建组，普通 Quick 和 Plan 保持原流程。
- 分级授权。治理启用后，用户确认主对话登记、换届及需本人审批的高风险操作。主对话处理子岗位申请和施工、修复的逐条 Quick 请求。分组不扩大岗位权限，也不提供文件系统隔离。
- 工作组拥有独立的记忆文件和产物目录。合并保留原目录，换届清除活跃组成员。解锁 V2 控制台后可查看组别和成员。DSH 登记与回执路由保持独立。
- 升级服务和 MCP 桥后重新连接客户端，确认 `codexDelegation`、`codexTeams` 和工具列表。仓库内 Codex 插件为 0.6.1。若从 0.10.0 升级，Codex 调用 `quest_spawn` 需显式指定 `target="codex"`，岗位治理默认关闭。

## v0.11.0（2026-12-22）

- Codex 新增主对话、施工、审核、修复、调研和主助理六种岗位。按工作区独立登记，首次由用户批准主对话后启用。默认关闭，现有 DSH 登记保留。
- V2 控制台新增「岗位与审批」。支持查看申请、管理岗位、核对任务归属与审核证据。本机审批使用独立工作区密钥，亦可使用 codex-owner 命令行。
- 已启用治理的工作区按角色限制计划、单发、回填、探针和可写工人。审批绑定请求参数，独立审核意见不覆盖机器判定。应用层门禁仍需信任本机账户。
- **兼容性变更** 即使治理关闭，新版 Codex MCP 桥也要求 quest_spawn 显式传 target="codex"，拒绝改派 DSH。其他客户端省略目标仍走 DSH。升级服务后请重新连接 MCP，旧连接不会热更新。
- 新增 quest_codex_role、quest_codex_review，共 22 个 MCP 工具。仓库内 Codex 插件为 0.5.0。

## v0.10.0（2026-12-22）

- 新增按原线程查询的任务回执，支持合并提醒、重启恢复与投递状态查询。默认主动查询，queue 可排队，resume 尝试恢复线程，入队不保证唤醒。
- quest_spawn 支持显式选择 Codex CLI 工人，默认只读。省略目标仍使用 DSH。工人报告需要主对话验收。
- 增加按 jobId 查询与取消、requestId 防重、Codex 插件 0.4.0。工人联调使用真实 CLI 与本地模拟模型。

## v0.9.8（2026-12-21）

- `quest_lit` 退役为指引：不再内嵌 arXiv/Crossref/OpenAlex 检索，改为指向 paper-fetch-mcp 的 `paper_search` / `paper_fetch` 用法（README-MCP 同步）
- 文档 `docs/ARCHIVE.md` + 参考脚本 `tools/quest_archive.py`：产物流转（out → review → verified / rejected，INDEX 登记）与车道核对（文件 vs quest 账本，启发式）；独立脚本，不改服务、不重启
- `quest_archive.py` 软校验：`promote` / `reject` 需 `--by <sessionId>`，并与本工作区登记的主对话（converge-state.json 的 `mainSessionId`）比对；新增 `whoami` 查看/校验；未登记主对话时 warn 放行
- 模板 `templates/`：`PROJECT.md` 宪章、`handoff-smoke.md` 冒烟 handoff、`group-memory.md` 组共享记忆、`quest-archive.example.json` 组配置
- `docs/GUIDE.md` 增「Windows 脚本编码高频坑」：stdout GBK → UnicodeEncodeError → `startup-failed`；驱动脚本需 `reconfigure(encoding="utf-8", errors="replace")` + `PYTHONIOENCODING=utf-8`

## v0.9.7（2026-12-18）

- `dsh-quest-mcp --help` / `--version`：直接打印后退出（此前空转等 stdio，无输出）
- `quest_notify` 新增可选 `sessionId`：MCP 通道不注入调用者身份，主对话点名需传自己的 session id，否则会被当“来源未标识”兜底转交主对话
- 判定器改为扫描全文日志证据（最多 8MB，头 25% + 尾 75%），不再只看尾部 4KB；指标尾读 64KB→1MB；宽限复核也覆盖关键词判据
- README 增术语表；README-MCP 补非 DSH 客户端的 workerBackend / fixerBackend 配置说明

## v0.9.5 新增（2026-12-04，发布整理：npm 包补齐许可证与容器配置）

- **版本号统一读 `package.json`**：`server.mjs` 的版本此前硬编码 `0.8.5`——`/api/ping` 与 `/api/status` 自报的版本一直不对，更新检查也会把已装的新版当成“有更新”。现在与 `mcp-server.mjs` 一样读 `package.json`；更新检查只在 GitHub 最新 Release 比本地新时才提醒
- **`package.json` 补 `license: MIT`**：npm 包元数据与 Glama 等目录页据此展示许可证
- **新增 `Dockerfile` / `.dockerignore` / `glama.json`**：目录页可据此构建镜像、提供可部署的 Release
- **重启再认领的 quick 节点不再吞回执**：服务重启后接管的任务结束时，成功回执与失败上报照常送达派发者（2026-12-03 的修复在 v0.9.4 标签里；npm 上的 0.9.4 发布于修复之前，随本版补上）
- 文档：README 首屏重排（场景简介 + 截图 + 快速开始）、新增 MCP 目录区、工具数更正为 17

## v0.9.4 新增（2026-12-03，工作区会话索引 + 控制台技术图谱 + 稳定性加固）

- **工作区会话索引（`lib/session-index.mjs`）**：按项目目录直接索引该工作区会话（含裸 UUID 原生子代理），摆脱万级会话下全量 `session/list` 耗时 30s+ 的瓶颈（降至 ~0.3s）；失败上报、翻页归档、跨区登记校验全部切走索引，并保留缓存/重试兜底
- **翻页导出重写（`session-export.mjs`）**：修复中文路径工作区目录编码、多帧流式 zstd 解压与 v4 日志格式兼容，翻页导出改后台异步执行不阻塞接口，自动跳过 quest 自建收尾/修复会话
- **控制台「技术图谱」页（`lib/tech-radar.mjs` + `GET /api/tech-radar`）**：原时间轴页签升级为全盘「研究方向 × 技术栈」交叉量化图谱（投入热力矩阵、方向技术血缘网络、桥梁技术排行、每周演化节奏），自动归并父子目录并内置 120s 缓存，右上角可一键切回原单工作区时间轴
- **MCP 握手与性能加固**：MCP 改为先握手再探活、探活改走轻量 `/api/ping`；`/api/status` 共用账本增量解析缓存并消除建计划清零的平方级循环（3.5s → 0.15s）；判定器新增无引号大写完成标记规则，减少 `suspect/no-output` 误报

## v0.8.5 新增（2026-10-04，时间轴 + spawn 自动收单）

- **研究时间轴**：quest 控制台新增时间轴 tab,合并实验登记簿 + 节点终态 + 子对话上任,三泳道横轴(●实验/○节点/◆子对话),direction 过滤 + 详情展开
- **spawn 自动收单**：会话空闲>30 分钟且未交简报的 spawn 自动 close——子对话干完活但没交简报时不再永远挂着
- 判定器宽限复核(v0.8.4):fire-and-forget 脚本的产物判据 30s 后复核翻案

## v0.8.4 新增（2026-10-01，判定器宽限复核）

- **误报根修**：fire-and-forget 脚本（真活甩后台、脚本秒退）在退出瞬间验产物必然扑空——连续误判 suspect 上报。现判据声明了**产物**且首判失败时，等 30s（judge.graceMs 可调，0=关闭）让后台活落盘后**复核翻案**，翻案标注「宽限复核」；复核仍失败维持原判
- 配套纪律（AGENTS）：quest_run 的脚本要同步干完再退，或拆「点火+验收」两节点

## v0.8.3 新增（2026-09-30，版本更新通知）

- **更新通知**：quest 每日检查一次 GitHub 最新 Release；有新版时 ①`quest_status` 顶部挂提示行（AI 查状态即见、自动转告用户——对所有装机用户生效）②推送走该机器配置的 notify 出口（桥/webhook：Telegram/钉钉/飞书/企微/ntfy 模板见下文）。每版本只推一次（状态文件去重）；`updateCheck:false` 可关；notify off 的环境完全静默
- ⚠️ 本功能随本版首次分发——**v0.8.3 是最后一版需要"人工知道"的更新**，此后凡升到 ≥0.8.3 的机器，新版本会自动提醒

## v0.8.2 新增（2026-09-29，实验登记簿+环境指纹）

- **实验登记簿**：任务终态自动登记实验骨架（命令/车道/判定/耗时）到工作区 `experiments.jsonl`——机器记骨架零纪律；`quest_exp_log` 补记假设/metrics/结论/方向标签，`quest_exp_query` 折叠查询（全文检索+方向过滤）。append-only 事件溯源永不改写：翻页/换会话后查登记簿，不翻聊天记录——实验记忆从会话上下文解耦
- **环境指纹**：骨架自动带解释器版本（白名单判定，不执行任意首词）+ git HEAD（非 git 工作区记 null）——复现凭证；3 秒超时全容错，采不到不影响收尾
- 工具 14→16；测试 26 套全过（新增 `tests/exp-registry.mjs` 14 用例）

## v0.8.1 新增（2026-09-24，失败上报防丢）

- DSH 列表查询失败时降级直投登记主对话；投递失败落带 error 的账本事件（revive 兜底可复活），不再静默 return（piml cmp3 通知丢失复盘）

## v0.8.0 新增（2026-09-24，progress_push 批次 F1–F4）

- **progress_push（F1）**：节点声明 `progress_minutes` 即定时收进度摘要 + 停滞检测（≥2 周期 stalled 警报推派发者）——替代 AI 轮询盯日志
- **判据带路径直查（F2）**：产物判据含路径时按 cwd 解析 stat——子目录声明误报根修（piml 实测 165 条失败里 121 条属此类，73%）
- **/api/config/reload（F3）**：配置热加载，JSON 防呆拒损——"改配置≠生效"的三层状态（文件/内存/每 ws）闭环
- **图片推送 3 次退避重试（F4）**

## v0.7.4 新增（2026-09-23，收敛通知自激循环根修）

- 防重发守卫改比**节点活动**（原比全体账本事件 ⇒ notify.converge 自身每轮比上轮"新"，1-3 分钟一轮 135 连发）；workspaceActivity 排除 line-summary*/quest-status-full.txt（quest 自写文件不算工作区活动）

## v0.7.3 新增（2026-09-23，通知通道分工定稿）

- 私聊只留 静默收敛 + AI 点名 + 晨报；人工终止确认不再发 QQ（AI tag 批量收线会轰炸，账本留痕足够审计）

## v0.7.2 新增（2026-09-23，fixer 崩溃面修复）

- nodeEventPush 两处早退都返回 Promise（nodeEvents:false 下 7 个调用点 `.catch` 同步崩——fixer 报告后吞重派/结案、预检失败挂死 /api/run）；fixer 异常不改判定：修复已落账只记 fix.error，不重发失败上报

## v0.7.1 新增（2026-09-23，内测 P2–P8 批次）

- **`quest_tell`（P4）**：向 spawn 出的子对话发引导消息——绕开 DSH send_message 的父子会话限制（"能停不能引导"的对称性修复）；queue 语义，spawnId 支持片段
- **status 渲染硬上限 ~8KB（P5）**：原生插件此前全量渲染大工作区可达 300+KB；现在概览（asOf 快照时刻 + 四类计数）+ 异常/在跑 + 最近完成 12 条，全量明细落盘 `<工作区>/quest-status-full.txt`，`verbose:true` 可跳过截断
- **四类计数（P3）**：`line.verdictBuckets` = ok / suspect(记账) / crash(脚本) / infra(超时·终止)——"failed 38%"不再一锅端；`asOf`（P2）快照时刻随 status 返回
- **探针拒顶层 shell 元字符（P6）**：引号**外**的 |、&、;、换行 直接拒绝（此前第二段命令被静默丢弃）；引号内（-c 的 Python 分号）放行——引号感知扫描
- **tag 批量收线（P7）**：`quest_cancel {tag}`——节点 id 含片段的在跑杀树、pending/frozen/ready 落 cancelled
- **更正类绕过冷却（P8）**：首行 `retract:`/`更正：`/`撤回：`/`作废：` 的 notify 不受 10 分钟冷却限制
- **WMI 探测诚实化（python-manager 配套）**：`python_resources` 在 WMI 被拒/损坏时显式报"探测不可信"并给替代验证路径，不再静默返 0（当日 AI 据此误判三件活全死）；退出检测同样跳过不可信快照

## v0.7.0 新增（2026-09-22）

- **`quest_spawn` 派真子对话（L3，用户内测定稿）**：给 AI "派子对话"的动词——建同工作区独立 DSH 会话 + 种子提示（身份/运行纪律/简报契约）。handoff 复用 plan 节点写法（"一套写作技能、两种执行形态：节点里跑脚本、子对话里跑判断/写码"）。**可见性**（用户硬约束①）：spawned 进 `/api/status` 的 spawned 区、progress.md「派出的子对话」、控制台卡片；**有界返回**（硬约束②）：子对话干完调 quest_notify 交结构化简报（做了什么/产物路径/读数/阻塞/建议）定向回派发者，`spawn.reported` 记终态，超期 sweep 标 overdue + 催派发者一次。子对话不能再派子对话（一层为限）；spawned 会话计入 quest 自建名单（不进兜底上报目标）
- **分工文档（L1）**：PLAN-TEMPLATE 新增「谁干什么：分工决策树 + 责任表」（含"一个阶段=一个节点，不是一个会话"）与「suspect 的 30 秒分诊」（四个 via 原因码对照 + 快判口诀；澄清**没有**独立的"脚本自检 FAIL"路径——它表现为 success-claim-failed）；补 expect_minutes 估法规则（单件实测×件数）；定义"本次运行窗口"（job 启动前 2 秒起，实时判定无上界）；补 quick 可见性说明、409 默认动作、非 torch 断点语义；模板补全 timeout_seconds/when/watch_rules/resume_on_boot 四个字段并修复 shell: 行格式断裂
- **plan 写入时预检（用户提议）**：command 里的 .py 存在性 + py_compile，**警告不拦**（派发预检照旧硬拦）——"plan 三个脚本都不存在，建好了却派不了"这类问题提前到写入时暴露

## v0.6.4–0.6.6 新增（2026-09-18/19）

- **失败上报的定向链补全（生产事故复盘）**：主对话把活派给子会话后，"最新会话"兜底几乎永远命中子会话——一天 6 次失败上报散进 6 个不同子会话，主对话一次收不到。修复分三层：①`questSpawnedSids` 只认 `notify.converge.worker`/`fix.*` 的出生证明（旧版 ≤0.6.0 的 `notify.converge` 事件把 sessionId 记成**主对话**，通配收集会把主对话永久拉黑——9/16 起就在发生）；②上报定向链对齐收敛/死信复活：**派发者 → 主对话（converge 登记/翻页接班）→ 最新非自建**；③毒丸回归测试进套件
- **署名回执制（v0.6.6 核心）**：派任务署名（插件层 `sessOf` 深扫描 `session-<uuid>`，对 DSH exec 结构漂移鲁棒；找不到时自动 dump exec 骨架取证）+ **成败都回执**——署名派发的节点完成后发一行 `✅【回执】` 给派发者，"派活→等结果→接下一步"的接力不再断链（自动链节点无署名不回执，不轰炸）；**点名回执不设冷却**（冷却只防兜底轰炸；实测事故：派发者自己的失败被 10 分钟冷却吞掉、兜底收敛又被 pending 幽灵节点卡死，主对话断链睡到天亮）
- **QQ 通知权收归主对话**：`quest_notify` 服务端鉴权，非登记主对话调用直接被拒（提示回执给主对话）；quest 自动 QQ 可全关（`converge.qq:false`、`failureBatchSec:0`、`escalate.cooldownMin:0`）——阶段汇总与决策点名由主对话统一发声
- **`escalate.cooldownMin: 0` 语义修正**：原先 `Number(0)||10` 把 0 悄悄变 10 分钟（与 failureBatchSec/reviveHours 的"0=关"约定相悖）
- **测试**：escalate-deadletter 扩到 12 用例（毒丸防拉黑/冷却绕过/成功回执/QQ 收权三连）；notify-gate 6/6；另踩坑记录：Windows 跨进程 append 不保序，测试里外部账本注入必须留时间窗（慢节点+派发后补署名）
- **可移植性**：插件里硬编码的个人路径清零（PLAN-TEMPLATE 从仓库位置推导，示例路径泛化）

## v0.6.1 新增（2026-09-17）

- **收尾"假超时"根修（hostPathFor 死路径）**：收尾等待轮询的路径转换函数把 Windows 盘符路径也当 Linux 路径拼 UNC，`C:\...` 变成 `\wsl$\Ubuntu\C:\...` 这种**永远不存在的死路径**——收尾会话 53 秒写完总结、quest 却等满 15 分钟报超时（生产 23/23 全假超时，连此前"6 分钟太紧"的调参也是这个 bug 的误诊）。现在 Windows 盘符/UNC 原样返回，全调用点（产物扫描/断点/图片/收尾）一起修正。**教训进了注释**：修"慢"之前先证明确实慢
- **`/api/summarize` 异步化**：原来同步等两阶段走完，HTTP 挂 15 分钟（浏览器/QQ/测试全断）。现在回执只等"派发"（建会话+发提示词，秒级），等待+通知转后台，`notify.converge` 的 done 事件异步补写
- **`quest_lit` 文献检索（三源）**：arxiv（Atom）/ crossref（SCI 主力：Elsevier/Springer/Wiley/IEEE/MDPI 的 DOI 元数据）/ openalex（全覆盖带被引数），一次调用拿 10-25 篇标题/作者/年份/venue/摘要（≤700 字/篇）。动机是实测：一个调研子代理手爬 131 次 web_search + 245 次 web_fetch = ¥1.4，全是检索翻搅
- **失败风暴聚合**：Tier 0 的失败推送在风暴日（65 个失败节点）打爆通知桥的小时限额（60/小时，实测 429 丢信）。现在失败进 45 秒窗口（`notify.failureBatchSec`，0=关回逐条），窗口内合并成一条汇总（逐节点首行点名）；成功仍即时推（有产物图跟随）；单个失败不套汇总头。账本记 `notify.fail-batch`
- **空 `ws` 防护**：`/api/summarize` 缺 ws 参数直接 400——此前会退化成无主收敛，账本写进 quests 根目录
- **测试**：新增 fail-batch（6/6）、lit-search（13/13，含三源 live 冒烟）；converge-notify 回到 13/13；全套 17 通过/2 跳过（WSL 环境依赖）

## v0.6 新增（2026-09-16）

- **两阶段收尾（用户定稿："子对话总结、通知主对话——而不是主对话总结"）**：此前收敛后要么让主对话自己读全部状态干总结（753k 上下文每唤醒一次重发一遍），要么总结会话写完没人转达。现在拆成两段：**轻量收尾会话**（新建、小上下文）读 quest_status brief → 写 `line-summary-日期.md`；写完后**主对话只收一条短通知**（要点 + 文件指针 + 自动推进指令），大上下文只花一次重发。总结等待上限默认 15 分钟（`summaryTimeoutSec` 可调），**超时不截断流程**——照样通知主对话（文件指针模式）并推 QQ 超时警报；收尾会话实测 53 秒～7 分钟完成
- **三级通知定型**：Tier 0 QQ 逐节点（成功即时）；Tier 1 收尾总结（上述）；Tier 2 **失败上报**——失败节点定向上报给**派发它的会话**（`dispatchedBy` 归因，quest_plan/dispatch/run 都带），指针式短讯不塞日志，auto_fix 已接手的跳过
- **`quest_status` brief 默认**：大工作区全量 28.9 万字符 → 摘要 ~1700（166 倍压缩）：当前状态/计数/在跑/异常/最近完成。verbose:true 才给全量
- **翻页 `quest_flip`**：上下文交接（9 段模板：目标/结论/数据/在跑/冻结/待办/环境/纪律/联系人）+ 旧会话导出归档 + 主对话定向（converge-state.json 的 mainSessionId，翻页自动更新）。控制台按钮 / QQ `/q翻页` / AI 工具三个入口
- **计划存档**：写新 plan 覆盖前旧 plan 自动存 `plans/`；`/api/plans` 列当前+历史；控制台下拉切换——"AI 顺手重写把历史蒸发"不再发生
- **控制台 v2**：单页合并任务线/日志/文件；**DAG 路线图**（依赖箭头、完成绿勾、冻结红锁、人工门金星）；正在跑跟踪器；门禁队列；15s 超时兜底不再"读取中"假死
- **PLAN-TEMPLATE 增补**：术语表（主对话/子对话/子代理/worker子会话/收尾会话——此前 AI 分不清会混用）、"每步都进 plan"、"一次科研 = 很多份短流程 plan"、"先写 plan 还是后补"（`draft-plan-from-ledger` 从账本原样抄节点）、收线纪律
- **工程**：幽灵节点修复（只有 dispatched/plan 声明事件才建节点——probe.error 之类不再造出空节点）；`endedAt` 取首终态不被重判覆盖；probe 车道按 `n.shell` 判（修 WSL 快速节点 404）

## v0.5 新增

- **收敛信号（回答「任务是不是真的都完成了」）**：此前收尾判定只看 plan 声明的节点、而且只响一次——于是"只用 `quest_run` 快速单发"的工作区永远收不到"都完成了"的信号（真实事故：某工作区 4 个 plan 节点早已全终态，之后又跑了 29 个 quick 任务，却再没有任何汇总；用户侧的感受就是"我不知道子对话是在改代码、在重派，还是真完了"）。现在改成**可重复的静默判定**：没有在跑节点 + 账本安静 `quietMinutes`（默认 10）分钟 + **工作区也没有新文件改动**（`wsActivityMinutes`，默认 15）→ 推一条 `[🏁 静默] 没有在跑的节点 · 最近动作 X 分钟前 · 共 N 个：…` 并附一句工作区状态（`最近 15 分钟无改动` / `有 3 个文件被改（最新 train.py）`）。只在"活跃→静默"跃迁时响一次，有新动作自动重新进入活跃（不刷屏）。`/api/status` 的 `line` 字段把同一份状态交给 AI（`quiet`/`active`/`idleMinutes`/`workspace`），progress.md 顶部也有状态行
  - **子对话在不在干活（C）**：还直接问 DSH 一次 `session/list`（返回 `running`/`cwd`/`updatedAt`），把**本工作区的会话有没有在跑**也作为收敛条件——这是最直接的信号（不只是"文件变了没"的推断）。状态行会写 `子对话：没有会话在跑（本工作区共 N 个）` 或 `N 个会话在跑——AI 正在干活`。探测失败一律降级为"不门控"（绝不影响任务流转），且只在巡检时刷新一次缓存（不在 /api/status 请求路径上打 DSH）
  - **为什么需要"工作区也静"**：账本安静 ≠ 没人干活。agent 可能正在改代码、还没派发任务——只看账本就会把这种情况误报成"收敛"。所以两个条件都满足才算
  - 诚实边界：这是**收敛推断，不是完成保证**——agent 会不会再派任务在事前不可观测，所以通知与状态里都写明依据（最近动作多久前、工作区有无改动），由人判断可信度
- **回归防线进了仓库（`tests/`）**：六组测试每条都起自己的沙箱实例（独立 `--home`/端口、通知关闭、worker/fixer 关闭），绝不碰机器上正在跑的生产服务与真实数据。`npm test` 约 46 秒跑完：`success:` 判据的解析/校验、判定器端到端、plan 覆盖保护与冻结策略、预检必须同步报错、看门狗两振、通知内容。写它们的过程中确实抓出了真 bug（`*.pt` 曾误匹配 `a.txt`、判定器抛异常会让节点永久卡在 running、`extractMetrics` 要求 ≥2 样本导致短日志的阈值判据形同虚设）
- **`success:` 判据变成硬约束**：这个字段以前只是写给 worker/人看的白话，判定器根本不读（成了装饰品）。现在它会被解析成可机器校验的条件并强制核对——引号里的关键词必须出现在日志尾、文件名/通配必须落在本次运行窗口内有产出、指标阈值（`val_loss < 1e-3`）用日志里提取到的指标核对；任一项不满足 → `suspect` 并写明缺什么。**提不到指标记"未核实"而不是判失败**（宁可漏判不误杀：一次假阳就是一晚算力）。解析不出可校验条件时自动退回原来的通用判定，旧 plan 行为不变。判定器抛异常也不再让节点永久卡在 `running`（落 `suspect/judge-error`）
- **预检失败不再伪装成"派发成功"**：`/api/run`、门禁放行、`/api/resume` 原先都不 await 派发结果，处理器先回 `{ok:true}`——于是脚本语法错、解释器不存在、车道不匹配全都表现为"✅ 已后台派发"，而失败只落在账本与 unread 收件箱里（插件还明确告诉 AI 别轮询）。现在请求路径同步等预检并原样返回原因（实测：Linux 路径未声明车道之类当场回 `ok:false` + 可操作提示）。顺带补上 `cwd` 方向的车道检查（声明了 `shell: wsl` 却给 Windows 路径时，直接告诉你该写 `/mnt/c/...`）

- **开箱可用的默认配置 + 监督器配方**：此前首启生成的 `quest-config.json` 里带着开发期的沙盒端口（3090）与本机路径（清洗后成了不存在的 `__HOME__` 占位），新用户拿到的是一份废配置；现在默认值只有真正需要的键，通知出口默认 `off`，DSH 指向默认端口 3080。Windows 侧的常驻配方也改写为实测过的"计划任务 + 自愈批处理"（`start-quest.bat` 崩了 5 秒重起、按端口做单实例守卫、日志超 32MB 自动归档），并写明**为什么不能做成 Windows 服务或"不登录也运行"的任务**（session 0 里 Store 版 WSL 不可用，会打断 WSL 车道）。设计取舍总览见 [docs/DESIGN.md](docs/DESIGN.md)
- **计划覆盖保护（`force`）**：`/api/plan` 整体替换 `plan.md` 时，若旧计划里有未完成（非 `completed`）的节点不会出现在新计划里，服务端返回 **409** 并列出将丢失的节点与它们的当前状态，要求显式 `force: true` 才提交（账本记 `forced: true`）。防的是"AI 顺手重写 plan 把待办/失败节点一起蒸发、人再也看不见"。MCP 与 DSH 插件的 `quest_plan` 都带 `force` 参数，工具的说明里写明"409 不是故障、不要盲目重试"
- **冻结策略 `freeze_on`（让 AI 在中间裁决，而不是脚本一刀切）**：上游失败默认冻结下游（`any-fail`，保守）。但判定器的 `suspect` 只代表"没找到完成证据"，不等于失败，整条链不该因此停摆——节点/plan 头声明 `freeze_on: hard-fail-only` 后，只有**真失败**（crashed/startup-failed/timeout/cancelled/预检失败）才冻结下游；上游只是 `suspect` 时放行，并推一条 IM：「上游 X 疑似但已放行，让 AI 用探针查证，确认没跑完就取消下游」。任一处声明即生效（下游/上游/plan 头），账本记 `node.soft-pass`，progress.md 在该行标「⚠️上游疑似放行」
- **判定器修复（假 ok）**：quest 自己的台账 `progress.md` / `research-state.md` / `plan.md` 就写在任务工作区里（= 节点 cwd），且 `.md` 属于判定器的"文本产物"——节点运行期间任何一次 `/api/status` 刷新都会重写 `progress.md`，于是一个**零产物**的节点也被判成 `ok/artifact-fresh`，把真失败盖过去。现在这三类台账文件被排除在产物扫描之外（沙箱实测复现 + 修复验证）
- **跨 Agent（MCP 工具面）**：8 个工具以标准 MCP 暴露（stdio），Claude Code / Codex / ZCode / Cursor 等可直接调用——模型不必再自己拼 curl。仓库自带 `mcp-server.mjs`，接法见上文「跨 Agent 使用」章节。实测 Claude Code `✓ Connected`、工具列表与真实调用往返正常
- **可插拔的总结/修复后端**：quest 的执行/判定/指标/超时/重试/通知全程零模型依赖，只有「任务总结」与「自动修复」需要模型——现在这两件事可换后端：`workerBackend: dsh | openai | cli | off`、`fixerBackend: dsh | cli | off`。`openai` 打任意 OpenAI 兼容 chat completions；`cli` 驱动 headless agent（`claude -p` / `codex exec`）；`off` 为纯机械模式。实测纯机械模式下 `dispatch → 判定 → loss 指标提取 → 通知` 全链路跑通且零模型调用
- **开机中断检测 + 一键续跑**：重启电脑会杀掉所有任务（Windows/WSL 皆然）。quest 启动对账发现「当时在跑、进程已消失、证据显示未正常完成、**且任务期间电脑确实重启过**（用系统开机时刻判定——这条把 OOM/自行崩溃排除掉，那种情况续跑只会再死一次）」的节点时，若该节点/任务线声明了 `resume_on_boot: true` **且能找到断点存档**，就登记为可续跑并推 IM 提示——回 `/q续跑` 即从断点接着跑（`QUEST_RESUME_FROM` 自动注入）。**检测自动、重派要人点头**：重复跑同一任务会双写产物，这个有副作用的决定留给人；另有每节点自动提示上限（`resumeCap`，默认 1）防崩溃循环
- **同步工具**：`sync-oss.mjs` 把生产版文件同步到公开仓库副本时强制清洗本机路径与账号信息，扫描不通过即拒绝提交（此前的两次人工 cp 曾把个人信息带进公开仓库）
- **工程改进**：`finishNode` 各步骤独立 try/catch（任一步失败不再阻断通知）；推送 3 次退避重试 + 失败落盘队列；启动对账覆盖「账本 ∪ plan」两类节点（快速单发此前会变幽灵 running）
## v0.4 新增

- **WSL(Ubuntu) 车道**：plan 头部写一行 `shell: wsl`，整条任务线跑进 WSL——bash 语法、Linux 路径、不经 cmd.exe（无引号剥离）、GPU 直通。负载由 systemd transient service 认养（会话清理与 VM 空闲关停都杀不死）+ 宿主侧 keepalive 保活会话——**quest 崩溃时 Linux 训练进程继续跑，quest 重启后按单元名自动接管**。日志写 WSL 内部、经 UNC 读取，判定/watch/产物全部适配
- **HTTP 仪表盘**：`/dashboard` 单页驾驶舱——任务线（10 秒自刷，按"完成时间正序/运行中/异常/待办"分组）、文件浏览（Windows 与 `\wsl$` UNC 通吃，图片直接预览、大文本截尾）、门禁队列（挂起命令 + 夜间额度）。**不依赖 DSH 存活**，浏览器直开；可经中继映射到局域网/组网远程访问；better-sidebar 薄壳注册为侧边栏标签页（DSH 挂了仪表盘照常可用）
- **`quest_probe` 诊断探针**：同步跑 ≤30 秒的白名单命令并取回尾部输出（解释器 + `-c` 内联放行）——fixer 的"改→试→知"闭环补齐，主对话查中间量也不用开终端；**车道按命令首词自动判**（Linux 绝对路径 → WSL 中继，盘符/UNC → Windows；WSL 车道 25 秒硬上限，留中继余量），到点杀整个进程组 + 账本留痕（`probe.run` 必有 `probe.done`/`probe.error`——悬着不返回是 bug）
- **收线 `tools/close-line.mjs`（2026-09-14）**：宣布一条任务线结束，把还没开跑的节点冻结掉。为什么需要：`orchestrate` 只在**节点退出**时触发，所以被放弃的老线里遗留的 `pending` 节点是「休眠但挂着扳机」——同一工作区里任何一个节点跑完都会把它顺带派出去（老线抢机器、没人记得它为什么在跑）。收线只冻 pending/ready，**正在跑的不动**（跑完照常判定，不谎报「冻结但还在烧 CPU」）；**可逆**：重派该节点即解冻它，`/api/resume` 上游即解冻整条下游。用法：`node tools/close-line.mjs <工作区路径>` 预演、`--apply` 生效，或 `POST /api/close-line {apply:true, reason}`。一条线全部节点已是终态时：什么都不用做（冻结是空操作）。
- **`quest_files` 文件浏览工具**：AI 直接列目录/读文件，含 `\wsl$` 路径——查 Linux 产物不必再靠人转述
- **断点三层**：①派发前扫脚本（≥15 分钟任务无 `torch.save`/checkpoint 模式 → 提醒 + 收件箱）②运行中盯档案（20 分钟无新存档 → 告警）③**重派自动注入 `QUEST_RESUME_FROM`**（取 cwd 里最新 `.pt/.ckpt/.pth`）——崩溃/修复重跑从断点续，不再从零
- **翻页升级**：翻页时**先把旧会话导出为可搜索 markdown**（`archive/flip-*.md`，fzstd 解压 + 工具输出修剪，89MB → ~10MB）再归档——AI 有了"冷存储"，`grep` 即可查历史细节；仪表盘内也能一键翻页
- **通知可靠性**：推送 3 次退避重试 + 失败落盘队列（每 2 分钟自动补发）+ 每步独立 try/catch——通知不再静默丢失；配套通知端为 owner 通知开专用直发通道，不被长回复挤占
- **任务线排序**：progress.md 与 `/api/status` 统一按"已完成（完成时间正序）→ 运行中 → 异常终态 → 待办（plan 声明序 = 优先级）"分组；查询即刷新

## v0.3 新增

- **孤儿再认领（crash survival）**：子进程 stdout 改为文件句柄直挂（非管道）——quest 崩溃时训练进程**继续跑、继续写日志**；quest 重启后按账本 PID + 命令行指纹找回存活作业，重新接管（超时护栏按原起点续算、watch 照挂、人工终止可用）。拿不到退出码时走关键词/产物证据判定
- **quest_run 门禁**：解释器跑工作区内脚本的命令直通；删除/下载/系统类、工作区外路径、`-c` 内联代码 → 白天挂起推送 owner 等确认（30 分钟超时作废，`/q确认` `/q拒绝`）；夜间窗口（默认 23:00–08:00）AI 带 reason 可自批执行——每晚额度上限 + 每条 QQ 留痕 + 账本审计。`runGate.enabled=false` 可整体关闭
- **日志封顶**：节点 stdout 日志默认 256MB 上限（`max_log_mb` 可调），周期巡检超限截断——verbose 训练不再吃满磁盘；判定/总结/修复全部改尾部读取
- **产物图直推**：成功节点自动把 cwd 里运行窗口内新产出的 png/jpg（≤2 张，`push_images` 可调）经通知端 base64 直发 IM
- **翻篇（flip）**：`/api/flip` + `/q翻页`——归档卡死工作区的全部会话、开新会话并注入 research-state.md 恢复提示；前台失联时的远程逃生通道
- **通知前缀**：所有 IM 通知带 `[任务线标题]` 前缀，多实验并行可分辨来源
- **健壮性**：GBK（Windows cmd 默认编码）日志自动探测解码（中文"训练完成"关键词判定修复）；快任务产物时间戳自竞争修复；运行实例进程树（runs）与 progress.md 实时快照

## v0.2 新增

- **硬指标提取**：正则从日志抠逐轮 loss → 自动算斜率 / 平台检测 → 账本里的零幻觉数字层
- **`when:` 条件分支**：`when: train-a.metrics.loss_slope_10ep < -0.05` 趋势门控——a 好跑 b、不好跑 c（斜率/平台运算符支持"看变化程度"的分支）
- **watch 盯梢**：`watch_rules: if=NaN; confirm=2; action=kill`——运行中定时 tail（默认盯 quest 捕获的 stdout）；默认只警告，NaN/OOM 类可配 kill；连续 confirm 次命中才动手
- **quest_cancel 人工终止**：`/api/cancel` + `quest_cancel` 工具——cancelled 独立终态，不触发自动修复（绝不续杯）、不派 worker
- **research-state.md 自动追加**：任务线收尾自动写研究状态文件到工作区——下次开口时主对话已知道一切，零注入零膨胀
- **启动对账**：quest 重启后把孤儿作业标记 cancelled——不再有"幽灵 running"卡住调度
