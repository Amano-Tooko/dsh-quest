# Codex 岗位与本机审批

按任务授予写权限默认关闭。升级 Quest 服务与 MCP 桥后重新连接，检查 `quest_capabilities` 的 `capabilities.codexGovernance` 和 `threadBound`。两者为 true 表示支持。用 `quest_codex_role({ws})` 查看本工作区是否已启用。仅查询不会登记岗位。服务支持 `codexFirstMain` 时，可核实的本地顶层用户线程首次提交 Plan、Quick、派发、启动 Codex 子任务或显式申请 main 时，可在全新工作区自动登记并启用治理。服务核对本机会话元数据和工作区根目录。已有审批记录、受管目录嵌套、换届或无法核实时，不自动登记。

## 在 V2 控制台管理

用本机 `http://127.0.0.1:3110/dashboard-v2` 打开「岗位与审批」，端口随服务配置调整。服务的 `capabilities.codexDashboard` 为 true 时支持此页面。旧服务只能显示版本提示。普通 Quest 令牌可查看岗位和申请摘要，不授予审批权。DSH 岗位在此处只读，原有门禁入口不变。

1. 在目标 Codex 对话中申请岗位。已自动登记时无需审批。仅在返回待审批申请时继续以下操作。若工作区尚未出现，点击刷新状态，核对工作区绝对路径。
2. 由用户在运行 Quest 的电脑上使用同一 QUEST_HOME，首次为该工作区生成独立审批密钥。命令会输出密钥，请私下保存，不要发给任何模型。再次执行可轮换密钥。
3. 通过本机页面输入密钥解锁。查看申请线程、完整命令、判据与审批范围，点击批准或拒绝。批准岗位立即生效，命令需由原线程用原参数重试。审批页每 12 秒刷新申请，切换工作区、刷新浏览器或点击锁定后需重新解锁。
4. 选择「撤销岗位」取消指定线程身份。「关闭治理」恢复兼容模式。「任务归属与审核」展示当前节点最近一次运行的机器判定及最新审核意见。历史意见仍在事件账本内。

下面两条命令分别用于生成密钥、撤销该工作区的控制台密钥。撤销密钥不会停用治理或影响 CLI 审批。

```powershell
node bin/dsh-quest-mcp.mjs codex-owner dashboard-key "C:\work\demo"
node bin/dsh-quest-mcp.mjs codex-owner lock-dashboard "C:\work\demo"
```

密钥只在页面内存中使用，服务保存摘要。只有本机同源控制台可提交审批。仍需信任本机系统用户及有权执行本机命令的程序。

## 使用命令行启用

1. 在目标 Codex 线程调用 `quest_codex_role({ws, requestRole:"main"})`。ws 为现有工作区的绝对路径。
2. 如果已返回 `autoRegistered: true`，到此即可。收到待审批申请时，用户在运行 Quest 的计算机上，使用相同的 QUEST_HOME，在仓库根目录执行下面的 list。核对工作区、发起线程、申请岗位和 previousMain 后再批准。不要委托申请者代批。
3. 首次批准 main 后立即生效。支持 codexDelegation 时，其他线程的岗位申请由主对话处理。每个工作区只有一位 Codex 主对话。替换主对话会撤销原主对话、子岗位和所有未使用的审批，不会自动转移既有任务或回执。

```powershell
node bin/dsh-quest-mcp.mjs codex-owner list "C:\work\demo"
node bin/dsh-quest-mcp.mjs codex-owner approve "C:\work\demo" <gateId>
```

将尖括号及其内容替换为实际 ID。安装后可将 `node bin/dsh-quest-mcp.mjs` 换为 `dsh-quest-mcp`。list 只展示当前登记和未结束的申请，可能包含原始命令和交接信息，请勿公开。

## 工作区启用后的权限

所有已登记岗位可查状态、节点、日志和工作区文件。线程回执仍按原路由查询。已登记线程访问其他项目需要在相应项目登记。DSH 的主对话、岗位、QQ 和收敛设置独立，计划和运行账本仍共享。

