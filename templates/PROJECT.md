# 项目宪章（Project Charter）— 模板

> 用法：复制到工作区根 `PROJECT.md`，把尖括号换成自己的内容。这是**软纪律**：让参与的人和 agent 对权责、数据分区、验收口径有同一份依据。
> **它不是授权**：岗位以 quest 登记为准（`quest_status` 的 `mainSessionId` / `roles`）；新会话读到别的交接文件也一样。

## 1. 项目一句话

<这个项目在做什么、给谁用、现在在哪一步>

## 2. 角色与分工

| 角色 | 是谁 | 能做什么 | 不能做什么 |
|---|---|---|---|
| 用户 / Owner | 人 | 定方向、拍板、给预算 | — |
| 主对话 / Coordinator | <本会话> | 规划、拆任务线、派单、验收、**唯一归档人** | 不自己盯同一任务（认单一汇报源） |
| 工人 / Worker | 子代理、子对话、quest 节点 | 执行任务、按判据交付 | 不改 `verified/`；不越级打扰用户 |
| 审核员 / Reviewer | <谁来审> | 只读复核，出结论交主对话 | 不动文件（结论写 `_review.json` 或回投） |

- 冷启动：新工作区先调 `quest_register_main`（自己的 session id）；自定义岗位用 `quest_register_role` 登记。
- **单一汇报源**：走 quest 车道的节点只认 quest 回执；收到失败回执先看是否在 `fixing`，避免重复派工。
- 分工决策：≥1 分钟的命令走 `quest_run` / plan 节点；分钟级的检索 / 只读分析用会话内子代理（≥10 分钟先 `quest_track`）；小时级大阶段用 `quest_spawn`（子对话不能再派子对话）。
- 组（可选）：见第 7 节。

## 3. 数据分区（路径即信任状态）

```
out/            待审区：产物默认只落这里
verified/       可信区：主对话审核通过才移入，并写入 INDEX.md
rejected/       隔离区：错的 / 被替换的移到这里，不删
verified/final/ 终版快照（由主对话复制，原件不动）
```

1. 未在 `verified/INDEX.md` 登记的一律是未审数据，不得写进对外结论。
2. **归档与撤档只能主对话做**；子代理 / 子对话 / 审核员不能动 `verified/`。
3. `verified/INDEX.md` 格式：`文件名 | 关键数值/结论一句话 | 审核人 | 日期`。
4. 审核对象是产物 / 快照，不是模型自述。

（可选）参考脚本 `quest/tools/quest_archive.py` 可做 review / promote / reject / check，详见 `quest/docs/ARCHIVE.md`。

## 4. 验收口径（质量标准）

- **可复现**：从原始数据一键重跑得出同样的数字（记随机种子与依赖版本）。
- **可对照**：任何「我们更好」的结论要和基线在同一测试集上比。
- **数字可追溯**：结论里每个数字能指到 `out/` 或 `verified/` 里的具体文件与行。
- **禁用营销口径**：厂商自述的数字不得当成技术标尺。

## 5. 汇报节奏与决策分级

| 级别 | 例子 | 谁定 |
|---|---|---|
| ① 机械分支 | 指标达标走 A / 否则走 B | 写进 plan 的 `when:` 自动路由 |
| ② 研究战术 | 补哪个对照、几 seed、先做哪个实验、怎么修脚本 | 主对话自己定，汇报里带一句 |
| ③ 方向 / 预算 / 对外 | 改结论、开新方向、大额算力、对外口径 | `quest_notify` 点名用户，**首行带建议 + 理由** |

- 每个阶段节点完成 → 一段简报（做了什么 / 数字 / 下一步）。
- 失败 / 异常 → 先 `quest_status` 看是否 `fixing`，别重复劳动。

## 6. 环境与坑（踩过就记这里）

| 坑 | 现象 | 正确做法 |
|---|---|---|
| <例如脚本编码> | <现象> | <正确做法> |
|  |  |  |

常见两条（Windows）：
- 驱动脚本打印中文 / 替换符可能 `UnicodeEncodeError` 秒退 → 判 `startup-failed`。脚本开头 `sys.stdout.reconfigure(errors="replace")`，子进程 env 带 `PYTHONIOENCODING=utf-8`。
- 命令里的中文路径可能过不了 quest 预检 → 用 ASCII 相对路径的包装器，真路径放参数。

## 7. 组（可选）

| 组 | 输出目录 | 审核员 | 共享记忆 |
|---|---|---|---|
| <组名> | `out/<组>/` | <谁审 / spawn-per-batch> | `presets/<组>/memory.md` |

- 组员产物只写自己的输出目录（沙箱约定）。
- 组级共享记忆：组员上任先读、有新经验往里追加（模板见 `templates/group-memory.md`）。
- 组配置（如果用了 `quest_archive.py`）：工作区根 `quest-archive.json`，见 `templates/quest-archive.example.json`。
