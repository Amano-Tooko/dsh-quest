# Quest Verifier · Changes / 变更记录

Versioned independently of dsh-quest-service. Entries describe source milestones and do not imply an npm publication.

## 0.4.0-rc.1 · Local candidate / 本地候选

- Added the host-only `/sdk` v1 entry point with reviewed rule registration, immutable per-run snapshots, three-way checks, evidence references and current receipt validation. Existing CLI, core, MCP and DSH contracts remain unchanged.
- 增加宿主显式登记、只读复核、超时与错轮保护。独立降雨、网格和作者模板包留在仓库规则目录。严格验收通过临时 Quest 计划演示，未改变服务默认行为。

## 0.3.0 · 2026-12-28

- Added optional host-enrolled Node test integrity checks including failing cases and a protected source tree. 普通必测名上限提升至 256，宿主基线另支持完整平铺套件。
- Added offline audits for host-exported tool traces, repeated writes across runs and authoritative external receipts. Added CLI commands `trace` and `effect`. Preserved the v1 begin/verify contract and DSH entry point.
- Shared one strict numerical sampler and one effect checker with Quest. Budget admission and recovery journals stay in the Quest service package. The local experimental budget subpath is excluded.
- 新增离线轨迹回归、跨轮重复写入检查及外部回执核验。兼容原 DSH、CLI、core、只读 MCP。独立测试和打包，预算执行和恢复留在 Quest。

## 0.2.0 · core / 验收内核

Run-bound JSON v1, JavaScript API, CLI and read-only MCP with a Python example. 引入跨进程核验及独立宿主接口。

## 0.1.0 · DSH

Read-only `quest_verify` for Hive handoffs. DSH 成员使用本轮产物、测试与数值证据生成验收建议。
