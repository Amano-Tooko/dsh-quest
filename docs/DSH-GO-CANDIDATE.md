# Quest 手机插件 · 本地验收

手机连电脑上的 DSH，DSH 插件在本机读取 Quest。无需将 Quest 暴露给手机。蜂巢负责成员、协作和任务板。Quest 负责依据预先声明的条件判断一次执行能否放行后续步骤。两套任务不会自动互相导入。

## 在测试主机使用

1. 使用独立的 DSH Web 配置，确认 dsh-Go 原版桥接和同一系统用户下的 Quest 已经可用。参考[主机安装与回退](../plugins/dsh-go-quest/README.md)。电脑上的 Quest 使用默认回环端口 3110。手机无需 Quest 令牌。
2. 手机连接这台测试主机，进入绑定测试工作区的会话。发送「只调用 quest_verdicts，查看验收和冻结原因，不派单」。卡片表示查询当时的结果。点 Quest 状态条查看概览，通过插件面板进入「工作流」，点节点看详情。
3. 在电脑上修正测试脚本并重跑后，点「刷新」核对当前计划。也可以重新调用工具生成一张新卡。切换目录后重新查询，绑定随宿主提供的会话执行上下文更新。没有新的上下文时，插件无法感知同一会话在宿主外发生的目录变化。

卡片只列前 6 项。工作流面板每页 6 项，最多列前 120 项，进度按全部当前计划节点计算。执行完成、仅报告、待主验收、验收通过分别计量。脚本退出 0 本身不足以证明满足验收条件。

例如设置 `val_loss < 0.1` 后，脚本只输出完成标记，服务仍可能返回 `completed / ok`。手机会显示“完成 · 未核实判据”，验收通过数保持为 0。只有同一批次退出 0 且有已确认的判据或必测通过证据，才显示“通过”。旧版紧凑摘要只提供粗略 `ok` 时不借用任何计划节点的证据。最近判定按工作区统计，可能包括单发任务，工作流进度只计算当前计划。显示结果不会改变服务对下游的调度。

## 安装边界

- 显示名统一为 Quest。独立的 `dsh-go-quest@0.1.0` 使用补丁 ID `quest-go`。只打包只读入口和共享 UI 等 8 个文件，保留 MIT。仓库内源文件需要先打包才可安装。原有插件与服务包名不变。
- 如果同一配置已装完整版，请勿再装只读包。常规同目录安装时，新包检查兄弟包和现有工具并让位。宿主可能显示未启用的清单条目。跨自定义加载目录、运行中热装和不同版本插件混装未保证。切换时先移除独立包，再按原路径恢复并重新加载测试配置。
- 只读包使用宿主工具身份和工作区，拒绝外部地址与重定向。查询工作流前先检查 `capabilities.peek`。没有明确支持就不查询状态。任务状态使用 GET，原始路径、任务命令、日志与令牌不进入工作流卡片。新服务投影仅新增 `missingArtifact` 布尔值，旧服务的判定详情在主机侧映射成固定短语。缺乏文件证据时保留通用提示。
- 多智能体摘要需要支持 Hub 的服务及匹配的已登记 DSH 会话。无权、旧服务不支持和连接失败时显示提示。按需加载，工具查询不绑定时不提供其他会话数据。断开重连后重新查询最新结果。
- 验证环境为 Windows、Node 24.23.0、DSH 0.3.0-rc.3、dsh-go-bridge 0.5.0。包的 DSH 版本声明限定为已测版本。Quest 0.14.1 与 0.14.3 可验证工作流，Hub 使用本地候选服务。SDK 可检查中英文会话下的视图结构，面板文案目前以中文为主。

## 可复测的隔离样例

在已经有本地测试依赖的工作树运行。使用 [dsh-Go](https://github.com/ccch1mneyyy/dsh-Go/tree/9a2c6fe1f1323c2e1cf013cd44e453a0ef8190f2) 原版桥和 SDK、[市场校验器](https://github.com/ccch1mneyyy/dsh-go-market/tree/9b4951edfd598c218a3d2b2d9778d7774ef5f58b) 及其锁定依赖。下方路径指向本地副本，`q141`、`q143` 是已准备的服务包别名。需有 npm、pnpm、DSH CLI 和原插件测试依赖。导出 PNG 另需 Python Playwright 与 Chrome。

```powershell
$qa = (Resolve-Path qa/go-q3).Path
$env:TEMP = $env:TMP = $env:TMPDIR = $qa
$env:npm_config_logs_dir = $qa
$cli = "$env:APPDATA/npm/node_modules/@deepseek-ai/dsh/lib/bin.js"
$sdk = 'qa/q2-upstream/sdk/plugin-kit/bin/check.mjs'
node tools/pack-dsh-go.mjs
node tools/check-dsh-go-package.mjs
node tools/check-dsh-go-readonly.mjs
$env:QUEST_GO_TEST_PACKAGE = Join-Path $qa (Get-Content "$qa/package-check.json" -Raw | ConvertFrom-Json).installed
node $sdk $env:QUEST_GO_TEST_PACKAGE --load
node tools/check-dsh-go-metrics.mjs server.mjs
node tools/check-dsh-go-metrics.mjs qa/q2-releases/node_modules/q141/server.mjs
node tools/check-dsh-go-metrics.mjs qa/q2-releases/node_modules/q143/server.mjs
node tools/check-dsh-flow.mjs server.mjs qa/q2-upstream $cli
node tools/check-dsh-flow.mjs qa/q2-releases/node_modules/q141/server.mjs qa/q2-upstream $cli
node tools/check-dsh-flow.mjs qa/q2-releases/node_modules/q143/server.mjs qa/q2-upstream $cli
node tools/check-agent-hub.mjs --go
python tools/export-dsh-flow.py 0.14.3 --mobile
node $sdk "$qa/0.14.3/failed.json" --budget toolCard
node $sdk "$qa/0.14.3/workflow.json" --budget panel
node $sdk "$qa/hub/go-view.json" --budget panel
Remove-Item Env:QUEST_GO_TEST_PACKAGE
```

样例在临时工作区先完成准备节点，再运行输出成功标记但没有生成约定文件的脚本。测试断言退出码 0、验收未通过、报告节点冻结且没有 jobId。随后从电脑端改为生成文件，再执行同一个节点，核对报告节点已启动且三项均通过。测试还比较未读回执及进度文件、账本修改时间。测试宿主仅连接回环端口，使用模拟会话调用真实工具，不调用付费模型。

产物位于 `qa/go-q3`。可分享脱敏的 `preview.png` 和 `report.md`，不要分享整个目录或测试宿主配置。SDK 验证和隔离数据图不证明手机渲染或 SSH 重连成功。

## 市场草稿

[单文件草稿](../market-draft/plugins/dsh-go-quest.json) 对应市场的 `plugins/dsh-go-quest.json`。离线检查使用真实 tgz、模拟的注册表元数据和空公告夹具，仅能验证结构、扫描逻辑及包内一致性。包名可用性及归属仍需正式操作前核实。日后获准发布后，仍须使用市场脚本获取实际公开版本、核验完整性与安全公告，并在原版 App 中复测。
