# Quest × dsh-Go 只读预览

手机连接电脑的 DSH Web 对话即可进行独立验收。查看工作流时插件另在电脑上访问 Quest 的回环地址。手机自己的 localhost 指向手机。能从星空组网打开工作台，只能证明网页可达。

## Quest 手机只读候选包

[主机安装与卸载](../plugins/dsh-go-quest/README.md) · [复现与验收](DSH-GO-CANDIDATE.md)

独立包 `dsh-go-quest` 0.4.0 注册 `quest_go_verify` 和 `quest_verdicts`。前者可独立核对本轮产物、Node TAP 和指标，后者查询 Quest 工作流。下文的 `quest_status`、Web 插件及可选工作台链接属于原有完整版。已有 `dsh-quest` 的用户请保留原配置，另用隔离主机配置试用。独立验收不需要服务，可以与 `dsh-quest-verifier` 的 `quest_verify` 共存。各入口的轮次相互独立。

## 对话中的入口

- 让助手「调用 quest_verdicts 查看当前工作区验收，不派单」。它只在明确查询时读取一次 `/api/status?ui=1&peek=1`，返回工作区汇总与当前计划前 6 项，不清空未读，不改 progress.md。它不读取 Codex 私有回执。
- `quest_status` 保留原来的文本、未读消费及明细落盘行为。两种工具都通过 presentationMeta 返回当次快照，无按钮、推送及任务控制。使用其他目录的显式查询不给当前会话生成卡片。
- 运行统计 running，等待统计 pending 和 ready，失败统计 failed 和 timeout，不计草稿和冻结。本分支的卡片和面板共用工作台缓存的当前批次快照，包含没有 jobId 的前置失败。按重判或结束时间排序，最新时间并列或有结论缺少时间时显示未知。原因来自固定判定词表。旧服务的工具卡只能按已有状态行汇总。
- 工具卡的节点信息使用本次计划内的编号与固定名称，隐藏原始 ID。原有概览面板允许显示简短的任务标题、待办和下一步，过滤路径及常见凭据格式，隐藏节点 ID、进程名、命令行和日志。不要把敏感内容写进标题。既有工具的参数、文本和会话历史仍遵循 DSH 自身规则。需最小披露时优先用无参数的 `quest_verdicts`。

## 工作流节点与验收

在对话中发送「请只调用 quest_verdicts，查看当前计划节点、执行结果和验收，不派单」。有桥时从对话详情的“插件”页签或聊天面板打开 **Quest · 工作流**。支持 `composer.docks` 的 App 可手动固定 **Quest · 进度**，展开后选“查看工作流”。生成期间原生待办与活动栏优先，不能保证入口始终可见。未接管蜂巢看板，未添加派发、审批、重试或暂停操作。

- 上方数字为整个工作区，含快速单发。进度分母仅含当前 Plan 声明的节点。完成、满足明确验收条件、冻结分别统计。只交报告、待主对话验收和仅凭退出码完成均不计入“验收通过”。
- 工作流面板每页 6 项，按依赖顺序显示前 120 个节点，总数按全计划计算。点击一行查看退出码、耗时和前置状态。每行列出至多 4 条依赖和超出时的总数。未知名称一律显示“节点”，编号仅在本次计划内使用。
- 例如 `#02 求解` 退出 0 但缺少指定标记，`#03 报告` 显示“已冻结，依赖 #02 失败”。只有等待状态时仍显示等待。缺权限、工作区无法匹配或计划数据不足会清空面板并说明情况。
- 查询和手动刷新才读取节点快照。查看详情、翻页、停靠等均使用已有数据。WebSocket 传递界面状态，不代表后台任务会主动推送。工作区切换后重新查询。仅有工具卡时仍可看首屏。

## 手机快捷面板

点击输入框上方的 Quest 状态条。使用宿主原生底部面板，滚动和收起手势由 App 提供。支持 tabs 的宿主分栏显示，旧客户端按顺序排列。

- **任务**展示当前状态、最近验收、最多 5 个运行任务、4 个待处理项和 4 条完成或回执动态。运行数包含待验收。历史事件不关联当前批次日志。
- **资源**展示已匹配的工作区 Python 进程及整机 GPU 数据。无法匹配时工作区占用显示未知。
- **待办**展示当前工作区任务摘要及下一步，最多 8 项。

