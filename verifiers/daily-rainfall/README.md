# Daily rainfall · 日降雨质量

A local SDK v1 example for Node 22+. Install only the verifier and this archive in an empty directory. Both can be generated with the [offline checks](https://github.com/Amano-Tooko/dsh-quest/tree/main/verifiers) in the candidate checkout. The examples use synthetic observations.

在空目录中放入候选版生成的两个本地包。无需服务、账号或数据文件。加上 `--json` 可查看逐轮脱敏回执。

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.4.0-rc.1.tgz ./quest-example-daily-rainfall-1.0.0.tgz
node node_modules/quest-example-daily-rainfall/demo.mjs --json
```

The host imports `{rules}` and calls `createRuleHost().load(rules)`. Supply `rows` as pairs like `[["2024-02-29",1.2], ...]` and `metadata` as `{"unit":"mm"}`. The calendar covers 2021–2025 inclusive, 1,826 UTC dates. A duplicate, invalid date, negative amount, explicit conflicting unit or more than 5% missing fails. An absent or malformed reading, empty series or unknown unit leaves a check unverified. A known failure outweighs an unknown check. The rules establish neither data provenance nor licensing.

逐日记录须为日期与有限非负降雨量的二元数组。单位单独核对。缺失率用整数比较，缺 91 天通过，缺 92 天失败。12 例还覆盖完整数据、重复日期、缺少单位、单位错误、坏行、失败与未知并存、负值、非法日期、缺少闰日和显式未知单位。规则仅核实输入质量，无法证明来源真实性或许可。
