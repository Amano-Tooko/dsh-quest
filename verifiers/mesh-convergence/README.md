# Three-level mesh response · 三层网格响应

A synthetic SDK v1 example for Node 22+. Copy both local archives into an empty directory. 在空目录中用两个本地包离线复测，无需求解器或商业软件。

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.4.0-rc.1.tgz ./quest-example-mesh-convergence-1.0.0.tgz
node node_modules/quest-example-mesh-convergence/demo.mjs
```

Register the exported `rule` and provide `levels` in coarse-to-fine order, e.g. `[[4,90],[2,99],[1,100]]`. Each pair contains size and response. Sizes must be positive and strictly decrease. The final absolute response change must shrink or be zero and be at most 1% of the absolute final response. Incomplete data and a zero reference are unverified. Six fixtures cover all outcomes. This checks an illustrative numerical condition only.

三个数对依次给出网格尺寸与响应值。尺寸须为正且严格递减，最后一次绝对变化需缩小或归零，且不超过最终响应绝对值的 1%。缺层或分母为零时无法核实。六组合成数据只检验示范判据，不能据此证明工程模型正确或网格已普遍收敛。
