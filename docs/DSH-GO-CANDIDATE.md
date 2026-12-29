# Quest 手机插件 · 本地验收

0.4.0 在 DSH Web 宿主上内置独立验收，查看工作流时另读取本机 Quest。无需将 Quest 暴露给手机。蜂巢负责成员、协作和任务板。Quest 负责依据预先声明的条件判断一次执行能否放行后续步骤。两套任务不会自动互相导入。

## 独立验收

在安装了候选包和原版桥的隔离 DSH Web 配置中打开本地会话。先按[主机说明](../plugins/dsh-go-quest/README.md)调用 `quest_go_verify` 的 begin，运行原任务后凭同一任务别名和 run 调用 check。未运行 Quest 也可操作。面板展示会话上次快照，卡片保留查询时的只读结果。提示按钮仅切换说明。未核实项需要补证或人工确认，不会自动阻止蜂巢交单。

- 会话、工作目录、宿主策略根必须一致。一次只保留一轮，工作区切换、目录身份变化、超时或重启后重新登记。读证据时检查本轮新目录、链接、文件时间和大小。没有独立的可信生产链时，无法辨认故意伪造或重新复制的证据。
- 默认为普通核验。可仅在测试主机启动环境设置 `QUEST_GO_ALLOW_TEN_TESTS=1`。登记时加 `"rule":"ten-tests"` 和 tests 列表，调用 SDK v1 检查完整通过的 TAP 中至少有十项。除这一固定入口外不接受外部规则。规则输入来自本轮报告解析，不接受自报数量。并非完整测试基线保护。
- 包含 Verifier 0.4.0 的六个原版运行模块，源文件与 npm 包逐字节比对。升级时须显式审阅后更新对应文件和校验值。仅使用进程内存，不开放持久登记、基线或任意路径接口。审阅市场扫描时请区分正则表达式的 `.exec()` 和命令执行。网络用于既有回环 GET。存储模块包含可选持久化代码，移动入口不传 stateDir。

## 连接 Quest 的测试主机

1. 使用独立的 DSH Web 配置，确认 dsh-Go 原版桥接和同一系统用户下的 Quest 已经可用。参考[主机安装与回退](../plugins/dsh-go-quest/README.md)。电脑上的 Quest 使用默认回环端口 3110。手机无需 Quest 令牌。
2. 手机连接这台测试主机，进入绑定测试工作区的会话。发送「只调用 quest_verdicts，查看验收和冻结原因，不派单」。卡片表示查询当时的结果。点 Quest 状态条查看概览，通过插件面板进入「工作流」，点节点看详情。
3. 在电脑上修正测试脚本并重跑后，点「刷新」核对当前计划。也可以重新调用工具生成一张新卡。切换目录后重新查询，绑定随宿主提供的会话执行上下文更新。没有新的上下文时，插件无法感知同一会话在宿主外发生的目录变化。

卡片只列前 6 项。工作流面板每页 6 项，最多列前 120 项，进度按全部当前计划节点计算。执行完成、仅报告、待主验收、验收通过分别计量。脚本退出 0 本身不足以证明满足验收条件。

例如设置 `val_loss < 0.1` 后，脚本只输出完成标记，服务仍可能返回 `completed / ok`。手机会显示“完成 · 未核实判据”，验收通过数保持为 0。只有同一批次退出 0 且有已确认的判据或必测通过证据，才显示“通过”。旧版紧凑摘要只提供粗略 `ok` 时不借用任何计划节点的证据。最近判定按工作区统计，可能包括单发任务，工作流进度只计算当前计划。显示结果不会改变服务对下游的调度。

## 安装边界

- 显示名 Quest。版本 0.4.0 沿用 `dsh-go-quest`、补丁 ID `quest-go` 和原有市场条目。16 个文件，MIT，无安装钩子或额外运行时依赖。原有完整版与服务包名不变。
- 如果同一配置已装完整版，请勿再装只读包。常规同目录安装时，新包检查兄弟包和现有工具并让位。宿主可能显示未启用的清单条目。跨自定义加载目录、运行中热装和不同版本插件混装未保证。切换时先移除独立包，再按原路径恢复并重新加载测试配置。
- 只读包使用宿主工具身份和工作区，拒绝外部地址与重定向。查询工作流前先检查 `capabilities.peek`。没有明确支持就不查询状态。任务状态使用 GET，原始路径、任务命令、日志与令牌不进入工作流卡片。新服务投影仅新增 `missingArtifact` 布尔值，旧服务的判定详情在主机侧映射成固定短语。缺乏文件证据时保留通用提示。
- 多智能体摘要需要支持 Hub 的服务及匹配的已登记 DSH 会话。无权、旧服务不支持和连接失败时显示提示。按需加载，工具查询不绑定时不提供其他会话数据。断开重连后重新查询最新结果。
- 验证环境为 Windows、Node 24.23.0、DSH 0.3.0-rc.3 与 rc.5、dsh-go-bridge 0.5.0。包的 DSH 版本声明限定为已测版本。Quest 0.14.1 与 0.14.3 可验证工作流，Hub 使用隔离 Quest 0.16.0。SDK 可检查中英文会话下的视图结构，面板文案目前以中文为主。

