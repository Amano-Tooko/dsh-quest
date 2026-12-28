# Quest Verifier

**0.4.0** · [自定义规则 SDK v1](SDK.zh.md) · [规则目录](https://github.com/Amano-Tooko/dsh-quest/tree/main/verifiers)

**兼容 0.3.0** · [独立 API、JSON v1、CLI、Python 与只读 MCP](CORE.zh.md) · [Python 示例](example.py)

[English](README.md) · 简体中文 · [轨迹与外部回执](HOST.md) · [变更记录](CHANGELOG.md) · [测试与发布](RELEASING.md)

用可复查的证据判断本轮是否达标。检查新产物、Node 测试和数值阈值，也能离线核查外部操作回执、写前读取和跨轮重复写入。独立版本，Node 22+，零运行时依赖。交单权由宿主保留，Quest 负责任务协作、调度、预算执行、修复、恢复和通知。

**保护完整测试套件** · [可信宿主接入](SUITE.md) 可在修复前登记全套用例和源码，区分业务修复、用例缺失与需要复核的测试改动。普通必测名只核对所列名称。

## 独立运行

在空目录中运行下面两行。Python 示例依次演示缺产物、缺指标、恰好等于阈值、修正通过及旧轮次失效。

```sh
# 以下使用已发布的基础功能，SDK 需按上方指南使用本地包。
npm install --ignore-scripts dsh-quest-verifier@0.4.0
python node_modules/dsh-quest-verifier/example.py
```

宿主可用 `dsh-quest-verifier/core`，轨迹和回执分别使用 `/trace` 和 `/effect`。通过需本轮身份匹配、传输成功、状态 passed 且 ready 为 true。核验只读。仅跨进程 begin 在工作区外的宿主控制目录创建或替换本轮记录。证据由可信宿主提供，工具无法识别伪造的日志或漏报的调用。

Quest Verifier 面向各类 AI Agent，按预设规则离线核验任务产物、测试结果和数值指标，无需启动 Quest 服务。

**接入方式** · 可使用 DSH 插件、独立 CLI、JavaScript API 或只读 MCP 接口。[体验验收案例](https://amano-tooko.github.io/dsh-quest/?case=verifier)

## DSH 插件

供 [dsh-Go 蜂巢](https://github.com/ccch1mneyyy/dsh-Go/blob/main/docs/design/agent-hive.md) 的 DSH 成员在交单前核对本轮产物、测试和数值指标。只注册一个只读工具 `quest_verify`，检查过程离线运行，无需启动 Quest 服务、填写令牌或安装完整版插件。

**这是给成员的验收建议。** 蜂巢仍允许成员携带失败报告直接调用 `done`。插件不接管蜂巢，不执行命令，不写文件，不代交任务。需要自动拦住下游时，应由 Quest 自己受控的任务使用其支持的验收策略。

## 从源码安装

建议用独立的本机 DSH Web 测试配置。要求 Node 22+ 和 DSH 正常的包管理环境。实测 Node 24.23.0、DSH 0.3.0-rc.3。当前按本地包安装，无需市场或 npm 上架。在仓库根目录运行以下命令。

```sh
npm pack ./plugins/quest-verifier --ignore-scripts
dsh plugin --profile web add --offline ./dsh-quest-verifier-0.4.0.tgz
```

选择实际承载 DSH 成员的 profile。加载该配置后新开成员，确认工具列表有 `quest_verify`。本地包管理器可能需要预先准备缓存。卸载用 `dsh plugin --profile web remove dsh-quest-verifier`，不会清理你的验收资料。无需修改 dsh-Go 或完整版 Quest。

## 从缺产物到验收通过

1. 用蜂巢的 `work` 领任务，DSH 桥中通常显示为 `peers_work`。例如传入 `{"take":"t123ab"}`，请把全文的示例编号换成实际任务编号。**执行前**调用 `quest_verify`，登记本轮约定。

```json
{"action":"begin","task":"t123ab","artifact":"out.json","metrics":["val_loss < 0.1"]}
```

2. 记下返回的 `folder` 和 `run`。在隔离工作区的已授权终端里，将 FOLDER 换成返回的相对目录。这个脚本计算平方误差，故意漏写产物。插件自身不会运行脚本。

```sh
node -e "const fs=require('node:fs'),p='FOLDER'; fs.mkdirSync(p,{recursive:true}); fs.writeFileSync(p+'/metrics.log','INFO: val_loss='+((0.7-0.5)**2))"
```

3. 把 RUN 换成本次编号，再调用 `quest_verify`。脚本虽然退出 0，但应得到 `ready:false`，产物失败，指标通过。

```json
{"action":"check","task":"t123ab","run":"RUN"}
```

先别调用 `done`。可以直接修复，或向 `peers_work` 传入 `{"ask":"缺少产物，可以重新生成吗？","options":["重新生成","暂缓"]}`。求助后结束本轮等待答复。如果无法继续，用 `drop` 并写明原因归还任务。

4. 用相同条件重新 `begin`。使用**新目录**执行修复后的示例，再用新编号 `check`。

```sh
node -e "const fs=require('node:fs'),p='FOLDER',v=(0.7-0.5)**2; fs.mkdirSync(p,{recursive:true}); fs.writeFileSync(p+'/metrics.log','INFO: val_loss='+v); fs.writeFileSync(p+'/out.json',JSON.stringify({loss:v}))"
```

5. **仅在 `ready:true` 时**，将返回的 `report` 原样和简短的 `done` 交给 `peers_work`。以上两项检查通过时的示例如下。

```json
{"done":"已补齐产物，误差达标。","report":{"summary":"Quest checks passed","checks":[{"name":"Artifact","state":"passed"},{"name":"Metric 1","state":"passed"}]}}
```

蜂巢要求 `report` 与 `done` 同传。`passed`、`failed`、`skipped` 分别指通过、失败和未核实。任何一项未通过均不可按本流程交单。简短依据在单独的 `evidence` 中。不要把目录或原始日志塞入报告。蜂巢另用 `made` 登记实际产物。

## 支持的证据和边界

- 至少声明 `tests` 或 `metrics` 中的一项。可另加一个新生成的非空产物。文件名以英文字母或数字开头，扩展名前最多 48 个英文字母、数字、下划线或连字符。支持 json、csv、txt、png、bin、zip、pdf、xml、dat、step 和 stp。禁止保留名、链接、目录和通配符。存在性检查无法判断内容是否正确。
- 测试可加 `"tests":["smoke"]`，把 `node --test --test-reporter=tap smoke.test.cjs` 的标准输出原样保存到新目录的 `tests.tap`。指定 1～256 个互不重复的单层测试名称，每项最多 48 个英文或中文字符、数字、空格、下划线或连字符。要求完整的 Node TAP 13 汇总和指定名称的通过记录。失败、取消、跳过、待办、嵌套套件或重复名称均不予通过。仅文件级通过不够。
- 指标写在 `metrics.log`，例如 `INFO: val_loss=4e-2 accuracy: 0.93`。支持 1～6 条比较式，每条最多 80 字符，运算符可用 `< <= > >=`。指标名最长 31 字符，以英文字母或下划线开头，可含数字和点。忽略大小写，按完整名称取最后一次独立赋值。末值为空、无效、非有限数或缺项都算未核实。报告中的指标编号按声明顺序排列。
- 两种文本文件均要求 UTF-8，每个最多 256 KiB。等待程序结束后再检查。缺产物或实测不达标会失败，证据不完整或不可读不会放行。工具错误需先处理。
- 工具只读会话与本机策略一致的工作区内的 `quest-evidence/<随机编号>/`，不允许自定根目录和起始时间。每会话保留一份约定，实例最多保留 256 份，有效期一小时。重复检查会重新读取。每次重跑都要重新 begin。替换、重启、淘汰或切换工作区后请重新开始。
- 新鲜度依赖随机新目录、创建时间和修改时间，低精度文件系统可能误拒。任务编号和必测项由成员按实际约定提供。工具不能认证任务归属、识别人为重新制作的证据或防御恶意并发改写。请使用可信程序与隔离目录。完成后只清理自行生成的测试材料。

## 开发复验

在仓库根目录把 `DSH_CLI` 设置为已安装 DSH 的 `lib/bin.js`。可选设置 `DSH_GO_ROOT` 指向 dsh-Go 源码目录，实测提交为 `2fd1604`。未设置时跳过蜂巢夹具。

```sh
node --test tests/quest-verifier.mjs
node tools/check-quest-verifier-host.mjs ./dsh-quest-verifier-0.4.0.tgz
```

第二项在 `qa/` 内新建临时 DSH 配置，使用回环地址和合成输入，结束时从临时配置卸载。使用真实 DSH 会话和工具管线，不调用模型。蜂巢采用上游进程内夹具模拟参与者，未覆盖 Android 真机。

[源码](https://github.com/Amano-Tooko/dsh-quest/tree/main/plugins/quest-verifier) · [问题反馈](https://github.com/Amano-Tooko/dsh-quest/issues) · [MIT](LICENSE)
