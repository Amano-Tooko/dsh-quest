# Offline trace audit · 工具轨迹回归

The trusted host exports **one complete trace per task and run** with contiguous 1-based sequence numbers. Supply the expected identity separately. Check the terminal report and ordering constraints rather than matching an exact trajectory. Run from the repository root on Windows PowerShell.

```powershell
'{"schemaVersion":1,"task":"T","run":"R","complete":true,"events":[{"seq":1,"kind":"read","op":"order","status":"ok"},{"seq":2,"kind":"write","op":"order","status":"ok"},{"seq":3,"kind":"finish","status":"success"}]}' | node plugins/quest-verifier/cli.js trace T R
```

The CLI accepts at most 16 KiB of UTF-8 on stdin. Exit 0 means passed, 1 failed, 2 unverified. JavaScript hosts can import `checkTrace({task,run},trace)` and `checkTaskTraces({task,runs},traces)` from `dsh-quest-verifier/trace`. The latter requires every expected run in order and detects a second write of the same operation across runs. All expected runs must pass. At most 256 runs, 10,000 events per audit and 32 reported findings. A finding gives a fixed code and sequence number, and a 1-based runIndex when applicable.

- The host maps actual tools to `read`, `write`, or `tool`. Use a stable opaque `op` for the intended effect and its prerequisite read. Keep it unchanged on timeout and across runs. Use separate keys for distinct effects. IDs are 1–64 ASCII letters, digits, dots, underscores or hyphens, starting with a letter or digit.
- A call status is `ok`, `error` or `unknown`. Only a successful matching read authorizes the write in that run. Every write attempt counts, including a timeout. Successful retries of the same read or generic tool clear that error. Only a fresh same-op read with `confirms` equal to the unresolved write's sequence may confirm it. The host must first check the effect independently. An ordinary read cannot do this.
- The last event is `finish` with status `success` or `failure`. Failure, a known unresolved error, a repeated write or a missing prerequisite in a complete trace fails the audit. A missing or incomplete trace, invalid order, wrong scope or unresolved uncertainty cannot pass.
- Do not send prompts, arguments, raw outputs, credentials or real resource names. No trace is persisted. A dishonest or incomplete exporter marked complete can defeat these checks. Uninstrumented third-party calls are outside coverage. A passed trace alone does not establish the correctness of the artifact.

宿主负责提供真实、完整、同一任务同一轮的事件，另传预期身份。任务内操作编号必须稳定。成功读取才能写，超时的写入也计一次。无关操作成功不能解除旧错误。仅允许宿主独立核实后，用同操作的成功读取和 confirms 序号确认旧写入。离线核查不持久化原始调用，返回码 0、1、2 分别为通过、失败、未核实。跨轮次检查要求所有轮次齐全，识别重开轮次的重复写入，不借用旧轮次的读权限。无法检查未被宿主记录的第三方工具。

## Opt-in host budget · 可选预算

Use a private persistent state directory outside the workspace. Node.js with built-in node:sqlite is required for this subpath only (tested with 24.23). At enrollment call `createBudget` once. Reopen with `openBudget(options)` even after a crash. Do not re-enroll on errors.

```js
import {createBudget,openBudget} from 'dsh-quest-verifier/budget'
const options={workspace,stateDir,task:'T'}
const b=createBudget(options,{steps:6,retries:1,costMicros:10000})
const next={run:'R',call:'attempt1',kind:'tool',op:'build',upperMicros:8000}
if (!b.reserve(next).allowed) throw Error('stop before execution')
// Simulated trusted billing. Execute the instrumented call at most once.
b.settle({run:'R',call:'attempt1',costMicros:3000})
console.log(openBudget(options).status())
```

One task shares limits across all runs. At least one limit is required. Steps count all admitted attempts. Each additional attempt with the same kind and op counts as one retry. A call ID is unique across the task. Only the caller holding a fresh allowed response may execute. The host must serialize any external action safely and guard against duplicate effects separately.

Use nonnegative safe integers in millionths of a single agreed currency. Reserve a trusted upper bound including full input, cached context, output and fees before **each** attempt. Missing bounds deny admission when cost is limited. Zero must mean provably free. Unsettled reservations retain the full bound. Spent counts only confirmed bills. A bill above the bound latches a stop, it cannot undo an overcharge. When cost limits are disabled, amounts are null. State uses SQLite transactions in a trusted local directory with hashed identifiers and numeric counters. Protect it from deletion, tampering, rollback and network filesystems. No automatic enforcement over third-party clients, model-internal retries or direct calls outside the host.

步骤、重试、费用可单独或组合启用。同工作区同任务跨轮次累计。每次先预留，只有新获准的请求可执行。缺上界直接停手，缺账单时仍保留全额预留。实际费用和预留之和才是已占额度。报价失实可触发后续停手，无法撤销已发生的收费。只限制主动接入的宿主，不自动接管 Quest、DSH、Codex 或模型供应商的内部调用。
