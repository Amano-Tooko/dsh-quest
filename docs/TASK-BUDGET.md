# Quest host budget · 宿主任务预算

Quest owns admission, counters and recovery. Offline [trace and effect audits](../plugins/quest-verifier/HOST.md) can be run separately. The former local experiment named `dsh-quest-verifier/budget` has moved to the service package. From a source checkout use `./lib/task-budget.mjs`. The installed package example below needs a build containing this module.

预算由 Quest 宿主在执行前预留。仅本地实验包曾包含预算入口，已移到服务模块，原有的工具调用入口不会自动启用记账。可在源码根目录从 `./lib/task-budget.mjs` 导入，复验运行 `node --test tests/quest-trace-budget.mjs`。


Use a private persistent state directory outside the workspace. Node.js with built-in node:sqlite is required for this subpath only (tested with 24.23). At enrollment call `createBudget` once. Reopen with `openBudget(options)` even after a crash. Do not re-enroll on errors.

```js
import {createBudget,openBudget} from 'dsh-quest-service/lib/task-budget.mjs'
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
