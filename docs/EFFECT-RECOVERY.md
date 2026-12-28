# 外部写入的中断交接与修复停手

[三步演示](../examples/07-interruption-recovery/README.md) · [严格验收](STRICT-SUCCESS.md)

## 先选择恢复单位

- `requestId` 绑定一次 Quest 派单请求。在同一工作区重放同一请求时会返回原结果。换请求编号后，一次业务写入仍可能被调用两次。
- `effect_guard` 用于可信的本机 Plan 脚本，每个受保护节点仅包住一个业务操作。写入前原子消耗一次性许可，结果未知时禁止再写。需自行实现权威只读查询。一次业务操作要一直使用同一目录和操作编号。
- `auto_fix` 用于可以安全重跑的计算节点。修复后新起进程，重新验收当前节点。已完成的上游保持不动。恢复训练步数等进程内状态仍需业务自己的检查点协议。
- 本候选不改变普通脚本、Quick、外部系统、第三方 Agent 的重试语义。保护范围限于显式采用下述协议的 Plan。未知结果会终止当次尝试并转人工，业务操作保持未决，可在证据充分后接续。

## 建立本轮绑定

先用原有鉴权读 `GET /api/ping`，要求 `capabilities.effectRecovery === 1`、`strictSuccess === true` 和 `requestId === true`。通过 `POST /api/recovery/plan?ws=<编码的绝对工作区>` 提交 `{markdown}`。旧服务可能忽略未知字段，遇到不支持、404 或超时应停下，不要回退到普通计划接口。不要用旧服务打开已启用的计划。暂未增加 MCP 或手机专用参数。

在可信的编排端显式准备一次，保存返回的 ticket 为持久输入，并将绑定字符串作为节点的 `effect_guard`。操作编号和轮次为 1–64 位字母、数字、下划线或连字符，首字符为字母或数字。目标用简短的非敏感文字。不要写入任何账号、URL、私人路径或业务正文。

```js
import {prepareEffect, effectGuard, openEffect} from './lib/effect-recovery.mjs'
const ticket = prepareEffect(cwd, {
  operation: 'example-order-1', round: 'round-01', goal: '登记样例并生成报告', payload
})
const binding = effectGuard(ticket)
```

```text
---node: effect---
after: prep
manual: true
command: node effect.mjs
strict_success: true
success: ORDER_VERIFIED
effect_guard: <binding>
auto_fix: false
```

可信脚本每次只打开原 ticket。payload 是完全一致的 UTF-8 字符串，适配器收到本轮身份和正文。发送器须禁用自动重试与重定向，使用有时限的请求，优先绑定目标系统的幂等键。响应成功时返回布尔真。任何 ACK、脚本打印的成功标记、退出码、模型自述都不能单独核实外部效果。

```js
const op = openEffect(cwd, ticket)
const after = await op.attempt(payload, sendOnce)
console.log(after.state === 'verified' ? 'ORDER_VERIFIED' : 'ORDER_NOT_CONFIRMED')
```

即使正常收到 ACK，初次写入也需要单独核对。由可信人员或只读适配器读取 `op.handoff()`，再调用 `await op.reconcile(lookup)`。lookup 接收包含 operation、round、nonce、sha256 的对象，按稳定业务操作查询完整记录集。它应从权威记录本身取得各字段，禁止用查询条件补齐返回值。核对实际内容的 SHA-256。回查结果应逐条仅保留 `operation`、`round`、`nonce`、`sha256` 和 `outcome`，不可过滤重复记录。额外字段、缺少字段或未知结果均不放行。使用与独立 Verifier 相同的 `checkEffect` 判据。仅收完整、唯一、身份与内容完全对应且结论已终结的数组。只读查询不执行派单。结果写入本地凭据后，需要明确重派原门控节点重新验收。重新派发使用新的 requestId，之后重放这次请求沿用该 id。

| 状态 | 能确定的事实 | 操作 |
|---|---|---|
| not-attempted | 存在完整且未消费的本轮许可 | 允许发起一次 |
| unknown | 已记录意图或绑定不可信，暂无可信终局 | 挂起，人工只读核查。缺记录、404、普通失败、错轮、重复、损坏均不能证明未生效 |
| not-applied | 唯一权威记录明确保证最终未生效，outcome 为 not-applied | 保留拒绝结论，交人决定，原许可不恢复 |
| verified | 唯一权威记录的 outcome 为 applied | 人工重派原节点，只复核结果并输出标记，严格验收合格后才可继续 |

