# Quest Verifier rule directory · 验收规则目录

[SDK v1](../plugins/quest-verifier/SDK.md) · [中文接入](../plugins/quest-verifier/SDK.zh.md) · [Source / 源码](https://github.com/Amano-Tooko/dsh-quest) · [Issues](https://github.com/Amano-Tooko/dsh-quest/issues)

The host imports a reviewed local package and registers its rules. This directory is a source index for review. No discovery service, automatic installation or third-party execution is enabled. All entries here use synthetic data, MIT and SDK v1. The example names are private placeholders with no npm publication implied.

宿主审核包后显式导入并登记规则。这里仅提供源码索引，不自动发现、安装或运行第三方规则。下列示例均使用合成数据，采用 MIT 许可证及 SDK v1。包名仅供本地安装测试，未申请或发布到 npm。

| Local package / 本地包 | Rule IDs / 规则 | What it checks / 检查内容 |
| --- | --- | --- |
| [Daily rainfall](daily-rainfall/) | `example.rain.calendar`, `example.rain.unit` | Five years of daily coverage and units · 五年逐日覆盖率和单位 |
| [Mesh convergence](mesh-convergence/) | `example.mesh.stability` | Three synthetic response levels · 三层合成网格响应变化 |
| [Author template](author-template/) | `example.template.count` | One count threshold · 单项计数阈值 |

## Reproduce offline · 离线复验

Run at the repository root with Node 22+ and npm. The first command needs no Quest service or root dependencies. It packs four local archives, checks their manifests and installs only those archives into a new directory with an empty cache. Find the file lists, SHA-256 sums, synthetic checks and receipts in the printed `qa/sdk-*/` directory. The second command adds the disposable Quest integration test and requires root dependencies.

在仓库根目录使用 Node 22+ 与 npm。第一条命令无需 Quest 服务或主包依赖，打包后用全新缓存安装四个本地包，输出所在目录含 `packages.json`、`rain.log`、`mesh.log`、`template.log`。第二条另需已安装主仓依赖，增加临时 Quest 实例和 `gate.log`。两条均使用独立目录。

```sh
npm --prefix plugins/quest-verifier run test:sdk --offline
npm --prefix plugins/quest-verifier run test:sdk --offline -- --gate
```

## Submitting rules · 投稿与版本

1. Copy the template into your own package. Choose an ID namespace you control, a stable rule version and a separate package version. Change the rule version whenever a criterion, interpretation, input, reason or result changes. Record SDK compatibility and migration notes. Never silently reuse a version with different code.
2. Propose a documentation change to this index with repository and release links, maintainer, license, exact versions, archive digest, input contract, privacy limits, positive, negative and unknown fixtures, and offline test commands. Do not include production captures. Reviewers should inspect the source, distribution, dependency graph and expected effects before listing.
3. A listing grants no execution rights. Hosts pin the reviewed archive and dependencies, validate hashes and decide how to isolate their code. Future npm publishers must verify package ownership, remove the local private flag in their own package and review the packed files. Keep the SDK as a peer.

复制作者模板，在自己控制的命名空间下定义规则。包版本、规则版本和 SDK 协议分别维护，判据、输入、解释或结果变化时升级规则版本并写明迁移方式。投稿建议通过目录文档变更附源码、发行链接、维护者、许可、精确版本、包摘要、数据约定、隐私边界、三态合成用例及复验命令。审阅时核对源码、包内容、依赖与副作用。收录不授予执行权限。宿主固定并复核受信包及依赖，按需隔离。未来如通过 npm 分发，先确认包名所有权，在自己的包中移除本地私有标记并审核文件，保留 SDK 同伴依赖。