后两页使用[工作台的可选 DSH 适配器](../lib/workbench-plugins.mjs)。电脑端 Quest 需要启用对应的 workbench.resource 和 workbench.summary，配置回环 workbench.origin 及服务端 QUEST_WORKBENCH_DSH_COOKIE。仅在面板订阅时按需请求，通常每 30 秒更新，全部不可用时等 60 秒再试。没有可用数据源的标签隐藏。查看任务无需配置插件。未配置受支持的 HTTPS 地址时不显示网页按钮。

## 宿主桥

可选桥通过 ctx.inject 注册。会话调用上述工具时，仅当 agent.id 和 session.header.id 都存在且一致才绑定绝对 cwd。身份失配或目录缺失时清空可识别的相关绑定并停止订阅查询。两项 ID 都缺失时无法定位旧会话，本次调用不给出卡片。不同 ID 隔离，绑定仅驻留内存，最多保留 256 条。若宿主在同一 ID 下静默改变 cwd，桥只传 ID，须再次调用工具刷新绑定。切换项目建议使用新会话。进程重启后重新查询。

状态条和 sheet 共享一个订阅，仅在有订阅时查询。首次取只读紧凑快照，此后每 10 秒检测版本签名，有变化才取新值。失败后清除旧数值，20 秒起指数退避，最多 120 秒。取消后中止 HTTP、丢弃迟到结果。使用本分支的 Quest 服务和声明绝对 workspace 的 Plan 才能验证面板范围。发布版 0.14.1 与 0.14.3 缺少原概览所需的 go 快照扩展，可配合本地新版插件，使用工具卡和独立的“工作流”快照面板。无桥或中转连接只依赖对话历史。SSH 需要兼容桥和隧道，HTTP 路由和 WebSocket 需分别验证。WebSocket 断开时 App 可能保留上次快照，请重新调用工具核对。

可选的电脑端环境变量 `QUEST_DSH_GO_WORKBENCH_URL` 仅接受用户指定 HTTPS 根路径或 /workbench/，不接受账号、查询串和片段。打开动作由 App 每次确认域名。仅有 HTTP 时沿用已有书签，不给 Quest 新开监听端口。不要在 URL 中放凭据。

## 本地复核

在独立检出目录执行，需 Node 24.23 和空闲的 32189 端口。

```sh
npm ci --ignore-scripts
npm ci --prefix dsh-plugin --ignore-scripts
node tools/check-dsh-go.mjs
node tools/check-dsh-panel.mjs
node tools/check-dsh-late-cards.mjs
node tools/check-dsh-pack.mjs
node tests/workbench.mjs
node tests/workbench-identity.mjs
node tests/status-inbox.mjs
```

独立插件打包使用 `npm pack ./dsh-plugin`，保留 prepack 和 postpack 脚本。打包时临时复制仓库根目录的 PLAN-TEMPLATE.md，打包后清理。离线安装测试需要 npm 缓存包含插件依赖。

脚本只启动临时 Quest，用合成账本和模拟的 DSH 会话注册工具。输出 qa/go-preview 下的 card.json、sheet.json、data.json 和 strip.json。用 dsh-Go 源码目录下的官方工具验证，以下路径用绝对路径替换。

```sh
node sdk/plugin-kit/bin/check.mjs /quest/dsh-plugin --load
node sdk/plugin-kit/bin/check.mjs /quest/qa/go-preview/card.json
node sdk/plugin-kit/bin/preview.mjs /quest/qa/go-preview/card.json --out /new/card
node sdk/plugin-kit/bin/preview.mjs /quest/qa/go-preview/sheet.json --data /quest/qa/go-preview/data.json --out /new/sheet
```

原生 PNG 需要完整 Flutter 工程、字体和依赖。面板预览使用 HTTPS 入口示例，链接仅指向 example.org，不涉及真实环境。

## 离线样例及原版桥验证

先按上文安装项目与插件依赖。在 Windows 上用下列命令跑一次独立脚本验收。参数可省略，默认使用本分支服务。提供 dsh-Go 源码目录时加载原版 NativeCore 检查协议。再提供本地 DSH CLI 路径时启用真实 Web 宿主及原版桥，需可从 CLI 解析 `ws`。测试仅监听回环地址，使用临时凭据与合成会话，无需模型或手机。

