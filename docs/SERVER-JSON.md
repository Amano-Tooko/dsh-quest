# server.json（MCP Registry 元数据）

本文件遵循 [MCP Registry 规范](https://github.com/modelcontextprotocol/registry)，供官方 Registry 与各类 MCP 目录
（Smithery / Glama / mcp-get 等）索引、生成工具文档页。

## 字段说明

| 字段 | 含义 |
|---|---|
| `name` | 反向域名命名空间（GitHub 仓库用 `io.github.<用户>/<仓库>`），**全局唯一** |
| `packages[].identifier` | npm 包名，目录据此生成 `npx -y dsh-quest-service` 启动配置 |
| `transport` | stdio（MCP 客户端直接拉起子进程） |
| `environmentVariables` | 可选环境变量；`QUEST_HOME` 自定义数据目录 |

## 发布新版本时

同步修改 `package.json`、`server.json` 的版本及 `packages[0].version`。提交到 main 后发布 npm 包和对应的 GitHub 正式 Release（标签 `v<版本号>`）。单独推送 main 不会更新官方注册中心。

[发布工作流](../.github/workflows/publish-mcp.yml) 在正式 Release 发布时触发，核对最新 Release、标签中的 server.json 和 npm 包，最多等待 npm 公开可见 15 分钟，再通过 GitHub OIDC 登录并发布。已有版本会跳过。此流程不会上传 npm 包。

如果 npm 延迟或需要补发，在 [Actions](https://github.com/Amano-Tooko/dsh-quest/actions/workflows/publish-mcp.yml) 选择 Run workflow，分支选择 main。完成后核对[官方最新记录](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Amano-Tooko%2Fdsh-quest/versions/latest)里的服务版本和包版本。

本地手动发布可按照[官方指南](https://modelcontextprotocol.io/registry/quickstart)运行以下命令。

```bash
mcp-publisher validate
mcp-publisher wait-for-npm
mcp-publisher login github
mcp-publisher publish
```
