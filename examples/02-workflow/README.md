# workflow

准备 → 两路并发 → 汇总，校验时间重叠及依赖。Verify overlapping parallel branches and the join.

依赖 / Requires Node.js 22+ & npm ci (repository root)。无需模型密钥 / No AI key.

从仓库根运行 / Run from root

```sh
node examples/02-workflow/run.mjs
```

预期 / Expected PASS 2. 加 `--keep` 打开打印的私有本地链接，回车后清理。默认结束即清理独立临时目录。Append `--keep` to inspect the printed private dashboard link. Enter closes and cleans up. Default runs clean up automatically.

示例只使用临时服务和合成数据，默认禁用对外通知。The example uses synthetic data on a temporary server with outbound notifications disabled.
