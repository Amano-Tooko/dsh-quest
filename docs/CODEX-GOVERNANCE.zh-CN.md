# Codex 岗位与本机审批

默认关闭。升级 Quest 服务与 MCP 桥后重新连接，检查 `quest_capabilities` 的 `capabilities.codexGovernance` 和 `threadBound`。两者为 true 表示支持。用 `quest_codex_role({ws})` 查看本工作区是否已启用。查询和申请都不会启用门禁。

## 在 V2 控制台管理

用本机 `http://127.0.0.1:3110/dashboard-v2` 打开「岗位与审批」，端口随服务配置调整。服务的 `capabilities.codexDashboard` 为 true 时支持此页面。旧服务只能显示版本提示。普通 Quest 令牌可查看岗位和申请摘要，不授予审批权。DSH 岗位在此处只读，原有门禁入口不变。

1. 在目标 Codex 对话中申请岗位。首次登记也可在创建计划前完成。若工作区尚未出现，点击刷新状态，核对工作区绝对路径。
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
2. 用户在运行 Quest 的计算机上，使用相同的 QUEST_HOME，在仓库根目录执行下面的 list。核对工作区、发起线程、申请岗位和 previousMain 后再批准。不要委托申请者代批。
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

- **用户**只确认主对话登记、换届和检测到的删除。以 `codexDeletionApproval` 为准，0.12.0 仍按旧规则审核命令。涉及研究方向、重大预算、撤回论文结论或对外发布时，主对话还应主动向用户说明建议，这些语义依赖行为规则。
- **主对话**可直接提交工作目录内常规脚本，例如 `python simulate.py --case A`、`node test.js`。计划逐节点检查，回填后重新记录内容摘要。显式派发与 Quick 仍需 requestId。子对话交接用 `quest_spawn`，写入上限由服务配置决定，审核、调研、助理始终只读。
- **常驻子对话**先调用 `quest_codex_role({ws,requestRole:"worker"})`。主对话用 `quest_status` 查看 pendingDelegations 数量，再用 `quest_codex_role({ws})` 查看 delegations。核对 actor、op 与 body 后传 `{ws,gateId,decision:"approve"}` 或 `{ws,gateId,decision:"reject"}`。撤销用 `{ws,revokeThread}`。门禁不会自动唤醒主对话，主对话需主动查询。
- 施工与修复按岗位授权直接单发。检测到删除时返回 `refer-risk-to-main`，由主对话向用户申请。旧服务返回 `codex-delegation-pending` 时仍交主对话办理。
- 计划按节点 ID 比较。丢弃未完成节点需先处理 409 冲突，确认确实应移除后再带 force 提交。支持 `codexCompletedArchive` 时，主对话移出 completed 节点自动存档，存档失败保留旧计划。移出运行中节点即使 force 也拒绝。其他非 completed 节点强制移出触发用户审批，旧服务可能仍对已完成节点要求审批。单独使用 force、切换计划来源、Python 虚拟环境参数及普通内联命令不触发审批。禁止跨端派工、自动修复和修改 DSH 登记。
- 收到 `codex-approval-pending` 后按上面的方法批准 gateId，再用原参数重试。申请从创建起有效 30 分钟。修改命令或判据须重新申请。同一 requestId 重试已受理操作时取回原回执。计划提交若丢失响应先查状态。
- `quest_spawn` 显式指定 target=codex。role 默认为 worker，每次交接独立注入人设并记录工人线程，不自动授予常驻岗位。默认只读。仅 worker、fixer 可使用 workspace-write，还需服务配置允许写入。一次性审核工人的报告与登记审核员的签署意见分开。
- 删除检测只识别命令文本中的常见删除操作和计划节点移除，无法判断脚本内部、间接调用或任意代码的实际效果。已批准的计划可以按原内容调度和重派。
- 人设用于指导行为。门禁约束新版 Codex MCP 发往 Quest 的请求，依赖本机可信客户端和线程元数据。同一系统用户的终端、直接 HTTP、旧客户端、共享令牌和授权文件不提供强隔离。审批绑定请求参数，不能保证脚本内容不变或限制命令访问范围。需要强隔离时应另外限制系统账户、文件权限和凭据。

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