```powershell
$cli = Join-Path $env:APPDATA 'npm/node_modules/@deepseek-ai/dsh/lib/bin.js'
$go = 'qa/q2-upstream'  # 已检出的上游源码，含 runtime/bridge 与 sdk/plugin-kit
node tools/check-dsh-flow.mjs server.mjs $go $cli
```

如需复核已发布服务，先把 npm 包安装到隔离目录。以下第一行需要 npm 缓存或网络。已备好依赖时跳过。

```powershell
npm install --prefix qa/q2-releases --ignore-scripts --no-audit --no-fund q141@npm:dsh-quest-service@0.14.1 q143@npm:dsh-quest-service@0.14.3
node tools/check-dsh-flow.mjs qa/q2-releases/node_modules/q143/server.mjs $go $cli
node "$go/sdk/plugin-kit/bin/check.mjs" qa/go-q2/0.14.3/tool-meta.json
python tools/export-dsh-flow.py 0.14.3
node "$go/sdk/plugin-kit/bin/check.mjs" qa/go-q2/preview-view.json
```

可将 q143 换成 q141。检查 `qa/go-q2/<版本>/checks.json`、`snapshot.json`、`recovered.json`、`denied.json` 与 `empty.json`。脚本用真实进程演示退出 0 但验收失败、下游冻结及修复恢复。前置失败单列在 `preflight-synthetic.json`，这项是协议夹具。

跨组件离线交接采用 `preview.png` 与 `report.md`。可选导出步骤需要 Python Playwright 与本机 Chrome。它只读取指定合成样例结果。数据图并非 Flutter 截图。独立面板文件 `preview-view.json` 内嵌小图与简报，同步约束 data URI 及整份视图的大小。不能用本机文件路径作为 App 图片地址。首版不扫描 CAE 目录，不自动附加工程文件。真实 CAE 产物需要单独确认来源、对应批次与脱敏情况。

## Windows 宿主联调

本轮本地验证使用 DSH 0.3.0-rc.3、同版本 @deepseek-ai/dsh-tools 和官方 dsh-go-bridge 0.5.0。早期工具库在该 DSH 宿主内会因 CallId 导入失败而无法激活，单独的 SDK 检查不能覆盖该错误。其他宿主版本需要另测。

同一会话切换目录或身份失效时，撤销此前的只读请求。已发出的 quest_status 仍按旧行为完成一次读取，不因切换自动重试。两种工具都抑制失效请求返回的旧卡片，包括切换后又回到原目录的情形。已经写进历史的工具卡仍保留。

## 手机验收清单

1. 在隔离测试账号或虚拟机上启动本分支 Quest 和电脑 DSH，使用独立 DSH_HOME、测试 profile 及合成 Plan。只给测试插件配置同机 baseUrl 和匹配的测试 token。测试凭据留在电脑上。
2. 在电脑执行 `dsh plugin --profile quest-go-lab add /absolute/path/to/dsh-plugin`，用这个 profile 运行 DSH。保留插件源目录。不要与已加载的另一份 Quest 插件并装。依赖按本地插件安装，核心 npm 包不含此目录。
3. 手机连接该电脑 DSH，在 Plan 所在目录新建会话，先查 quest_verdicts，再查 quest_status。检查卡片、文本和未读保留情况。生成回复时状态条可能让位。手动固定进度面板，在生成期间确认能否展开，实际点击失败节点和冻结节点，刷新后检查恢复情况。
4. 在有桥连接点状态条查看面板，换到第二个测试会话，确认无第一组数字。中转只看工具卡。分别断开测试服务、WebSocket 和隧道核对降级，恢复后重新查询。不要断开生产服务。
5. 分别用空配置、HTTP 和无凭据 HTTPS 测试工作台入口。HTTPS 应能取消确认。结束后只卸载测试 profile 下的插件。

协议参考 [主机覆盖](https://github.com/ccch1mneyyy/dsh-Go/blob/main/docs/plugins/hosts.md)、[插槽](https://github.com/ccch1mneyyy/dsh-Go/blob/main/docs/plugins/slots.md)、[动作](https://github.com/ccch1mneyyy/dsh-Go/blob/main/docs/plugins/actions.md)、[原生预览](https://github.com/ccch1mneyyy/dsh-Go/blob/main/docs/plugins/preview.md)。
