# Quest Verifier 0.4.0-rc.1 · 宿主接入

[English](CORE.md) · [DSH 兼容说明](README.zh.md) · [JSON Schema](schema.json)

Verifier 支持 Node 22+，无运行时依赖。原包名和 DSH 默认入口保持不变。任务归属、判据选择、程序执行和最终交单由宿主负责。内核不执行命令，无法强制阻断其他系统的完成操作。

## 快速复现

在源码根目录执行 `npm pack ./plugins/quest-verifier --ignore-scripts`。把本地包放入空目录，在该目录运行以下命令。[Python 3 示例](example.py) 在临时工作区逐次启动独立进程，也会检查重复复核和旧轮次失效。

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.4.0-rc.1.tgz
python node_modules/dsh-quest-verifier/example.py
```

```text
missing output failed exit 1
missing measurement unverified exit 2
equal to limit failed exit 1
repaired passed exit 0
```

## JavaScript 导入

```js
import { createVerifier } from 'dsh-quest-verifier/core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const workspace = process.cwd(); // Run inside a disposable job workspace.
const verifier = createVerifier({workspace});
const task = {schemaVersion: 1, task: 'fit-01'};
const a = await verifier.begin({...task, metrics: ['val_loss < 0.1']});
if (a.status !== 'begun') throw Error(a.code);
const folder = join(workspace, a.folder);
await mkdir(folder, {recursive:true});
await writeFile(join(folder,'metrics.log'), 'INFO: val_loss=0.04\n');
const v = await verifier.verify({...task, run:a.run});
console.log(v.status, v.ready); // passed true
```

绝对路径由可信宿主传入。只传 `workspace` 时需要保留同一个内核实例，内存最多保留 256 个任务。跨进程时使用 `createVerifier({workspace, stateDir})`。两种方法均返回 Promise，底层文件读取有大小限制。DSH 仍按会话隔离，保留原 `quest_verify` 的 begin/check 调用和蜂巢 report 格式，未核实映射为 skipped。

## CLI 与 JSON v1

工作目录必须为获准的本机工作区。宿主先在工作区外建一个私有同级状态目录。依次调用 `quest-verifier begin --state-dir 绝对目录` 和 `quest-verifier verify --state-dir 绝对目录`。若未设置 PATH，可用 `node 包内的cli.js` 启动。通过标准输入传一个 UTF-8 JSON 对象，最多 16 KiB，写完关闭输入。标准输出返回一个 JSON 对象。以下为两次请求示例，第二次需要使用第一次实际返回的 run。

```json
{"schemaVersion":1,"task":"fit-01","tests":["smoke"],"metrics":["val_loss < 0.1"],"artifact":"result.json"}
```

```json
{"schemaVersion":1,"task":"fit-01","run":"0123456789abcdef0123456789abcdef"}
```

任务编号区分大小写，最多 64 位，由英文字母或数字开头，可含点、下划线和连字符。一个状态目录内要保证编号唯一，必要时加上所属者前缀。至少指定一项具名测试、数值指标或[宿主保护基线](SUITE.md)。基线和必测名不可混用。文件名、UTF-8 TAP 和指标格式见[证据说明](README.zh.md#支持的证据和边界)。JSON Schema 描述数据结构，运行时另查数值范围、文件名、工作区和时效。

| status | ready | 退出码 | 宿主处理 |
| --- | --- | --- | --- |
| begun | false | 0 | 保存 run 和相对目录 folder，交给获准的生产程序写入证据。 |
| passed | true | 0 | 全部必测项通过。 |
| failed | false | 1 | 必需产物缺失或为空、测试失败、指标不达标。 |
| unverified | false | 2 | 未实测到失败，但证据缺失、过期、不完整、格式不支持或不安全。 |
| error | false | 3 | 输入无效、状态读取失败、身份不符或轮次不可用。 |

复核结果含 run 与按声明顺序排列的 checks，每项含 name、state、reason。同时有失败和未核实项时整体为 failed，单项仍独立呈现。错误通过 code 返回类别。宿主需要确认通信成功、返回合法 v1、run 与本轮相符、status 为 passed 且 ready 为 true 后再交单。超时、版本不符、损坏响应一律停止。单凭退出 0 不能放行。

## 只读 MCP

在相同工作区通过 stdio 启动 `quest-verifier mcp --state-dir 绝对目录`。由宿主先用 CLI 或 API 登记本轮。唯一工具 `quest_verify` 只接受上述第二个请求，不接受 action、路径或判据。structuredContent 和 JSON 文本均为 v1 结果。调用错误会设 isError=true，未通过的检查仍是正常工具响应。无网络监听。已用官方 Node MCP 客户端 1.30.0 验证。

## 可信边界

- 每次 begin 分配此前不存在的 `quest-evidence/<run>/`，编号绑定工作区及状态目录身份、任务、时间、随机数和完整约定。编号仅用于关联，不能用于认证。新一轮成功登记后同任务旧轮失效。重试须重新 begin，登记失败立即停止。有效期一小时。每次复核重新读证据并再次检查当前记录。
- 持久模式只由 begin 在专用状态目录原子写入小文件，内容含任务编号、声明名称、阈值和轮次信息。状态目录与工作区不能相互嵌套。宿主负责确保生产程序无权改写状态，目录位置不能来自模型参数。每任务一份记录，不自动清理。所有调用完成后可清理专用状态目录。验收器不写入证据工作区。
- 在隔离的本地文件系统中等生产程序完成再验收。无法抵御恶意并发写入、恢复旧状态备份、伪造测试报告、重新写出带新时间戳的旧数据或编造指标。工具只验证文件证据，程序身份、进程退出和结果内容的业务正确性需由宿主另行保证。只对可信客户端提供 MCP。
