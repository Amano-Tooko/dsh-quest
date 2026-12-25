# 生态安装与反馈

从源码运行 `node bin/dsh-quest-mcp.mjs install`。已发布包入口是 `npx -y dsh-quest-service install`，本地候选版验收请用源码或本机 tarball。建议使用 Node.js 22 / 24 和 Python 3.12 / 3.13。只访问命令行打印的回环地址。若 3111 被占用，设置 `QUEST_INSTALL_PORT`。无图形环境可设置 `QUEST_INSTALL_NO_OPEN=1`。全部可选组件默认不选。

## 安装范围与回滚

- 安装仅处理勾选项。优先使用 uv，否则使用 venv + pip。Python 包索引依次为 PyPI、清华 TUNA、阿里云，访问镜像会向该镜像请求包名及依赖。GitHub 的 wheel 不经第三方代理。网络受限时可用下方独立命令及组织批准的源。
- 默认根目录为 `~/quest-eco`，可用 `QUEST_INSTALL_ROOT` 指定空目录。每次安装创建全新环境。仅在版本、入口和 CAE doctor 检查完成后切换 `.quest-组件-v1/current.json`。不会搬移虚拟环境。旧版同名目录独立保留。仅能准确识别向导管理的版本，外部环境不会被接管。
- 同版且扩展齐全则跳过。重装可补装扩展，保留已有扩展，拒绝自动降级。升级后请核对「连接客户端」的新绝对路径并手动更新对应条目。旧路径仍可用。回滚可把客户端指回原环境。确认没有程序引用后才手动清理旧环境。异常断电若留下 install.lock，先确认没有安装进程，再移除该锁文件。
- 不修改现有配置，不注册服务，不设置开机启动。Quest Tray 是独立的 Windows x64 可选组件。只复制本地摘要匹配的程序。无匹配文件时请从 [Releases](https://github.com/Amano-Tooko/dsh-quest/releases) 核对版本和校验值。旧托盘目录必须保留或按随附卸载说明先卸载。反馈面板需要 0.13.1 或更高版本的托盘和服务。

## Python 工具

- [cae-lanes 0.6.0](https://pypi.org/project/cae-lanes/0.6.0/) 可独立运行。在独立环境执行 `python -m pip install "cae-lanes==0.6.0"`，按需改用 `cae-lanes[cad,calculix,plate]==0.6.0`。入口为 `cae-lanes-mcp`，运行 `cae-lanes-doctor` 检查依赖。cad 和 plate 需要 Python 3.10–3.14 才包含 build123d。plate 包含 Gmsh Python 包。calculix 安装绘图依赖，求解需另装 ccx。WSL 可选，WSL 可用不代表已安装 ccx。向导区分本机命令与独立环境的 doctor 结果。[三维演示](https://amano-tooko.github.io/cae-lanes/) · [悬臂梁](https://github.com/Amano-Tooko/cae-lanes/tree/v0.6.0/examples/calculix_cantilever) · [开孔板](https://github.com/Amano-Tooko/cae-lanes/tree/v0.6.0/examples/plate_hole)
- [paper-fetch-mcp 0.1.3](https://pypi.org/project/paper-fetch-mcp/0.1.3/) 使用同名命令，扩展 `pdf` 安装 PyMuPDF。仅使用有访问权限的内容。
- [mcp-libre 0.1.0](https://github.com/Amano-Tooko/mcp-libre/releases/tag/v0.1.0) 需要 Python 3.12+，入口为 `mcp-libre`。仅安装指定发布附件并校验 SHA-256。需要文档转换时另装 LibreOffice。Word COM 路径还需要 Windows、Word 和 pywin32。
- [QQ 桥](https://github.com/Amano-Tooko/qq-bridge-work) 仅提供现有 DSH 部署说明。请核对群映射、管理员名单和私信接口权限。未部署时使用 [Quest 通知配置](../README-MCP.md#通知通道可选把回执点名推到你的-im)。不提供上游协议程序，不承诺 Codex 远程控制。

## 客户端

选择工具后核对命令和参数。Codex 与 Claude Code 示例面向 PowerShell，执行前先用 `codex mcp list` 或 `claude mcp list` 确认无重名。Codex 工作流插件需另外按 [源码指南](../README-MCP.md#codex) 安装。Cursor 将单个条目合并进 MCP 设置。DSH 在当前 profile 的 MCP 客户端新增 stdio 服务，命令与参数分开填写。若 Windows 客户端无法解析 npx.cmd，建议使用 node 和安装目录下 bin/dsh-quest-mcp.mjs 的绝对路径。已有服务请核对 QUEST_HOME 和 QUEST_URL，避免启动第二个实例。

## 反馈与支持

从工作台设置、控制台版本区或托盘菜单进入。用户主动打开时才请求公开仓库 Star 数量，至少缓存 6 小时，检查更新复用现有版本接口。GitHub 可见请求来源网络地址。评分只保存在同一 Quest 数据目录的 `.support-v1.json`，另存缓存、使用日计数与提醒选择。支持提示仅在主动打开面板时出现，首次打开不提示。多节点计划成功、当前工作区账本累计至少 20 次成功执行或使用满 8 个自然日之一即可，存在异常时抑制。默认一次，选择稍后再说至少间隔 30 天，最多两次。评分不自动附加。编辑后点击前往 GitHub 会把草稿放进地址栏，请勿粘贴私人信息。最终提交与点星由用户自行完成。

## English

Run `node bin/dsh-quest-mcp.mjs install` from a checkout or use the installed CLI. Select only the components you need. Python packages are installed in separate environments under QUEST_INSTALL_ROOT. Index fallback uses PyPI, TUNA and Aliyun. The LibreOffice adapter uses a pinned GitHub wheel. Validate the new entry point before editing your client configuration. Keep the old environment for rollback. No automated MCP registration, QQ deployment, startup or service replacement occurs. Open Feedback & Support from Settings or the tray menu. Ratings stay local. Edit and review drafts before opening GitHub.
