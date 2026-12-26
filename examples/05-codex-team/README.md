# Two workers and a read-only reviewer

[简体中文](#zh) · [Quest](../../README.md)

What should a greeting show when a visitor enters only spaces? Try handing this small change to two developers and checking their work independently.

## Run locally

Use Node.js 22+ and npm. From the repository root, run the following commands.

```sh
npm ci
node examples/05-codex-team/run.mjs
```

If you installed the npm package in the current folder, use `node node_modules/dsh-quest-service/examples/05-codex-team/run.mjs` instead. Add `--keep` to inspect the temporary workbench before pressing Enter. The program prints a loopback address and the location of the temporary sign-in file. Keep its contents private.

Quest starts a separate service and MCP bridge. Local scripts stand in for Codex, including the reviewer. No sign-in, AI key, model call, external receipt delivery or wake-up is needed. The temporary service and its files are removed on normal exit. This demonstrates Quest's checks and routing. It does not test the operating system sandbox or a live model.

| Step | Scope | Evidence |
| --- | --- | --- |
| Normalize names | Only `name.cjs` | Trim input and use `Guest` for a blank name |
| Compose a greeting | Only `greet.cjs` | Call the normalizer and format the result |
| Review both files | Read-only | Check the trimming operation and import |
| Test the combined result | Parent, after review | Node asserts that `"  Ada  "` gives `Hello, Ada!` and `"   "` gives `Hello, Guest!` |

The two development requests run concurrently. The parent matches each receipt by `jobId`. Expect these lines, regardless of which worker finishes first.

```text
3 receipts · delivered=2 reportOnly=1 ok=0
Parent checks passed · 2/2
PASS 5
```

The two patches are already applied. Their state is `pending-parent`. The reviewer returned a `report-only` result. The last two checks run independently in the parent, so they do not rewrite the workers' historical verdicts. Read [team.mjs](team.mjs) for the calls and [fixture.mjs](fixture.mjs) for the scripted responses.

## Try with a real Codex session

1. [Install the plugin and bridge](../../README.md#install-from-source-for-codex) and use a trusted test project. Actual agents require a supported, signed-in Codex CLI and may use model credits. Check `quest_capabilities` and `quest_codex_role`. On a fresh workspace, the first eligible local user thread can become main on first dispatch or explicit application. Follow the approval flow if needed. The sample's synthetic owner is for its temporary service only.
2. Writes are off by default. If authorized, the administrator can merge `"allowScopedWrite": true` into the service's existing `codexWorker` object. Wait for active work to finish before restarting, then reconnect the bridge. Check that `codexScopedWrite` and `codexWorkerVerification` are both true. This disables legacy whole-workspace writes. Keep secrets outside the granted files.
3. Ask the main chat to use `quest_spawn` with `target: "codex"`, an absolute workspace and a fresh request ID per job. Give each worker a separate `writePaths` list, `sandbox: "scoped-write"` and `verification: "parent"`. Then request a `reviewer` with `sandbox: "read-only"` and no write paths. Inspect the diff and run independent checks before continuing.
4. If a worker must test before delivery, use e.g. `verification: {checks: [{command: "node check.cjs"}]}` with the required files available in the copy. The worker must edit and test the final copy directly. A proposed patch alone cannot pass. Inspect the check code as well. For automated acceptance, match the job and require both `verdict=ok` and verification state `passed`.
5. Use `quest_wait` with the original node and job ID. The default for a new worker is pull. With a compatible client, `queue` requests delivery to the original thread. `resume` also attempts a wake-up and may invoke the model. Neither guarantees a live response. Check `quest_receipts` and the job before retrying.

<a id="zh"></a>

## 两个开发任务、一次只读审核和主对话验收

访客只输入空格时，问候语应该显示什么？把这个小改动拆给两个工人，再独立检查合并结果。

准备 Node.js 22+ 和 npm，在源码根目录运行上面的两条命令。若已在当前目录用 npm 安装，直接执行 `node node_modules/dsh-quest-service/examples/05-codex-team/run.mjs`。加 `--keep` 可打开终端提示的本地工作台，临时登录文件内容请保密。按回车退出。正常结束后会清理临时服务和工作区。

示例使用真实的 Quest 服务和 MCP 桥，由本地脚本模拟 Codex 工人及审核员。无需账号、API Key 或模型额度，不实际投递外部消息或唤醒对话。示例不验证操作系统沙箱或在线模型。

1. 两个工人同时接单。一个只能交付 `name.cjs`，清除首尾空格，空白姓名改用 `Guest`。另一个只能交付 `greet.cjs`，调用前者生成问候语。
2. 审核员只读检查去空格逻辑和模块引用。主对话逐一核对三个回执的 `jobId`。看到 `delivered=2 reportOnly=1 ok=0` 表示两份补丁已写回、审核报告已收到，此时尚无工人必测通过。
3. 主对话用 Node 独立检查带空格的姓名和空白姓名。成功输出 `Parent checks passed · 2/2` 和 `PASS 5`。独立测试不改写工人原有判定。

接入真实 Codex 时，请先[安装插件和 MCP 桥](../../README.zh.md#codex-源码安装)，再看[按任务授权和验收约定](../../docs/CODEX-GOVERNANCE.zh-CN.md#按任务授权)。真实调用需要可用的 Codex CLI 和登录环境，可能消耗模型额度。只在测试项目中尝试，勿复制示例的临时岗位登记方式。

写入默认关闭。管理员明确启用后，主对话按文件授权，指定 `verification: "parent"` 接手验收，或用 `verification.checks` 要求工人直接修改并测试最终副本。仅提交补丁不能证明工人已运行必测。审核员保持只读。自动放行需核对原 jobId、`verdict=ok` 和验收状态 `passed`。

新子任务默认通过 `quest_wait` 主动查询。`queue` 只请求向原线程排队投递，`resume` 还会尝试唤醒，可能调用模型。请用 `quest_receipts` 和原任务编号核实结果，切勿因未收到提醒而重复派单。
