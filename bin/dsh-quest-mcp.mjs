#!/usr/bin/env node
// bin 包装（2026-11-06）：npm 对直接指向 src 目录外/带嵌套路径的 bin 条目有校验怪癖
// （publish 时 "script name invalid and removed"）——用本文件做唯一 bin 入口，
// 默认转发到 mcp-server.mjs，离线子命令不连接服务。
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const readVersion = () => {
  try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version || 'unknown'; } catch { return 'unknown'; }
};
// 2026-12-18：--help / --version 直接打印后退出（此前会进 mcp-server 的 stdio 循环，0 输出干等，
// 新人以为坏了；评审实测 --help/--version 空转 20-27s）。
if (argv[0] !== 'kanban-export' && (argv.includes('--help') || argv.includes('-h'))) {
  console.log(`dsh-quest-mcp (dsh-quest-service ${readVersion()}) — AI 任务工作流 MCP server

用法:
  dsh-quest-mcp                启动 MCP stdio server（Claude Code / Codex / Cursor / DSH 等客户端配这个）
  dsh-quest-mcp codex-owner    本机审批 Codex 岗位与操作
  dsh-quest-mcp kanban-export  导出 DSH Super Kanban 只读回执（--demo 运行隔离示例）
  dsh-quest-mcp install        生态安装向导（浏览器 GUI）
  dsh-quest-mcp --help, -h     显示本帮助
  dsh-quest-mcp --version, -v  显示版本

环境变量:
  QUEST_INSTALL_ROOT  可选组件安装根目录（默认 ~/quest-eco）
  QUEST_INSTALL_PORT  向导端口（默认 3111），QUEST_INSTALL_NO_OPEN=1 禁止自动打开浏览器
  QUEST_PORT   本地 quest 服务端口（默认 3110）
  QUEST_TOKEN  本地 quest 服务令牌（mcp 会自动读数据目录里的令牌，一般不用手配）

文档: https://github.com/Amano-Tooko/dsh-quest`);
  process.exit(0);
}
if (argv.includes('--version') || argv.includes('-v') || argv.includes('-V')) {
  console.log(readVersion());
  process.exit(0);
}
// install 子命令（2026-11-07）：生态安装向导（GUI）——起本地服务+开浏览器
if (argv[0] === 'kanban-export') {
  process.argv.splice(2, 1);
  await import('./quest-kanban.mjs');
} else if (argv[0] === 'codex-owner') {
  process.argv.splice(2, 1);
  await import('./quest-codex-owner.mjs');
} else if (process.argv[2] === 'install') {
  await import(pathToFileURL(join(root, 'install', 'server.mjs')).href);
} else {
  await import(pathToFileURL(join(root, 'mcp-server.mjs')).href);
}
