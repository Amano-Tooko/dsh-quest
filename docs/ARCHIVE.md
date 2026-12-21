# 产物流转与车道核对（可选参考实现）

> 这一页讲的是**文件协议 + 一个独立参考脚本**（`tools/quest_archive.py`）。
> 它不是 quest 服务的功能，不改 server、不用重启 quest。
> 从长期实战里提炼：子代理 / 子对话的产物默认**未审**，和已审的东西混在一个目录里，
> 压缩上下文之后就记不清谁可信 → 结论会被污染。核心原则是**路径即信任状态，INDEX 即记忆**。

相关模板：[PROJECT.md 模板](../templates/PROJECT.md) · [冒烟 handoff 模板](../templates/handoff-smoke.md) · [组共享记忆模板](../templates/group-memory.md) · [组配置示例](../templates/quest-archive.example.json)

## 一、目录约定

```
<workspace>/out/            待审区：子代理 / 子对话 / quest 节点的产物默认只落这里
<workspace>/out/<group>/    可选：按组隔离（组员只写自己组的目录）
<workspace>/verified/       可信区：只有主对话审核通过才移入，并在 verified/INDEX.md 登记
<workspace>/verified/final/ 终版快照（可选；主对话复制快照，原件不动）
<workspace>/rejected/       隔离区：审错 / 被新版替换的文件移到这里，不删，留证据
```

硬规则（软纪律，工具不强制）：

1. 未在 `verified/INDEX.md` 登记的 `out/` 文件，一律视为**未审数据**，不得写进对外结论。
2. **归档与撤档只能主对话做**；子代理 / 子对话 / 审核员一律无权动 `verified/`。
3. **审核员只读**：只做判断，把结论写入 `_review.json`，不移动、不改写别人的产物。
4. 审核对象是**产物**（报告 / 数据 / 快照），不是模型自述「我做完了」。
5. 被替换的旧版移 `rejected/`，并在 INDEX 写明原因。
6. 中间测试文件（探针脚本、临时 csv、调试图）不进 `verified/`。

`verified/INDEX.md` 每行：

```
文件名 | 关键数值/结论一句话 | 审核人 | 日期
```

## 二、参考脚本 quest_archive.py

放在 `quest/tools/quest_archive.py`（复制到自己工作区也能用）。需要 Python 3.9+，无第三方依赖。
所有命令都可以带 `--ws <工作区路径>`（默认当前目录）。

```sh
python tools/quest_archive.py --ws <ws> status
python tools/quest_archive.py --ws <ws> review  <group> <file> pass --note "指标 +0.02" --reviewer reviewer-A
python tools/quest_archive.py --ws <ws> promote <group> <file> --by <主对话 sessionId>
python tools/quest_archive.py --ws <ws> reject  <group> <file> --reason "对照组泄漏" --by <主对话 sessionId>
python tools/quest_archive.py --ws <ws> whoami [--by <sessionId>]
python tools/quest_archive.py --ws <ws> check [--since-days 7] [--ledger PATH]
```

| 命令 | 谁做 | 做什么 |
|---|---|---|
| `status` | 任何人 | 列各组文件与审核状态（✅通过 / ❌不通过 / ⏳待审） |
| `review` | 审核员 | 写 `<group dir>/_review.json`，只标记不改文件 |
| `promote` | 主对话 | **需 `--by` 主对话 sessionId**；要求已 `pass`；复制到 `verified/` 并追加 `verified/INDEX.md`（已存在则拒绝） |
| `reject` | 主对话 | **需 `--by`**；移到 `rejected/` 并记一行 `rejected/INDEX.md`（重名自动加时间戳） |
| `whoami` | 任何人 | 显示本工作区登记的主对话；带 `--by` 校验是否匹配 |
| `check` | 任何人 | **车道核对（启发式）**：待审文件的文件名 / 相对路径是否在 quest 账本里出现过 |

### 主对话校验（软校验，不是安全边界）

`promote` / `reject` 必须带 `--by <你的 sessionId>`，脚本会拿它和**本工作区登记的主对话**比对：

- 主对话取 `$QUEST_HOME/converge-state.json`（默认 `~/.dsh/quests/converge-state.json`）里该工作区的 `mainSessionId`；没有就退读 `ledger.jsonl` 的 `converge.main` 事件。
- 不匹配 / 没给 `--by` → 直接拒绝（exit 1）。
- 本工作区还没登记主对话（`quest_register_main`）→ 打一行 warn 后放行（否则新工作区没法用）。
- `whoami` 可以看登记的主对话是谁、`--by` 对不对得上。

⚠️ 这是**防误操作**的软校验，不是安全边界：`--by` 是明文，本地文件可以改，真想绕过的人挡不住。要真正硬起来，需要让 quest 服务能验证调用者身份。

### 组配置（可选）

默认只有一个组：`out` → `out/`。要分多个组，在工作区根放 `quest-archive.json`：

```json
{
  "groups": {
    "bass": { "name": "贝斯组", "dir": "out/bass" },
    "chord": { "name": "和弦组", "dir": "out/chord" }
  }
}
```

命令里的 `<group>` 用 key（`bass`）或目录名都行。完整示例见 [templates/quest-archive.example.json](../templates/quest-archive.example.json)。

### check 怎么工作、有什么局限

- 找账本：`~/.dsh/quests/<workdir-key>/ledger.jsonl`（key 的规则与 quest 服务一致，如 `E:\foo\bar` → `E-foo-bar`）；也可以用 `--ledger` 显式指定。
- 候选：组目录里的文件（跳过 `_review.json`、缓存 / 依赖 / venv 目录），**默认只看最近 7 天**修改过的；`--since-days 0` 看全部。
- 判定：文件的**文件名或相对路径**在账本文本里出现过 → 算有对应；否则列为候选「可能绕过了车道」。
- **这是启发式提示，不是定罪**：账本事件不一定写文件名（比如只写了路径的父目录、或者产物由子对话直接写而没有过账）；要人看一眼。真正可靠的留痕仍然靠节点写清楚产物路径。
- 在一个非典型的、`out/` 下堆了大量历史目录的工作区，check 可能列出很多候选；建议新工作区从一开始就保持 out/ 干净，或者分 `--group` 看。

## 三、建议的日常流程

1. 子代理 / 子对话的产物 → 只落 `out/<group>/`（handoff 里写明）。
2. 审核员（只读）看产物 → `review <group> <file> pass --note "..."`。
3. 主对话 → `promote <group> <file>` → 进 `verified/` + 登记 INDEX。
4. 主对话定期 `check` → 有候选就核实是哪个会话产出的（真绕过就提醒该会话：长命令走 quest）。
5. 终版脚本 / 数据由主对话**复制快照**到 `verified/final/`（原件不动），审核员审快照。
