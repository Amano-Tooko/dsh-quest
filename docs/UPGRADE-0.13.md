# Quest 0.12.2 → 0.13.0

## 中文

全新安装可跳过迁移。升级前先确认实际服务数据目录和监听端口，暂停派单、自动任务以及读取通知的客户端，等所有任务结束。备份整个数据目录，妥善保管其中的令牌。不要让两个实例同时写同一目录。

**0.12.2 的普通 quest_status 未读队列只存在内存中。** 如果还有未读通知，请在旧服务仍在线时运行下面的工具。若已读完可直接停服。工具使用旧版的只读 peek 接口，最多保留旧队列中的 50 条消息。它不会代替 Codex 的持久回执机制。

以下 PowerShell 命令假设默认目录和端口。在空目录执行。**必须先确认这个端口由自己的旧服务占用**，旧版 API 需要使用目录中的令牌认证，且没有新版的签名握手。工具只接受显式指定的本地可信端口，拒绝重定向。

```powershell
npm install --prefix ./quest-upgrade dsh-quest-service@0.13.0
node ./quest-upgrade/node_modules/dsh-quest-service/install/preserve-inbox.mjs "$HOME\.dsh\quests" --trusted-port 3110
```

显示 Preserved 后立即正常停止旧服务。在迁移和停服之间收发的消息可能遗漏或重复。若工具提示仍有任务、已有快照或权限不足，先保持旧服务运行并核对原因，不要覆盖快照。旧服务可能在 peek 查询时刷新 progress.md。已停服的 0.12.2 无法从账本可靠推断哪些通知已读。

使用全局 npm 安装的用户执行 `npm install -g dsh-quest-service@0.13.0`。源码安装用户在独立目录检出 v0.13.0 后运行 `npm ci`。按原有启动方式指定原数据目录，重启 MCP 客户端，核对计划、任务结果和未读数。如使用托盘，请下载对应版本。工作台查询不消费未读通知。

回滚前先处理新版本的未读消息，等待空闲，退出托盘并停服。全局安装执行 `npm install -g dsh-quest-service@0.12.2`，源码安装切回旧目录。保留升级后的数据另作备份，旧版无法读取 .status-inbox-v1.json。不要用旧备份直接覆盖新增任务。

## English

Skip migration on a clean install. Pause submissions, automation and receipt consumers. Wait for jobs to finish, verify your service home and local listener, and back up the entire home securely. Never run two writers on one home.

The 0.12.2 quest_status unread queue lives only in memory. If you still need unread messages, run the PowerShell example above in an empty directory **before stopping the old service**. Adjust both paths and the port. Verify the old listener yourself first. The legacy API uses the home token and lacks signed discovery. The tool rejects redirects, checks the old version, peeks twice without consuming messages and refuses to overwrite an existing snapshot. Legacy queries may refresh progress.md. The old queue holds up to 50 entries. Codex delivery storage is separate.

Stop the old service immediately after Preserved. Activity between the snapshot and shutdown could be missed or replayed. If the tool fails, keep the old service running and investigate. Once the old process exits, the ledger alone cannot recover read status.

For global installs use `npm install -g dsh-quest-service@0.13.0`. For source installs use a separate v0.13.0 checkout with `npm ci`. Start with the original home, restart MCP clients and verify tasks, results and inbox counts. To roll back, read pending messages, wait for idle, exit the tray, stop the service and reinstall 0.12.2 or return to the old checkout. Keep both backups. The old version ignores the new mailbox file. Do not overwrite new work.