| 岗位 | 额外权限 |
|---|---|
| main | 直接安排日常计划、回填、单发与探针，审批子岗位。派发自己已登记且内容未变的计划，按准确 jobId 取消自己的任务。可派独立 Codex 工人 |
| worker、fixer | 登记后可直接单发，分别负责实现与修复，删除交主对话申请 |
| reviewer | 用 `quest_codex_review` 提交他人已结束且未修复中的任务意见。必须提供 node、jobId、opinion 和 evidence。可选 pass、changes、uncertain。意见留在账本中，`quest_wait` 返回最新意见，机器判定保持原样 |
| researcher、main-assistant | 只读调研或汇总进度 |

### 分级授权

服务和 MCP 桥都需支持分级授权，检查 `quest_capabilities` 的 `capabilities.codexDelegation` 以及 `quest_codex_role` 的参数列表。旧版 0.11.0 使用逐项审批。升级后已有主对话按新规则管理子岗位，未启用治理的工作区维持原流程。

- **用户**确认未自动完成的主对话登记、换届和检测到的删除。以 `codexDeletionApproval` 为准，0.12.0 仍按旧规则审核命令。涉及研究方向、重大预算、撤回论文结论或对外发布时，主对话还应主动向用户说明建议，这些语义依赖行为规则。
- **主对话**可直接提交工作目录内常规脚本，例如 `python simulate.py --case A`、`node test.js`。计划逐节点检查，回填后重新记录内容摘要。显式派发与 Quick 仍需 requestId。子对话交接用 `quest_spawn`，写入上限由服务配置决定，审核、调研、助理始终只读。
- **常驻子对话**先调用 `quest_codex_role({ws,requestRole:"worker"})`。主对话用 `quest_status` 查看 pendingDelegations 数量，再用 `quest_codex_role({ws})` 查看 delegations。核对 actor、op 与 body 后传 `{ws,gateId,decision:"approve"}` 或 `{ws,gateId,decision:"reject"}`。撤销用 `{ws,revokeThread}`。门禁不会自动唤醒主对话，主对话需主动查询。
- 施工与修复按岗位授权直接单发。检测到删除时返回 `refer-risk-to-main`，由主对话向用户申请。旧服务返回 `codex-delegation-pending` 时仍交主对话办理。
- 计划按节点 ID 比较。丢弃未完成节点需先处理 409 冲突，确认确实应移除后再带 force 提交。支持 `codexCompletedArchive` 时，主对话移出 completed 节点自动存档，存档失败保留旧计划。移出运行中节点即使 force 也拒绝。其他非 completed 节点强制移出触发用户审批，旧服务可能仍对已完成节点要求审批。单独使用 force、切换计划来源、Python 虚拟环境参数及普通内联命令不触发审批。禁止跨端派工、自动修复和修改 DSH 登记。
- 收到 `codex-approval-pending` 后按上面的方法批准 gateId，再用原参数重试。申请从创建起有效 30 分钟。修改命令或判据须重新申请。同一 requestId 重试已受理操作时取回原回执。计划提交若丢失响应先查状态。
- `quest_spawn` 显式指定 target=codex。role 默认为 worker，每次交接独立注入人设并记录工人线程，不自动授予常驻岗位。默认只读。仅 worker、fixer 可由主对话按任务授权写入。一次性审核工人的报告与登记审核员的签署意见分开。
- 删除检测只识别命令文本中的常见删除操作和计划节点移除，无法判断脚本内部、间接调用或任意代码的实际效果。已批准的计划可以按原内容调度和重派。
- 人设用于指导行为。门禁约束新版 Codex MCP 发往 Quest 的请求，依赖本机可信客户端和线程元数据。同一系统用户的终端、直接 HTTP、旧客户端、共享令牌和授权文件不提供强隔离。审批绑定请求参数，不能保证脚本内容不变或限制命令访问范围。需要强隔离时应另外限制系统账户、文件权限和凭据。

