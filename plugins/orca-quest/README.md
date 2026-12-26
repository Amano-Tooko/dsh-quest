# Quest for Orca

[English](#connect-quest) · [简体中文](#接入-quest)

Run a job in the background, then check whether it delivered the expected result. The agent uses Quest through MCP. The sidebar shows **sample data** until you import a sanitized snapshot.

![A sample Quest task fails its output check despite exiting with code zero.](cover.png)

## Install in Orca

Search **Settings → Plugins** for `amano-tooko.quest`. You can also install directly from the project catalog. In **Catalog sources**, add `https://github.com/Amano-Tooko/dsh-quest.git` with ref `main`, then find **Quest** in Plugins.

With the Orca desktop app running, the equivalent CLI steps are below. Review each prompt and rerun that command with its own approval flag if you agree.

```sh
orca plugin catalog add Amano-Tooko/dsh-quest
orca plugin install amano-tooko.quest
```

Adding a catalog makes it a source for future updates. Use only sources you trust.

## Connect Quest

1. Use Orca **1.4.276+** and Node.js **20+** with npm on the host where your agent runs. Review the plugin permissions before enabling it. The first launch may download the pinned npm package.
2. Open **Settings → MCP servers → From plugins**. Enable `quest` only for the agents and trusted workspaces you want. If you already configured Quest manually, keep **one** connection active. Orca may give a duplicate a name like `quest-2`. It does not merge them.
3. Ask the agent to call `quest_capabilities({})` and report `bridgeVersion`, `serviceVersion` and `threadBound`. The plugin starts `npx -y dsh-quest-service@0.14.1` over stdio. The bridge may reuse an existing service or start a local one. Check the two versions independently. The plugin does not upgrade an existing service.

The panel uses no host capabilities, background worker, network connection or persistent storage. Enabling the **MCP server** separately gives the selected agents real tools that can run commands and change files. Review proposed actions. Disabling the plugin removes its contribution from Orca. An independent Quest service and its jobs can keep running.

## Try a failed check and recover

Use an empty scratch workspace. Save the following as `check.cjs`.

```js
console.log("NO_ARTIFACT")
```

Ask the agent to do the following after you approve the run.

> Call quest_run once in this scratch directory. Set ws and cwd to its absolute path, command to node check.cjs, success to the quoted marker "RESULT_OK" (include the quotes in the value), auto_fix to false and receipt to pull. Use a fresh requestId. Save nodeId and jobId. Call quest_wait with the same ws, node set to nodeId, the original jobId and seconds=15. If the wait expires, wait again on the same job. Do not submit it again.

The first run exits 0 but misses its marker. Expect `failed / suspect`. Change the line to `console.log("RESULT_OK")`. Approve a **new** run with a new requestId and the same check. Expect `completed / ok`. If a request loses its reply, check the original request before retrying. Stop on approval errors or `job-changed`. Never assume thread binding, a main role or an automatic wake-up.

## Inspect a snapshot

In **Quest → Quick start**, select the prompt and copy it to the agent that knows the runs. Review the returned JSON, remove identifying information and paste it into **Import**. Only use unique anonymous labels. Here is an example of the two outcomes above.

```json
[
  {"id":"first","status":"failed","verdict":"suspect","via":"success-claim-failed","exitCode":0},
  {"id":"fixed","status":"completed","verdict":"ok","via":"success-declared（1 项）","exitCode":0}
]
```

- Supply an object or an array of up to 100 objects, at most 64 KiB. Use `id` (1–48 letters, numbers, spaces, hyphens or underscores) and `status`. Optional fields are `verdict`, `via`, `exitCode`, `runSeconds` and `verificationState` from `codexWorker.verification.state`. Keep the exact values described by the panel prompt. Use null for an absent field or an unsupported `via`. Do not paste raw tool replies, logs, paths, access tokens or real identifiers.
- Click a count to filter. Expand a row to inspect its evidence. **Verified** requires a completed, successful exit, an `ok` verdict and either explicit checked claims or `codex-checks` with `passed`. A report, parent-pending delivery or exit code alone stays under **Review**. The panel summarizes supplied data and cannot authenticate a snapshot. Recheck the original job and inspect artifacts before accepting work.
- The snapshot replaces the sample. Import again to refresh. Clearing or reloading it restores the sample. Use **中文** for Chinese. Switching Orca workspaces does not bind a snapshot to a project. Clear it before switching.

## 接入 Quest

在 Orca 的 **设置 → 插件** 中搜索 `amano-tooko.quest`。也可以在插件的 **Catalog sources** 中添加 `https://github.com/Amano-Tooko/dsh-quest.git`，分支选择 `main`。确认来源和权限后再安装。目录会用于后续更新。

Quest 让 Agent 在后台执行任务并核对交付结果。侧栏初始显示**模拟数据**，导入后只显示该次快照。

1. 在运行 Agent 的主机上准备 Orca **1.4.276+**、Node.js **20+** 和 npm。审核插件权限。首次启动可能需要联网下载指定版本。
2. 打开 **设置 → MCP servers → From plugins**，只为受信任的工作区和 Agent 启用 `quest`。已有手工配置时只保留一个连接。同名服务可能显示为 `quest-2`，不会自动合并。
3. 让 Agent 调用 `quest_capabilities({})` 核对 `bridgeVersion`、`serviceVersion` 和 `threadBound`。插件使用 stdio 启动 `npx -y dsh-quest-service@0.14.1`。桥可以复用或启动本机服务，不会自动升级已有服务。

侧栏不申请宿主能力，不联网、不持久保存快照、没有后台工人。**MCP 服务能执行真实命令并修改文件**，请核对执行范围。禁用插件只会移除 Orca 中对应的接入，独立服务及其任务可继续运行。

### 复现一次验收失败与恢复

在空白测试工作区新建 `check.cjs`，写入 `console.log("NO_ARTIFACT")`。确认后把下面的要求发给 Agent。

> 只调用一次 quest_run。ws、cwd 均用当前测试目录绝对路径，command 用 node check.cjs，success 用 "RESULT_OK"（保留引号），auto_fix 为 false，receipt 用 pull，生成新 requestId。保存 nodeId 和 jobId。用原 ws、node=nodeId、原 jobId 和 seconds=15 调用 quest_wait。若等待到期，只查原任务，不重复派单。

第一次退出码为 0，但预期标记缺失，应为 `failed / suspect`。把脚本改为 `console.log("RESULT_OK")`。保留原判据，确认后以新 requestId 重新运行，应为 `completed / ok`。请求丢失先核对原批次。遇到审批失败或 `job-changed` 立即停下。不要假定已绑定线程、已是主对话或会被自动唤醒。

### 查看结果

在侧栏点 **中文 → 快速开始 → 选中提示词**，复制到持有原批次编号的 Agent。检查返回的 JSON，去除个人信息后点 **导入**。格式见[上方双条记录示例](#inspect-a-snapshot)。

- 可导入单条对象或数组，最多 100 条、64 KiB。必填化名 `id` 和 `status`，每次执行使用不同化名，限 1 至 48 个字母、汉字、数字、空格、连字符或下划线。可选字段为 `verdict`、`via`、`exitCode`、`runSeconds` 和从 `codexWorker.verification.state` 提取的 `verificationState`。按面板提示保留可识别的原值，缺失或不支持的来源填 null。不要粘贴完整工具回复、路径、日志、令牌或真实标识。
- 点击统计数可筛选，展开记录查看证据。只有任务已完成、退出码 0、判定为 `ok`，且有明确核实的判据或 `codex-checks` 的 `passed` 记录，才计入**已验收**。仅有报告、待主对话验收或仅正常退出均归入**待核对**。面板不能验证输入真伪，最终请复核原批次和实际产物。
- 快照不会自动刷新，也不跟随工作区切换。重新导入会替换旧数据。切换项目前请清除快照。清除或重载后恢复模拟数据。

[Quest documentation](https://github.com/Amano-Tooko/dsh-quest) · [MIT](LICENSE)
