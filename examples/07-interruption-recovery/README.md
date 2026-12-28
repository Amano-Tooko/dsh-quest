# Recover a write after a lost response · 写入后断线交接

Windows, Node.js 22+ and the dependencies of this local Quest checkout. From the repository root, run the following commands separately. Each run creates a fresh temporary Quest home, workspace and loopback HTTP fixture and cleans them up on exit. No AI account, DSH process or remote order system is needed.

在仓库根目录运行。每次创建独立目录、真实 Quest 服务和只监听本机的模拟订单服务，结束时清理。可以把标准输出保存在自己的测试目录复核。

```powershell
node examples/07-interruption-recovery/run.mjs
node examples/07-interruption-recovery/run.mjs --false-claim
node examples/07-interruption-recovery/run.mjs --negative
```

The plan prepares input, records one synthetic order, then generates a report. A failure-only branch also checks the hold. The mock records every POST without deduplication and drops the response. The write script exits zero. The second command also injects a false success marker. Neither can release the report. A read-only lookup returns missing, stale and duplicate results before returning one authoritative record. These are controlled test views, never a suggestion to keep querying until a duplicate disappears. In production a human must resolve conflicting records.

前三步是准备、写入、报告。额外的失败分支用来检查能否绕过暂停。模拟端收一次写一次，落账后主动断连。第一个 `HANDOFF` 逐项列出目标、已确认、未尝试、失败、未知、证据、停留位置和安全下一步。重启后重新从操作记录与任务账本核实。缺记录、错轮、重复记录都要停下，只有人工选定的本轮唯一权威记录能确认。第三条命令演示明确的未生效回执，重启后仍须人决定，不会自行重投。

Expected normal and false-claim result / 前两次的预期末行

```text
PASS restarts=3 prep=1 gateJobs=2 fixer=0 POST=1 GET=4 orders=1 reportJobs=1 reportCopies=1
```

Two gate jobs cover the original attempt and the confirmation run. Only the first can send. A human can read the [recovery contract](../../docs/EFFECT-RECOVERY.md) to adapt this pattern. The included HTTP endpoint, file names, backup process and example identifiers are synthetic.