服务会额外核对绑定和终局记录。即使设置 auto_fix，受保护节点失败时也不启动 fixer。重派、resume、普通下游及显式失败分支在结果未核实时均被拦住。查明生效后，原先失败的 job 仍保留历史结论。已经完成的同一绑定不接受另一笔新派单。

### 交接与信任边界

`handoff()` 输出 JSON v1。goal 是目标，verified 是已确认事实，notAttempted 只含有明确未执行证据的动作，failed 可单列响应核查失败，unknown 保留外部结果未知。at、evidence、next、needsHuman 记录停留位置、证据类型、下一步和是否需人工。演示还从完整的隔离账本、节点状态和产物补充准备和报告阶段，并在重启后复核。普通用户工作区若无法确认账本完整，不能仅凭没有文件推断未派发。

本机目录必须持久、独占、可信，并支持同卷原子改名。不要让不可信的任务持有目录写权限。校验摘要只能发现错配，不防恶意篡改。目录缺失、磁盘损坏、快照回滚、迁移或人工删除后应先外部对账，不能重新初始化。Windows 下不保证断电时目录项已落盘。多机竞争、适配器自行重试、查询不完整、外部异步反转和第三方副作用不具备全局恰好一次保证。适配器由宿主信任，库不代理网络，也不能强制任意 JavaScript 回调只读。已持久化的终局不会被后台轮询改写。

## DSH 修复与求助

DSH Web 0.3.0-rc.3 的空 profile 实测不能通过只复制旧的 .agent-presets 目录登记 quest-fixer。保留旧目录供旧版使用。新 profile 可选安装独立的本地预设包。请先确认没有同名预设。下列命令在新建的临时 profile 里安装、测试并清理，不改当前 DSH。需要先安装 DSH CLI，并使用 Windows 和 Node 22+。

```powershell
New-Item -ItemType Directory -Force qa | Out-Null
npm.cmd pack ./presets/quest-fixer --offline --ignore-scripts --pack-destination qa
$env:DSH_CLI = Join-Path (npm.cmd root -g) '@deepseek-ai/dsh/lib/bin.js'
$env:QUEST_FIXER_TGZ = (Resolve-Path qa/quest-fixer-preset-local-0.1.0.tgz).Path
node tools/check-recovery-fixer.mjs
node --test tests/effect-recovery.mjs
```

预设只提供文件和搜索工具，继承宿主权限。Web、会话、工具调用、备份、差异和 Quest 任务运行都是真实的。模型由本地 Messages 夹具替代，向 DSH 返回固定的 read、write、edit 调用。未测试真实模型决策、人工授权弹窗或生产环境。

测试中 DSH 的 Windows 文件替换偶发 Win32 1175。仅限这个合成夹具，报错后只读检查原件与备份。若目标已改成期望值则不再写，若能先后两次确认原件完全未变且备份一致，则最多再尝试一次精确替换。其余情况转人工。这个夹具知道两个文件的全部预期内容，普通工作区里的 Quest 不会代替人对任意文件执行这一策略。

```text
---node: solve---
command: node solve.cjs
strict_success: true
success: val_loss < 0.1
auto_fix: true
fix_budget: 3
fix_no_progress: 2
```

- 只有明确的末行 FIX_OK 且无 FIX_GIVEUP 才会请求重新执行。以新任务的机器验收结果决定能否继续。拒绝、模棱两可、预算用尽或会话异常会留下停手和人工求助记录。fix_budget 为 0 时不尝试。已有预算按当前计划纪元统计。
- 最小机械修改、先备份仍由提示词要求。仅对本轮新建或更新的顶层 .bak-YYYYMMDD 常规小文件做有限差异记录，不能据此证明工作区的全部写入都合规。原始差异留在本机私有账本，不进入示例交接。高风险场景需另设写权限和人工审核。
- 原有 Quick 启动连败保护和运行日志停滞告警仍生效。可选的 fix_no_progress 取 2–99，针对启用严格数值验收、auto_fix 且无 effect_guard 的节点。连续 N 次的判据、失败类别及最新实测数值向量完全相同就停手。成功、显式重新派单、换计划或指标变化都会中断连续计数。数值变化也可能是变差或振荡，仍由总预算兜底。该机制不推断模型置信度，不介入正在运行的进程。
