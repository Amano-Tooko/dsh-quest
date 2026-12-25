# cae-simulation

调用已安装的 cae-lanes 运行 CalculiX 悬臂梁并独立 check。Run the open CalculiX cantilever study and check its outputs with cae-lanes.

依赖 / Requires Node.js 22+ & npm ci (repository root) + Python, cae-lanes 0.6.0, matplotlib, CalculiX / ccx。无需模型密钥 / No AI key.

从仓库根运行 / Run from root

```sh
node examples/04-cae-simulation/run.mjs
```

预期 / Expected PASS 4. 加 `--keep` 打开打印的私有本地链接，回车后清理。默认结束即清理独立临时目录。Append `--keep` to inspect the printed private dashboard link. Enter closes and cleans up. Default runs clean up automatically.

## CalculiX · 开源求解路径 / Open solver

参考 [cae-lanes](https://github.com/Amano-Tooko/cae-lanes) 的安装说明。在 Ubuntu 或 WSL Ubuntu 中准备独立 Python 环境，在同一环境中执行 Node 示例。Windows 需要能在当前终端调用 ccx 或已配置的 cae-lanes 求解器。无需商业许可证。

Use a dedicated Python environment and run the Node example from the same shell. On Ubuntu or WSL Ubuntu install ccx separately. No commercial license is required.

```sh
sudo apt-get install calculix-ccx
python -m pip install "cae-lanes==0.6.0" matplotlib
node examples/04-cae-simulation/run.mjs
```
