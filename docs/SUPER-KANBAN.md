# Quest × DSH Super Kanban

Export a single Quest node to an existing DSH task. This is a manual, local snapshot. The board reads it on refresh and still requires human acceptance. The exporter runs locally without a running Quest server or API token. Tested against [DSH Super Kanban's v1 reader](https://github.com/topmindspace/dsh-super-kanban/blob/576edb662840e9ece47903ab917c95e0e610004d/docs/JOB-RECEIPTS.md) in the 0.13.0 source tree. The feature is off by default and requires a DSH build that includes job receipts. MiniMax Code does not read the file.

## Try it safely · 先用模拟数据试跑

```sh
npx -y dsh-quest-service@0.14.3 kanban-export --demo
```

The [sample](../examples/06-super-kanban/demo.mjs) uses a disposable directory with a synthetic card and ledger. It prints the four states and the final v1 snapshot, without accessing the real board. No DSH installation is needed for the demo.

预期输出为 `planned → failed → running → passed`。第一次命令退出码为 0，但没有通过验收。重跑时，第一轮迟到的成功回执不会覆盖第二轮的运行状态。示例只使用临时目录，无需安装看板。

## 导出一个节点

1. 在运行 DSH 的机器上打开 Super Kanban。在「看板设置 → 任务更新方式 → 后台作业」开启任务回执。若没有该选项，请确认当前版本含有 [#37](https://github.com/topmindspace/dsh-super-kanban/issues/37) 的实现。
2. 打开已关联 DSH 主会话的任务，选「更多任务操作 → 复制作业关联信息」。把 JSON 原样存到只有自己可读的本地文件。示例用主目录下的 `card.json`。其中含卡片和会话标识，请勿提交到仓库或公开粘贴。
3. 指向所选 Quest 工作区的 `ledger.jsonl`，提供原始节点 ID 和用于看板展示的短别名。在 DSH 所在设备运行。示例中的 `WORKSPACE_KEY` 和 `test-suite` 需换成本机名称。

```powershell
npx -y dsh-quest-service@0.14.3 kanban-export --ledger "$HOME/.dsh/quests/WORKSPACE_KEY/ledger.jsonl" --link "$HOME/card.json" --node test-suite --as tests
```

4. 重新打开卡片或点击「刷新回执」。每次重跑开始和完成后再次执行导出命令。看板刷新只会重读文件，未重新导出时仍然显示上次快照。工作区更换或主会话变化后，重新核对账本和卡片。

## Quick start

On the DSH host, enable **Board settings → How tasks update → Background jobs**. Choose **More task actions → Copy job link details** on the linked card. Save the JSON privately as `~/card.json`. Run the command above with your ledger path, exact Quest node ID and a short display alias. For an offline source checkout, replace `npx -y dsh-quest-service@0.14.3 kanban-export` with `node bin/quest-kanban.mjs`. Re-export at each dispatch and after completion, then choose **Refresh receipts**. This command never dispatches, retries or accepts a task.

| Quest evidence | Board |
|---|---|
| Plan declaration, ready | planned · 待派发 |
| Dispatch, no matching terminal result yet | running · 运行中 |
| Completed with an OK verdict and, for Codex workers, passed verification | passed · 检查已通过 |
| Failed check, preflight failure, timeout | failed · 检查未通过 |
| Report only, pending parent acceptance, cancelled, frozen, skipped or conflicting evidence | unknown · 未知 |

An exit code alone cannot pass a check. The exporter follows dispatch IDs, ignores late results from earlier runs, and rejects an older snapshot. Use a current Quest ledger with job IDs on terminal events. A legacy result without a matching ID cannot verify a run.

## Local files and limits

- The input must contain exactly `taskId`, `taskCreatedAt` and `sessionId` from the card. Use an alias of 1–48 ASCII letters, digits, underscores or hyphens, starting with a letter or digit. Use a separate alias per source node on the same card. Avoid sensitive names.
- The existing board storage directory is `$DSH_HOME/storages/super-kanban` or `~/.dsh/storages/super-kanban` when unset. Use an absolute DSH_HOME. Keep this directory private to your account. Windows files inherit the directory ACL.
- Only `job-receipts.json` persists. It contains the three local identifiers, node alias, opaque run ID, UTC timestamps and status. The command reads the selected ledger but never exports commands, file paths, logs or full ledger entries. It leaves `state.json` alone. One current snapshot per node, up to 256 nodes and 256 KiB total.
- The writer locks before reading and atomically replaces the snapshot. Coordinate with other exporters and retry if locked. After an interrupted write, remove a leftover `job-receipts.json.lock` only after confirming no writer is active. A failed export keeps the previous snapshot. Disabling the board feature does not delete the local file.
- Run `node --test tests/kanban-receipts.mjs` for isolated tests using synthetic identifiers.
