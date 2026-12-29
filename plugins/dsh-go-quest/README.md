# Quest for DSH Go · 0.4.0

**Verify a result on your DSH Web host, even without a Quest service.** Ask for `quest_go_verify` in a local workspace session. Open **插件 → Quest · 独立验收** on your phone to inspect the latest snapshot and tap the evidence hints. A zero exit code alone proves nothing about the agreed deliverables.

[中文说明](#在手机上核对本轮结果) · [Source](https://github.com/Amano-Tooko/dsh-quest/tree/main/plugins/dsh-go-quest) · [Issues](https://github.com/Amano-Tooko/dsh-quest/issues) · [Market](https://go.chimneys.ai/p/dsh-go-quest)

## Install on the host

Use a DSH Web profile with the stock dsh-Go bridge. Check `dsh plugin --profile web list` first. Keep the full `dsh-quest` in a separate profile. This viewer stands down on a detected conflict. The independent `dsh-quest-verifier` may coexist and keeps its own `quest_verify` sessions. No second Verifier install is required.

For the local candidate place the supplied archive in a test directory. Use the same package name to replace 0.1.0. Reload the profile after each change and start a fresh verification.

```sh
dsh plugin --profile web add --offline ./dsh-go-quest-0.4.0.tgz
```

To roll back, add the retained 0.1.0 archive with the same command. Remove only this bundle with `dsh plugin --profile web remove dsh-go-quest`. Evidence belongs to the workspace and is never cleaned up automatically.

## Try one round

1. Call `quest_go_verify` with the first JSON request below **before** producing results. Always require a metric or named Node test. The optional artifact is one simple basename. Do not send a path.
2. In the DSH session's working directory, have your authorized producer create the returned relative folder and write a nonempty `output.csv` and a UTF-8 `metrics.log` containing `loss=0.04`. The tool does not run the producer or write files.
3. Check with the second request, replacing the placeholder with the run from step 1. Missing output fails. Missing or invalid readings remain unverified. A later `loss=0.1` fails the strict threshold. A known failure takes priority over unknowns. Ask for review when evidence is uncertain. The host decides whether to submit.

```json
{"action":"begin","task":"trial","artifact":"output.csv","metrics":["loss < 0.1"]}
```

```json
{"action":"check","task":"trial","run":"<run>"}
```

Recheck the same round to inspect files again. Start a new round **before** retrying the producer. New registration supersedes the old one. Each local session has one current contract for up to an hour. Changing workspace, restarting the host or eviction from the 256-session cache can require a new registration.

## Tests and SDK v1

Declare `"tests":["smoke"]` and produce a complete flat Node TAP stream in `tests.tap` with `node --test --test-reporter=tap`. No skipped, missing or incomplete tests count as a pass. Use 1–256 required names and/or 1–6 numeric limits. Metrics are listed in declaration order. Last assignment wins. The mobile view omits raw names, values and log text.

The optional SDK example defaults off. Only a trusted host can enable it at startup with `QUEST_GO_ALLOW_TEN_TESTS=1` or plugin config `allowTenTests: true`. Request it explicitly at registration. The tool checks the complete passing TAP count against 10 using the packaged rule. Nine pass individually but fail this extra criterion. An unknown count cannot pass. The caller cannot load code, pick a URL, or supply the count. This check does not detect deleted assertions or establish source authenticity.

```json
{"action":"begin","task":"suite","tests":["smoke"],"rule":"ten-tests"}
```

## 在手机上核对本轮结果

手机连接运行原版桥的 DSH Web 宿主。用上面的命令在宿主测试配置安装本地包，重新加载配置。已有独立 Verifier 可保留，两个工具的轮次不互通。与完整版 `dsh-quest` 分开配置。回退时用相同命令加载保留的 0.1.0 包。卸载仅移除 `dsh-go-quest`。

- 在绑定工作目录的对话里说「先只调用 quest_go_verify 登记 trial，要求 output.csv 非空且 loss 小于 0.1，告诉我本轮相对目录」。使用上方 begin 示例。
- 由正常授权的任务在该目录生成文件与 `metrics.log`。再说「用刚才的 task 和 run 调用 quest_go_verify 的 check，列出失败和无法验证的项」。在插件的「独立验收」查看快照。点产物、测试、指标查看证据要求。重新检查请调用 check，重跑前先 begin。
- 必须至少登记一项测试或数值指标。产物仅接受受支持的单个文件名。文件需本轮新建。缺产物或超限判失败，缺指标、末次值无效或证据不安全时无法验证。失败与待确认可同时出现。缺证时补证或求助，交单由宿主决定。每个会话只保留当前一轮，最长一小时，换目录、重启或缓存淘汰后需重新登记。
- 可选 SDK 示例默认关闭。宿主启动前明确设置 `QUEST_GO_ALLOW_TEN_TESTS=1`，再用上方 suite 示例登记。完整 Node TAP 中 9 项通过仍低于门槛，10 项通过才达标。点选规则不能传代码、网址、文件路径或自报计数。

## Optional Quest connection · 可选连接 Quest

Run Quest on the same computer and user account as DSH. Call `quest_verdicts` for a workflow snapshot. Open a frozen step and refresh after a desktop retry. The status strip and workflow use the local Quest token and loopback GET requests. A missing or unreachable service does not prevent independent checks.

工作流、状态条和多智能体摘要另需 Quest 服务。调用 `quest_verdicts` 查看当前工作区进度，点冻结节点追溯依赖，在电脑修复重跑后点「刷新」。截图和旧卡片是查询时的快照。服务断线时仍可独立验收。无需公开 Quest 端口或向手机传令牌。

## Boundaries · 边界

The bundle includes six unchanged runtime modules from MIT [Verifier 0.4.0](https://github.com/Amano-Tooko/dsh-quest/tree/main/plugins/quest-verifier) and the reviewed count example. It uses only process memory for registration. No lifecycle scripts, automatic rule downloads, arbitrary commands, task control or interception of Hive completion. File timestamps and a fresh folder help reject previous attempts but cannot prevent an adversarial producer from re-creating evidence. Use trusted test producers. This bundle cannot prove provenance or correctness of file contents.

核验在 DSH 主机完成，手机只显示结果。工具不执行命令、不代替生产者生成文件、不自动拦截蜂巢交单。工作区与权限按宿主会话核对。新目录和时间戳不能防止主动伪造证据，产物检查也不能证明内容正确。请保护证据来源。

Node 24.23.0 · DSH 0.3.0-rc.3 / rc.5 · dsh-go-bridge 0.5.0 · MIT
