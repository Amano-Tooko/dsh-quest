---
name: quest
description: 用户提到 Quest、需要跨会话继续长任务、批量训练或仿真、按依赖执行实验并验收产物时使用。通过 quest MCP 派单、取回判定、定位失败。普通短命令直接用终端。
---

# 在 Codex 中使用 Quest

1. 新连接先调用 `quest_capabilities`，确认服务支持的功能。缺少工具时说明安装或重新连接步骤。所有调用显式传同一工作区绝对路径 `ws`，不要依赖最近活跃工作区。需要恢复任务时先用已有节点 ID 查询，未知 ID 再用 `quest_status`。核对已在跑的任务，避免重复提交。
2. 单条命令用 `quest_run`，提供真实的 `cwd`、命令、标题、预计分钟数、可验证的 `success`（例如日志中的 "TRAIN_OK"）和产物路径。使用自动署名。若工具描述没有 Codex 自动署名提示且未配置 QUEST_CLIENT，传 `by: "codex:local"`。不要用 DSH 会话 ID 或 API 密钥作署名。只有获得授权才开自动修复。
3. 有依赖时先检查现有计划。`quest_plan` 会替换当前计划，保留未完成节点，遇 409 先核对冲突。按工具说明用 `---node: id---`、`after`、`success` 描述节点。派发前检查哪些已自动启动。手动派发用 `quest_dispatch`。
4. 服务支持 requestId 时，`quest_run` 和 `quest_dispatch` 在提交前生成并保存唯一 `requestId`（推荐 UUID）。响应丢失用原键、原工作区和原参数取回回执。request-uncertain 或冲突时先核对账本，禁止换键自动重试。用户主动重跑才换新键。记录并向用户提供 `ws`、`nodeId` 和验收条件。遇 pending-confirm 保留 gateId，说明等待审批，禁止绕过门禁。
5. 保存派发返回的 jobId，单节点等待和取消时传入它。出现 job-changed 说明节点已重派，先核实新运行的归属，禁止取消新任务或把新结果当作旧结果。`quest_wait({ws, node, jobId, seconds: 0})` 读取快照，短等可设 1–25 秒。waitExpired 只表示本次等待结束。能并行做其他工作时先推进其他工作。若用户要求持续监控，按合理间隔等待并复查。不要承诺自动唤醒。旧服务缺少接口时用 `quest_status` 和 `quest_log`，提醒升级。
6. 检查 status、verdict、exitCode 和实际产物。失败时读取 `quest_log` 尾部，报告证据和下一步。冻结、跳过、待审批及仍在修复均不能报成功。跨会话交接保留工作区路径和节点 ID。

`quest_register_main`、`quest_spawn`、`quest_tell`、`quest_flip` 与定向通知面向 DSH，不用于创建或唤醒 Codex 线程。仅登记外部任务时用 `quest_track` 并传 source=codex，收尾时用原 taskId 更新。
