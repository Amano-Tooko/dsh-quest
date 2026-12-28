# 严格验收

涉及外部写入、重复失败和人工接续时，另见[中断交接与修复停手](EFFECT-RECOVERY.md)。

在后台命令退出 0 后，要求本次执行的每一项证据都能核实，才允许依赖成功的节点开跑。适用于模型指标、批处理产物和脚本检查。默认关闭。没有开启时，原有计划、Quick 与未写 success 的任务沿用原行为，包括缺指标仍可能完成的兼容逻辑。

## 先确认支持

- MCP 使用本服务内置桥。调用 `quest_capabilities`，确认**顶层** `strictSuccess: true`，同时确认 `quest_run` 有布尔参数 `strict_success`。仅透传服务能力的旧桥会丢弃未知参数。
- DSH 使用包含此选项的插件。新插件和新桥在严格提交前都会检查 `GET /api/ping` 的 `capabilities.strictSuccess`。同版本号的开发实例可能支持不同功能。
- HTTP 使用原有本地授权和工作区参数。严格计划用 `POST /api/strict/plan?ws=<编码后的根目录>`，JSON 为 `{"markdown":"…"}`。快速单发用 `POST /api/strict/run?ws=…`，JSON 含 `command`、`cwd`、`success` 和 `"strict_success":true`。专用地址仍执行同一套权限、审批和防重逻辑。服务也能解析原地址里的新字段，但旧服务可能忽略。遇到不支持、断线、404 或验证错误，停止提交，勿回退重发。
- 旧客户端与旧服务没有这种保证。不要把含严格节点的工作区交还旧服务继续调度。已修改的历史包源码 `packages/mcp` 仅提示换桥，已安装的旧版不会随源码自动更新。

## 两节点复现

在独立的 Windows 测试工作区中创建以下两个文件，需要 Node.js。不要在有实际任务的工作区覆盖计划。

`solve.cjs`

```js
console.log("PROCESS_DONE")
```

`report.cjs`

```js
require("node:fs").appendFileSync("reports.txt", "X")
console.log("REPORT_DONE")
```

将下方工作区改成测试根目录的实际绝对路径。用 `quest_plan` 传入同一根目录的 `ws` 和以下 `markdown`，再用 `quest_dispatch` 单独派发 `solve`。

```text
workspace: C:/sandbox/strict-demo
---node: solve---
command: node solve.cjs
strict_success: true
success: val_loss < 0.1
---node: report---
after: solve
command: node report.cjs
success: REPORT_DONE
```

1. `quest_wait` 传入 `ws`、`node` 和派发返回的 `jobId`。首次 `solve` 退出 0，节点为 `failed / suspect`、`via=strict-unverified`。报告被冻结，本次没有派发记录、jobId 和 reports.txt。
2. 将 solve.cjs 改为 `console.log("val_loss=0.1")`，只重派 solve。等号边界仍不满足小于条件，`via=strict-unmet`。同理 0.23 不达标。
3. 改为 `console.log("val_loss=0.04")`，只重派 solve。验收通过后 report 自动执行，reports.txt 中恰有一个 X。重判接口不会拿后来补的文件追认旧严格批次。
4. 在另一空工作区去掉 `strict_success`，使用最初的 PROCESS_DONE 脚本。默认仍可能 `completed / ok` 并注明未核实，报告会执行。

快速单发可用 `quest_run`，每次传入本次验收条件。例如传入以下参数，路径换成同一测试根目录。

```json
{"ws":"C:/sandbox/strict-demo","cwd":"C:/sandbox/strict-demo","command":"node solve.cjs","strict_success":true,"success":"val_loss < 0.1"}
```

## 判据和边界

- `strict_success` 写在节点内，顶格，仅接受 true 或 false。启用时必须有且只有一行可解析的 `success`，最多 300 个字符。用 `&&` 连接，例如 `val_loss < 0.1 && accuracy >= 0.9 && "PROCESS_DONE" && result.json`。也可用“且”、逗号或分号分隔。不要在引号内使用分隔符。不支持或条件、复合自然语言或运行任意验收代码。
- 指标名以英文字母或下划线开头，最多 31 位，可含数字、下划线和点。支持 `< <= > >=`。日志写成独立的 `val_loss: 0.04` 或 `val_loss=4e-2`，以空格或换行分隔。忽略大小写，取同名最后一次明确赋值，按有限数值比较，不套用训练损失、最小值或展示舍入。缺失、空值、非数、溢出或不可解析均算未核实。
- 日志标记用引号包住（最长 40 字符）或使用 `REPORT_DONE` 一类大写标记。按现有关键词子串匹配。判据只查当前日志，超过 8 MiB 时取尾部完整行。被裁掉、未落盘的证据可能导致保守失败。不要让命令把期望值或标记样例当作实际结果打印。
- 文件沿用现有扩展名白名单、扫描目录与数量限制。支持 `result.json`、`*.pt`、`out/result.json` 等相对名称。路径中不允许通配或父级跳转。本次执行窗口内的新鲜度由修改时间判断，文件存在不保证内容正确。并发任务使用独立输出目录和文件名，避免其他进程产生同名文件。粗粒度文件时间戳可能导致保守失败。
- 有任何未核实项时优先报 `strict-unverified`。全部可核实但有不达标项时报 `strict-unmet`。详情分别列两种数量。两者都不因 `freeze_on: hard-fail-only` 而放行。需要专门处理失败时，在该分支写 `after: solve` 和 `when: solve.verdict != ok`。正常下游不写该条件。该模式不授予额外重试、写入或审批权限。
- 按派发批次记录验收约定。Windows 服务中断后，若无法取得可信退出码，即便脚本打印 EXIT_CODE:0 也不能通过。查询以 `quest_wait` 为准。Codex `pull` 不产生队列推送，启用队列时严格失败回执的 `acceptance` 标识原因。

## 本地复验与手机检查

在仓库根目录安装依赖 `npm ci` 和 `npm ci --prefix dsh-plugin`，运行 `node tests/strict-success.mjs`、`node tools/check-strict-clients.mjs`。后者可附加旧版 server.mjs 绝对路径验证拒绝降级。测试自动分配回环端口与临时目录，关闭通知、模型和自动修复。使用合成数据。

手机检查需要另外获准的隔离测试环境。电脑上的测试 DSH 使用本候选插件并连接同机、已确认能力的隔离 Quest 服务。通过已有 SSH 隧道进入同一测试工作区。手机上的 localhost 指向手机本身。不要开放公网端口或将令牌写入链接。

每一步都由电脑端按上例派发。手机在相同会话请求“只调用 quest_verdicts 查看当前计划，不派单、不改文件”。检查第一次显示证据未核实、报告冻结，第二次显示实测不达标，第三次显示两项验收通过、无冻结。工具卡为调用当时的快照，每次重新查询。插件面板是否可见取决于宿主桥和授权。手机检查不能用桌面协议测试代替。
