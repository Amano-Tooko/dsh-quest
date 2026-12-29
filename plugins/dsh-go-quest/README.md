# Quest for dsh-Go

A job can exit with code 0 and still leave a required file missing. Open the blocked step on your phone to see which prerequisite failed. The **Quest** panel shows completed and verified steps separately. The chat card is a snapshot. Refresh the workflow after retrying on the desktop.

**Remote DSH Web host only.** Run the [Quest service](https://github.com/Amano-Tooko/dsh-quest) under the same user on that host, with the stock [dsh-Go bridge](https://github.com/ccch1mneyyy/dsh-Go). The phone connects to DSH. Keep Quest on loopback. This bundle only registers `quest_verdicts`. It does not submit jobs, enforce workflow rules, or change Hive tasks.

## Quick start

1. Check the desktop Web profile with `dsh plugin --profile web list`. If it already uses the full `dsh-quest` plugin, keep that installation and use a separate profile or disposable DSH home for this bundle.
2. In the chosen profile, [install Quest from the DSH Go Market](https://go.chimneys.ai/p/dsh-go-quest), or run `dsh plugin --profile web add dsh-go-quest@0.1.0` on the host. Reload that profile.
3. Connect to the host in dsh-Go, open a session with a working directory and ask it to “Call only quest_verdicts. Show progress and explain any blocked steps.” Open the Quest workflow panel and tap a node for details. Query again after switching folders.

To remove this bundle, run `dsh plugin --profile web remove dsh-go-quest` and reload the profile. For a local build, run `npm pack --ignore-scripts` inside this directory, then use `dsh plugin --profile web add --offline /absolute/path/dsh-go-quest-0.1.0.tgz` with the resulting archive.

## 在手机上查看验收结果

先在电脑上运行 [Quest 服务](https://github.com/Amano-Tooko/dsh-quest/blob/main/README.zh.md)，用同一用户的 DSH Web 配置[从 DSH Go 商城安装 Quest](https://go.chimneys.ai/p/dsh-go-quest)，然后重新加载配置。手机通过 dsh-Go 连接这台电脑。无需向公网开放 Quest 端口，也无需将令牌复制到手机。已装完整版的用户请保留原配置，在另一个测试环境试用本插件。

在绑定工作目录的会话里发送「只调用 quest_verdicts，查看工作流进度和冻结原因」。点开「工作流」里的冻结节点，查看前置步骤和退出码。在电脑上修复问题并重试后，点「刷新」核对结果。聊天里的旧卡片保留查询时的状态。切换目录后请重新查询。

工作区统计可能包含单独派发的任务。计划进度只统计当前计划。只有退出码，缺少可核实的验收证据时，面板会区分“完成”和“验收通过”。多智能体摘要另需服务支持 Hub 且会话已登记。此插件只读，不负责执行任务或阻断下游。

## Compatibility

Node 24.23.0 · DSH 0.3.0-rc.3 and 0.3.0-rc.5 · dsh-go-bridge 0.5.0 · Quest 0.14.3. No third-party runtime dependencies or install scripts. Reads the local Quest token on the host and uses HTTP GET on 127.0.0.1.

[Source](https://github.com/Amano-Tooko/dsh-quest/tree/main/plugins/dsh-go-quest) · [Issues](https://github.com/Amano-Tooko/dsh-quest/issues) · MIT
