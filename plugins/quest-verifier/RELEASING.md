# Maintaining dsh-quest-verifier · 独立维护

Use this directory in the dsh-quest repository. Keep the DSH default export, subpaths, bin, patch ID and MIT license stable. Change the version here and update the two READMEs, CORE guides and CHANGELOG together. Keep JSON v1 compatible or explicitly version a new contract. No service version bump is needed for a standalone release.

在同一仓库维护插件自己的版本、变更记录、双语说明和文件白名单。默认 DSH 入口和 v1 契约保持兼容。独立升级无需修改主包版本。

## Local checks · 本地检查

Run from the repository root with Node 22+ and npm. Only the last command keeps a tarball. The first two checks require no root install, DSH or Quest service.

从仓库根目录运行。前两项无需安装主仓依赖。第二项在临时目录离线安装并验证打包白名单、导出、失败路径和只读性。最后一项保留用于交验的包。

```sh
npm --prefix plugins/quest-verifier test --offline
npm --prefix plugins/quest-verifier run test:pack --offline
npm pack ./plugins/quest-verifier --offline --ignore-scripts --json
```

Record the exact filename and SHA-256 (PowerShell `Get-FileHash -Algorithm SHA256 -LiteralPath ./dsh-quest-verifier-0.4.0-rc.1.tgz`). Inspect the manifest. Exclude logs, sample runs, test profiles, deployment secrets, server code and native binaries.

## Rule SDK · 自定义规则

From the source root, `npm --prefix plugins/quest-verifier run test:sdk --offline` packs and installs the candidate and three separately maintained examples into a clean directory. Inspect `packages.json` and the synthetic receipts. Add `-- --gate` for an isolated strict plan when Quest dependencies are installed. The examples stay private and outside the Verifier archive. Pin audited package hashes separately from the rule declaration digest.

SDK 独立规则包不随主包发布。上述命令生成全新的离线安装、文件清单和哈希，附加参数可验证严格验收。升级前分别审阅包内容、规则版本、协议兼容与信任边界。

## Integration · 联合复验

With root dependencies installed, set QUEST_VERIFIER_PACKAGE to the absolute path of an extracted installation, DSH_CLI to the DSH CLI JavaScript file and DSH_GO_ROOT to the upstream fixture checkout. Use isolated local test roots and free test ports. Quest budget tests need a Node build with node:sqlite.

```sh
node --test tests/quest-verifier-core.mjs tests/quest-verifier.mjs tests/quest-trace-budget.mjs tests/effect-recovery.mjs
node tools/check-quest-verifier-host.mjs ./dsh-quest-verifier-0.4.0-rc.1.tgz
node tests/strict-success.mjs
node examples/07-interruption-recovery/run.mjs
```

Quest packages the shared checks.js, effect.mjs and roots.js from this directory. If any change, also pack the service independently, compare the bundled modules and rerun the recovery example from the installed service. Do not rely on a sibling checkout. Mark skipped optional integrations explicitly.

联合复验需主仓依赖、隔离目录和空闲端口。设置上面的三个环境变量，使用临时 DSH 配置验证共存与卸载。共享规则有变更时还要独立打包主服务，核对三个共享模块并从安装包运行恢复示例。未测的可选项必须明示。

## Authorized releases only · 仅限获准的正式发布

After independent review, confirm package ownership, the unused version and exact hash of the reviewed archive. Publish only that Verifier archive from the release environment. Check a clean registry install and record the version and digest separately. Roll back by pinning the previous known-good Verifier archive and restarting only its host. Old hosts must decline checks they cannot perform.

独立通过后核对发布账号、未占用版本和已验包哈希。仅在获准时发布该插件包，重新下载安装并记录版本与摘要。回退时固定之前验证过的插件版本，仅重载相应宿主。旧版缺少核验能力时应停止交单。