## 常驻审核员如何入组

一次性 `quest_spawn({target:"codex",role:"reviewer",…})` 只产生任务和报告，结束后不会出现待审岗位。常驻审核员需要自己的独立 Codex 对话。以下 `ws` 都指同一工作区的绝对根路径。

1. 每位成员在自己的对话调用 `quest_capabilities({})` 和 `quest_codex_role({ws})`。核对 `threadBound=true`、已启用治理、主对话正确、本人 `actor` 独立。已有岗位或在途申请时先核对，切勿代填线程身份。
2. 未登记的成员本人调用 `quest_codex_role({ws,requestRole:"reviewer"})`，把 `actor`、`gateId` 和拟加入的组报给主对话。只有主对话能看到全部 `delegations`。申请有效期 30 分钟。
3. 主对话在 `quest_codex_role({ws})` 返回的 `delegations` 中核对申请编号、申请者、`op="role"`、`body.role="reviewer"`。确认后调用 `quest_codex_role({ws,gateId,decision:"approve"})`，重新查询，确认 `children[actor]` 为 `reviewer`。
4. 主对话调用 `quest_team({ws,action:"list"})`，选择对应活动组，再调用 `quest_team({ws,action:"assign",teamId,threadId:actor})`。主对话复核成员列表，成员复核自己的 `role` 与 `teams`。分组不增加权限。

## 诊断 Windows 只读命令审批失败

`cli-approval-failed` 发生在 Codex CLI 执行命令时。批准 Quest 岗位无法解决这类错误。外层进程退出 0 也不能证明内部命令已运行。先核对服务配置 `codexWorker.command` 的可执行文件和版本，终端 PATH 可能指向另一份 CLI。

在空的临时目录使用服务指定的 CLI 做离线对照。把下例的 `codex` 替换为实际可执行文件。保留托管策略，两个测试均使用只读权限。只有设备和组织策略允许 MXC 时才做第二项。

```powershell
codex --version
codex sandbox --include-managed-config --permission-profile ':read-only' -- cmd.exe /d /c echo READ_CHECK
$LASTEXITCODE
codex -c windows.sandbox=mxc sandbox --include-managed-config --permission-profile ':read-only' -- cmd.exe /d /c echo READ_CHECK
$LASTEXITCODE
```

如果默认测试失败、第二项输出 `READ_CHECK` 且退出码为 0，请先在隔离实例复测只读文件读取和写入拒绝。经管理员确认后，在支持此选项的 Quest 服务的 `quest-config.json` 内，将 `"readOnlyWindowsSandbox": "mxc"` 合并到已有的 `codexWorker` 对象，保留其他字段。服务读取新配置后，仅新启动的 Windows 只读 CLI 工人使用该后端。保持 `--ignore-user-config` 和 `--sandbox read-only`，不改变命令审批策略，不自动重试。