## 可复测的隔离样例

准备 Node 24.23.0、npm、pnpm、DSH CLI 及根目录和 dsh-plugin 锁定依赖。将 [dsh-Go](https://github.com/ccch1mneyyy/dsh-Go/tree/8d197d8a9f0f77bdcaf953cc5c05e514425a1032) 放入 qa/upstream，[市场校验器](https://github.com/ccch1mneyyy/dsh-go-market/tree/26bbbe0695d2dc8a3f4dc04161f3f5c8d00ff5ad) 及其锁定依赖放入 qa/market。准备公开的 dsh-go-quest 0.1.0 和 dsh-quest-verifier 0.4.0 原始 npm 压缩包放入 qa，使用原文件名。初次准备可用 `npm pack <包名>@<版本> --ignore-scripts --pack-destination qa`。以下测试离线，触控回放另需 Python Playwright 和 Chrome。

```powershell
$qa = (Resolve-Path qa).Path
$env:TEMP = $env:TMP = $env:TMPDIR = $qa
$env:GO_MARKET = "$qa/market"
$env:DSH_TEST_SOURCE = $env:DSH_GO_ROOT = "$qa/upstream"
$env:DSH_TEST_CLI = $env:DSH_CLI = "$env:APPDATA/npm/node_modules/@deepseek-ai/dsh/lib/bin.js"
$sdk = "$qa/upstream/sdk/plugin-kit/bin/check.mjs"
node tools/pack-dsh-go.mjs
node tools/check-dsh-go-package.mjs
$env:QUEST_GO_TEST_PACKAGE = Join-Path "$qa/go-q3" (Get-Content "$qa/go-q3/package-check.json" -Raw | ConvertFrom-Json).installed
node tools/check-dsh-go-readonly.mjs
node tools/check-dsh-go-verifier.mjs
node tools/check-dsh-go-verifier-host.mjs "$qa/go-q3/dsh-go-quest-0.4.0.tgz"
node $sdk $env:QUEST_GO_TEST_PACKAGE --load
node $sdk "$qa/go-q3/host-views/view.json" --budget panel
foreach ($s in 'passed','failed','unverified') {
  node $sdk "$qa/go-q3/host-views/$s.json" --budget toolCard
}
node tools/check-dsh-go-metrics.mjs server.mjs
node tools/check-dsh-flow.mjs server.mjs $env:DSH_GO_ROOT $env:DSH_CLI
node tools/check-agent-hub.mjs --go
python tools/check-dsh-go-touch.py
```

样例在临时工作区先完成准备节点，再运行输出成功标记但没有生成约定文件的脚本。测试断言退出码 0、验收未通过、报告节点冻结且没有 jobId。随后从电脑端改为生成文件，再执行同一个节点，核对报告节点已启动且三项均通过。测试还比较未读回执及进度文件、账本修改时间。测试宿主仅连接回环端口，使用模拟会话调用真实工具，不调用付费模型。

产物位于 `qa/go-q3`。仅查看 `host-views/` 中的合成视图和 `preview/` 中的触控回放图，不要分享整个测试目录或宿主配置。浏览器回放使用简化布局，输入来自真实 DSH 的工具卡、原版桥面板与按钮事件。SDK 和回放未验证手机原生排版或 SSH 重连。

## 市场草稿

[单文件草稿](../market-draft/plugins/dsh-go-quest.json) 对应市场的 `plugins/dsh-go-quest.json`。离线检查使用真实 tgz、模拟的注册表元数据和空公告夹具，仅能验证结构、扫描逻辑及包内一致性。沿用正式 0.1.0 条目，更新前核对发布权限。日后获准发布后，仍须使用市场脚本获取实际公开版本、核验完整性与安全公告，并在原版 App 中复测。
