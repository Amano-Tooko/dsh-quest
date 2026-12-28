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

## External effect evidence · 外部操作回执

The host keeps the expected binding **before** sending and obtains an independent, complete read-only lookup for the operation. Project each row to the four binding fields and outcome. Preserve duplicates and unexpected outcomes. If lookup is unavailable, filtered or incomplete, supply no evidence. Never build the expected identity from the returned row. This module has no I/O or retry policy.

```js
import {checkEffect} from 'dsh-quest-verifier/effect'
const expected = {operation:'order-A', round:'run-12',
  nonce:'b1019000-7381-47ae-9123-123412341234', sha256:'a'.repeat(64)}
// Synthetic receipt for a local test only. Real rows come from the authority.
const rows = [{...expected, outcome:'applied'}]
console.log(checkEffect(expected, rows)) // passed, ready true
console.log(checkEffect(expected, [...rows,...rows])) // unverified
```

Use opaque operation and round IDs (1–64 ASCII letters, digits, underscores or hyphens, starting with a letter or digit), a lowercase UUIDv4 and the 64-character lowercase SHA-256 of the exact sent payload. The CLI accepts `quest-verifier effect` with one UTF-8 JSON object `{schemaVersion:1,expected,rows}` on stdin, subject to the same size and status rules as trace. A single matching `applied` passes. A confirmed `not-applied` fails. Missing, conflicting, unbound, malformed and unknown results are unverified. A negative or unknown result never grants permission to retry. Trust and completeness of the lookup are host obligations. No signature or network checks are performed.

宿主在发送前独立保存业务操作编号、轮次、随机 UUIDv4 和原始载荷 SHA-256。先只读回查权威记录，再投影为四个绑定字段及 outcome，保留重复行。查询不完整时传空数组。禁止用回查值替代原约定或拿模型自报当回执。唯一匹配的已生效记录才通过，明确未生效为失败，错轮、缺失、重复、冲突或未知均为未核实。结果不授予重试权，用户或宿主负责后续处置。

For both audits require v1, successful transport, `status=passed` and `ready=true` on this call. The CLI and JS functions report only fixed categories and positions. They do not issue execution permits. DSH and MCP keep their existing evidence-only tools. Use the trusted host API or CLI for these audits.

轨迹和外部回执通过宿主 API 或 CLI 核验。只接受本次成功返回的 v1 报告且状态为 passed、ready 为 true。DSH 和 MCP 的原入口保持不变。Quest 负责调度、执行前预算、恢复、修复和通知。