默认不指定后端。已设置命令前缀参数时不要叠加此选项。此组合和未知选项值会在启动前返回 `invalid-codex-command`。如果设备不支持、策略禁止或 CLI 仍然报错，请保留失败结果并联系管理员，勿降低权限限制。撤销时移除此字段并重新加载原配置。MXC 在本机回环访问和子进程生命周期方面有兼容性限制，详见 [Codex Windows 沙箱说明](https://learn.chatgpt.com/docs/windows/windows-sandbox)。

## 按任务授权

服务端在现有 `quest-config.json` 的 `codexWorker` 对象内合并 `"allowScopedWrite": true`。保留原有命令和其他配置。默认关闭。升级服务和 MCP 桥后，用 `quest_capabilities` 确认 `codexScopedWrite` 和 `codexWorkerVerification` 均为 true。旧服务不支持时，新桥会拒绝派单。无需修改 DSH 配置。

主对话在用户已授权的工作内决定谁做什么。可以只派一个修复工人，也可以把不同文件分给多个工人，按需另派只读审核。下例中的 ws 和 requestId 需要替换。目录末尾保留斜杠。

```json
{
  "target": "codex",
  "ws": "<工作区绝对路径>",
  "requestId": "<本次交接的唯一编号>",
  "role": "fixer",
  "title": "修复空列表显示",
  "handoff": "仅修改空列表文案，提供修改依据。主对话负责运行集成测试。",
  "sandbox": "scoped-write",
  "writePaths": ["src/list.js", "tests/list/"],
  "verification": "parent",
  "deadline_minutes": 15,
  "receipt": "queue"
}
```

### 由谁验收

`scoped-write` 必须明确给出 `verification`。缺失时返回 `grant-verification-required`，尚未启动工人。自然语言交接不能替代机器可核对的验收约定。

- 主对话需要工人跑测试时，使用 `"verification":{"checks":[{"command":"node --test tests/list/view.mjs"}]}`。可指定 1–8 条不同命令。工人须在最终副本内实际修改、运行这些命令，交回空 `edits`。Quest 不代替工人执行命令。仅当所需检查均有 CLI 终态记录、各自最后一次结果符合预期且副本内容一致时，才允许写回并返回 `verdict=ok`、`codexWorker.verification.state=passed`。改动待应用的补丁无法证明通过了副本上的测试。
- 默认预期退出码为 0。对于预期无匹配的探测，可声明 `{"command":"rg --fixed-strings TODO src","expectedExit":1}`。未解决的其他命令失败同样阻止交付。修复后原样重新执行同一检查可更新结果。多项检查之间改过文件时，请对最终版全部重测。命令按原文匹配，支持常见单层 Shell 包装。避免别名、复合命令、重定向和依赖工作目录切换的命令。输出文件和配置可能改变副本内容，临时文件须妥善清理。
- 主对话自行复测时选上例的 `"verification":"parent"`。允许在没有工人必测项时交付已核对的文件，返回 `status=completed`、`verdict=delivered`、`codexWorker.verification.state=pending-parent`。完成只表示交付完成。主对话应另外运行验收，不能据此放行下游。回执会携带 `verdict` 和 `verificationState`。自动化必须核对这两个字段及原 jobId。
- 只读岗位可以提供检查清单。未声明检查时，报告的状态为 `report-only`。所需命令失败、证明缺失或仍有命令未结束时，按失败处理。旧的整区写入模式不支持此验收协议。
- 约定只验证 CLI 记录的命令、退出码及观察到的副本内容，不验证测试本身是否充分。复杂或高风险任务仍需主对话独立核查。不要把凭据放进命令。

### 查看汇总

`quest_status` 的摘要和完整视图都返回 `line.verdictBuckets`。其中 `delivered` 是待主对话验收的交付，`reportOnly` 是只交回报告的任务。两者都算任务完成，均不计入 `ok`，也不参与工作台首次和最终通过率计算。旧账本缺少上述标记时保留原有统计，不能用汇总的 `ok` 反推历史任务跑过必测。自动放行应核对原任务的回执和实际验收证据。

### 文件与权限范围

- 子对话只拿到副本中的选定内容及交接说明。服务不会把原目录传作 CLI 写入根目录。原目录无需 Git，跳过 Git 检查仅针对新建临时副本。CLI 需支持 `--ephemeral`、`--output-schema`。
- 支持 1–16 项相对路径。单文件允许新增，父目录须存在。目录须已存在，包含子目录，修改范围内任一原文件或目录结构并发变化会拒绝交付。上限 192 个目录及文件、单文件 1 MiB、合计 4 MiB，只收 UTF-8 文本。禁止根目录、穿越、链接、保护目录及常见凭据文件。不要向工人授权或发送密钥。
- 工人可在副本里直接改动和测试，交回空 `edits`。也可以保持副本不变，在结构化报告里交回最多 32 项 `{"path":"src/list.js","before":"暂无条目","after":"暂无任务"}`。按顺序匹配唯一原文，只有新文件和空文件可用空原文。报告含补丁最多 32000 字符。两种方式不能混用。必需测试无法执行时报告受阻。审批失败、空交付、删除、清空已有非空文件、越界和无证据报告均不写回。
- 用 `quest_wait` 核对原 nodeId 和 jobId。成功时 `codexWorker.writePaths` 是授权范围，`filesChanged` 是实际交付路径，`method` 为 `copy` 或 `patch`。主对话再审查差异和测试结果。一次性交付不授予常驻岗位。审核、调研和助理不能获得写入权限。
- 用 `quest_cancel` 传原 node、jobId、ws 和原因撤销运行中的任务。调整分工要先确认旧任务终态，按新范围创建新 requestId。取消不撤销已经完成的写入。同一 requestId 仅用于原参数重试。主对话换届或关闭授权并重新加载配置，可阻止旧任务写回。关停全部写入时同时关闭旧的 `allowWrite`。
- `grant-conflict` 表示原件变化，`grant-anchor-mismatch` 表示原文缺失或不唯一，`grant-revoked` 表示工作区或权限检查未通过。先核实文件和岗位。不要扩大权限自动重派。多文件交付失败会尝试恢复已写文件。进程崩溃、断电或 `grant-rollback-incomplete` 时需人工复核。建议使用版本控制。
- 这些约束适用于 Quest 的本次文件交付。临时目录与 CLI 沙箱不能代替独立系统账户，也无法防御恶意本机进程或限制同一账户的所有读取行为。只有旧配置单独开启 `allowWrite: true` 时，已登记主对话仍可显式请求 `workspace-write`，该模式直接作用于原目录，缺少本节的副本和冲突保护。开启 `allowScopedWrite` 会禁用该模式。

## 拒绝、撤销、回退

```powershell
node bin/dsh-quest-mcp.mjs codex-owner reject "C:\work\demo" <gateId>
node bin/dsh-quest-mcp.mjs codex-owner revoke "C:\work\demo" <threadId>
node bin/dsh-quest-mcp.mjs codex-owner disable "C:\work\demo"
```

revoke 撤销指定身份，撤销主对话时同时撤销子岗位，仍保持门禁。disable 清空该工作区的 Codex 岗位并使未用审批失效，恢复兼容模式。两者都不会停止已经启动的任务或清空计划。登记保存在 QUEST_HOME 下的 codex-governance.json。

## 动态工作组

检查服务返回的 `capabilities.codexTeams` 和 MCP 的 `quest_team`。启用治理后，主对话按任务需要管理工作组，默认空列表。Quick、Plan 和一次性交接无需建组。以下调用均传同一个工作区绝对路径 ws。

| action | 参数与行为 |
|---|---|
| list | 主对话可见全部记录，子线程只见所属活跃组和自己的分工 |
| create | name、purpose 自定，返回 team.id、memory、output |
| assign | teamId、threadId、可选 persona。仅限本工作区已登记子岗位，可加入多个组。再次分配会覆盖该组专业人设 |
| update | teamId 和新的 name 或 purpose。改名保持路径不变 |
| remove | teamId、threadId。移出本组，保留原岗位 |
| merge | teamId 并入 targetId，重复成员保留目标组人设，原组封存 |
| archive | teamId 封存，保留成员快照、记忆和产物 |

首次创建才初始化 `.quest/groups/<UUID>/memory.md` 和 `out/`。合并不移动文件，主对话按需整理旧组结论。组籍随工作区治理记录保存，撤销或变更子岗位会清除该线程的活跃组籍，主对话换届或关闭治理会清空活跃组成员。控制台解锁后可查看活跃组。
分组不变更岗位权限、命令审批或文件系统权限。移出、合并和封存不取消已启动的任务。DSH 的团队文件独立保留，不自动导入。
