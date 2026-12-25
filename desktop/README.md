# Quest Tray · Windows 11 x64 0.13.1-rc.1

右键托盘或打开快捷面板菜单，选择「反馈与支持」。连接配套服务可在本机保存评分和提醒偏好，并按需查询 GitHub。版本低于 0.13.1 的服务没有反馈接口。评分不影响反馈入口，点击反馈先编辑预览，再自行到 GitHub 确认。演示模式不连接 GitHub。

Feedback & Support is available in the tray menu with the matching local service. Ratings stay local unless explicitly attached to an editable draft. Opening the panel can fetch the public repository star count. No sign-in or automatic submission.

独立可选组件。浏览器、CLI、MCP、DSH、Codex 都不依赖这个程序。当前可执行文件由本地编译，未签名。无需管理员，不创建后台服务，默认不设置热键或登录启动。

### 安装与连接

解压整个便携包，保留同目录的 `workbench`。双击 `QuestTray.exe`，在系统托盘或折叠区单击 Quest。首次启动会尝试已记住的目录、环境变量 `QUEST_HOME` 或默认目录 `%USERPROFILE%\.dsh\quests` 中优先级最高的一项。端口来自服务写入的 `.tray-port`、已保存的设置或 `quest-config.json`，缺省为 3110。不会扫描本机端口。

找不到兼容实例时，在向导中选择**服务数据目录**（包含 `.token`，与项目目录不同）并确认端口。勾选记住后，`%LOCALAPPDATA%\QuestTray\connection.json` 只保存目录和端口。离线时会重试，也可从右键菜单重连或更换服务。旧服务即使版本数字相同，也可能不支持此次签名协议，保留原控制台即可。不要让两个服务共用一个数据目录。

仅使用本机 IPv4 回环，禁用代理和跳转。先以随机挑战验证服务身份、版本和工作台能力，再签署只读请求。浏览器首次访问需独立登录。不要把令牌放在参数、链接、日志或快捷方式中。

```powershell
.\QuestTray.exe --connect
.\QuestTray.exe --home "D:\QuestSandbox" --port 33389 --show
.\QuestTray.exe --demo
.\QuestTray.exe --tour
```

演示也可双击 `Quest-Demo.cmd`，使用独立模拟数据。自动演示前先退出已有的演示实例。开发者在源码根目录安装 npm 依赖后可用 `python tools/check-tray.py --keep` 启动隔离万节点实例（需 Python、Playwright、Edge）。该测试脚本会在退出时回收临时服务和数据。

### GUI 可选安装

在源码根目录运行 `node install/server.mjs`，只在需要时勾选 Quest Tray。安装器从本地 qa 目录或环境变量 `QUEST_TRAY_EXE` 指向的完整路径读取 EXE，用 `install/tray.sha256` 校验。它不会下载、覆盖已有桌面目录或自动启动程序。校验值只供核对文件一致性。当前程序没有发行者签名。

### 操作

- 左键图标切换，未固定时失焦收起。固定后 Esc 仍可收起。右键打开服务状态、完整工作台、设置和退出。状态项可重新请求。面板取当前屏幕工作区和 DPI，宽 424 逻辑像素，小屏等比缩小。
- 自定义热键用 Ctrl、Alt 或 Shift 加普通键。冲突时保留原绑定，退格取消，Esc 放弃。系统通知可分别关闭或启用免打扰。同工作区 12 秒合并同类提醒。Windows 的系统设置也可抑制通知。
- 图标按离线、异常、待确认、执行中、空闲的优先级着色。统计仅限所选工作区，完成数为当前快照中的已完成节点，和网页的「今日完成」统计周期不同。待验收是运行中的子集。显示最多三条运行任务、两条待办、两条近期动态，详情取最近 2 KiB 日志并显示最后九行。同一连接内按执行事件累积量和待处理标识检测变化。首次连接、切换工作区及断线恢复时重建基线。瞬间出现又消失且没有事件记录的审批可能遗漏。通知仅作提醒，正式回执由 Quest 单独管理。历史批次不可核实时，禁止跳转到当前任务日志。
- 桌面负责快速查看、提醒与定位。网页负责全量查询、分析、DAG、资源明细与历史。需要修改任务、审批或归档时进入原控制台。资源插件仅在面板可见时按需读取，网页资源页可选手动或 10、30、60、120 秒间隔。进程信息独立展示，不凭名称推断任务归属。

### 构建、卸载与回滚

Windows 11 x64 使用系统 .NET Framework 4.8 系列的 C# 编译器。关闭已有托盘后，在仓库根目录创建 qa 目录并执行 `.\desktop\build.ps1`。无需另装 WebView、Rust 或 .NET SDK。源代码在 desktop/QuestTray.cs。

如曾主动开启登录启动，请先在原程序中取消。退出托盘不会停止 Quest 服务。便携安装只需移除已解压的专用文件夹。GUI 安装在默认目录时运行以下命令，若修改过安装根目录请替换路径。

```powershell
& "$HOME\quest-eco\quest-tray\uninstall-tray.ps1"
```

脚本保留被修改的文件和本地偏好。回滚时重新使用原网页控制台或保留的旧版托盘。不要删除 Quest 数据目录、账本或令牌。无需卸载 CLI 或 MCP。

### Windows portable quick start

Extract the whole folder. Launch QuestTray.exe to discover a compatible loopback service or select its data folder and port. Use --connect to change the connection and --demo for isolated sample data. The native client requires the signed handshake in Quest 0.13.0. Existing web and CLI users can keep using their previous service. The installer component is opt-in and requires a matching local executable. No startup entry is created by default. To roll back, disable any startup you enabled, exit the tray and remove only the portable folder or run the GUI component's uninstall-tray.ps1. Keep the service and data folder intact.
