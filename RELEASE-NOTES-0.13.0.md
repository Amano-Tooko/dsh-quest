# Quest 0.13.0 · 工作台与桌面托盘 / Workbench and tray

[在线演示](https://amano-tooko.github.io/dsh-quest/) · [Live demo](https://amano-tooko.github.io/dsh-quest/en/) · [Windows x64 ZIP](https://github.com/Amano-Tooko/dsh-quest/releases/download/v0.13.0/QuestTray-0.13.0-win-x64.zip)

## 中文

**[升级前请先保存旧服务未读通知，再停服](https://github.com/Amano-Tooko/dsh-quest/blob/v0.13.0/docs/UPGRADE-0.13.md)**

使用 `npm install -g dsh-quest-service@0.13.0` 更新全局安装。先等任务结束并备份数据目录，再重启对应服务和 MCP 客户端。回滚请将版本改为 0.12.2 并退出托盘。

- 新工作台提供任务、异常、工作流、统计与资源视图，保留旧控制台。预览可直接打开本地 workbench/index.html。
- 最近动态按账本中的派发顺序和执行标识关联。重试、归档和延迟回执不再把旧成功记录指向新失败任务。批次无法确认时只显示记录。日志请求重新核对执行身份。
- Windows 11 x64 可选原生托盘支持服务发现、连接向导、记住选择、断线重连和独立演示。仅在本机验证身份后签署只读请求。GUI 安装需匹配本地文件的校验值，默认不勾选。
- 任务完成、异常和审核提醒结合累计事件和待处理标识，保留合并与免打扰。首次连接及工作区切换不回放旧提醒。桌面提醒不能替代回执。
- Python 监控的 UTF-8 采集修复属于独立插件补丁，未合入 Quest npm 包。无法确认的工作区归属显示未知。WSL 登录名可通过 wslUser 显式设置，默认优先匹配可用格式的本机用户名。
- 本地包未签名。保留原有服务和账本。退出托盘即可继续使用原控制台。安装器用户可运行组件目录内的 uninstall-tray.ps1。详见[安装和回滚](https://github.com/Amano-Tooko/dsh-quest/blob/v0.13.0/desktop/README.md)。

## English

**[Preserve unread messages before stopping 0.12.2](https://github.com/Amano-Tooko/dsh-quest/blob/v0.13.0/docs/UPGRADE-0.13.md)**

Wait for active work to finish and back up the service home before restarting the service and MCP clients. To roll back, exit the tray and reinstall 0.12.2.

Install with `npm install -g dsh-quest-service@0.13.0`. Test the service with its own home and port before upgrading.

- Browse current work, issues, dependencies, metrics and optional resources. The previous dashboard remains available. Open workbench/index.html locally for a synthetic demo.
- History uses dispatch boundaries and job identity. Attempts, archived names and delayed receipts stay separate. Ambiguous entries are read-only. Log reads check identity again.
- The optional native Windows 11 x64 tray discovers a local service, verifies the signed handshake, remembers a selected endpoint on request and reconnects after outages. The GUI installer requires a matching local executable and explicit selection.
- Counters and pending identifiers preserve alert transitions even when issue counts stay equal. Batching and quiet mode remain available. Switching workspaces establishes a new baseline. Alerts do not consume receipts.
- The Windows UTF-8 collector fix ships separately for the Python monitor. Unknown workspace usage stays unknown. Set wslUser explicitly when the Linux account differs from the inferred local login.
- This portable build is unsigned. Exit the tray and return to the original dashboard to roll back. GUI installations include uninstall-tray.ps1. Preserve the service home. See [installation and rollback](https://github.com/Amano-Tooko/dsh-quest/blob/v0.13.0/desktop/README.md).

## Windows x64 · SHA-256

```text
e50650e3770486b9bf6e557f25f2c38fe1d9813211198612d44f61ccdc759895  QuestTray-0.13.0-win-x64.zip
```
