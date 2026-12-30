# Contributing to dsh-quest · 参与贡献

[简体中文](#zh) · [First issues](https://github.com/Amano-Tooko/dsh-quest/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22good+first+issue%22) · [Help wanted](https://github.com/Amano-Tooko/dsh-quest/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22)

Try a small verification case before running a full workflow. A useful example shows a normal handoff, an incorrect result and a run with too little evidence to decide.

## Pick a task

Check [open PRs](https://github.com/Amano-Tooko/dsh-quest/pulls) and the latest issue comments before starting. For a listed task, leave a short note with your approach to avoid duplicating someone’s work. A small fix with a reproducer can go straight to a PR. Discuss changes to public interfaces or new dependencies in an issue first.

## Run a focused check

Fork the repository and create a branch from the latest upstream `main`. Run the following from the repository root.

Use Node.js 22 or newer. These [Verifier tests](plugins/quest-verifier/test) use only Node’s built-in modules. You can run them without a model key or a running Quest service.

```sh
node --test plugins/quest-verifier/test/standalone.mjs
node --test plugins/quest-verifier/test/trace.mjs
```

## Send a change

Open one focused PR against [dsh-quest:main](https://github.com/Amano-Tooko/dsh-quest/pulls). Include the issue number, what you observed, what you expected and the exact commands you ran. Mention any skipped checks. English and Chinese are both welcome.

For the service recovery example, run `npm ci --ignore-scripts` in a separate checkout and follow the [Windows example](examples/07-interruption-recovery/README.md). Keep fixtures synthetic, use temporary directories and bind mock services to loopback. Include the expected verdict and downstream side effects, such as the number of writes. Remove tokens, real ledgers and personal paths. See [Verifier contracts](plugins/quest-verifier/CORE.md).

<a id="zh"></a>

## 中文贡献指南

[适合第一次贡献](https://github.com/Amano-Tooko/dsh-quest/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22good+first+issue%22) · [正在征集帮助](https://github.com/Amano-Tooko/dsh-quest/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22) · [中文说明](README.zh.md)

可以从一次验收开始。一个好例子能让读者看懂什么情况下可以交付、什么情况下已经确定失败、什么情况下还缺证据。

### 认领与验证

先看 [已有 PR](https://github.com/Amano-Tooko/dsh-quest/pulls) 和任务下的最新留言。想接手时，在对应 Issue 下说一句准备怎么做，方便大家避免重复。小修复可以带复现步骤直接提 PR。涉及公开接口或新增依赖时，请先开 Issue 讨论。

从上游最新的 `main` 创建自己的分支，在仓库根目录运行上方命令。

需要 Node.js 22 或更高版本。上面的[独立验收测试](plugins/quest-verifier/test)只用 Node 内置模块，无需模型密钥或启动常驻服务。若改动涉及工作流，再按[断线恢复示例](examples/07-interruption-recovery/README.md)在独立副本安装依赖并复现。

### 提交 PR

向 [dsh-quest 的 main 分支](https://github.com/Amano-Tooko/dsh-quest/pulls) 提交一个主题明确的改动。写上关联的 Issue 编号、实际与预期行为、复验命令及未执行的检查。中英文均可。

用合成数据和临时目录，模拟服务只监听本机回环地址。写清预期判定及后续行为，例如写入次数、报告是否启动。不要上传令牌、真实任务账本或个人路径。可查看[验收接口说明](plugins/quest-verifier/CORE.zh.md)。
