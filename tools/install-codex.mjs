// 本地源码安装。使用 CLI 保留用户已有的 MCP 配置和其他插件。
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = path.join(root, 'mcp-server.mjs');
function codex(...args) {
  return execFileSync('codex', args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
}
try {
  import.meta.resolve('@modelcontextprotocol/sdk/server/mcp.js');
  import.meta.resolve('zod');
  const servers = JSON.parse(codex('mcp', 'list', '--json'));
  const existing = servers.find(s => s.name === 'quest');
  const markets = JSON.parse(codex('plugin', 'marketplace', 'list', '--json')).marketplaces;
  const market = markets.find(m => m.name === 'dsh-quest-local');
  if (market && fs.realpathSync(market.root) !== fs.realpathSync(root)) {
    throw Error('已有同名 marketplace 指向其他目录，请先核对 dsh-quest-local。');
  }
  if (!existing) {
    codex('mcp', 'add', 'quest', '--env', 'QUEST_CLIENT=codex', '--', process.execPath, entry);
    console.log('已注册本地 quest MCP。');
  } else {
    console.log('已保留现有 quest MCP 配置。');
    if (!existing.enabled || !existing.transport?.args?.some(a => path.resolve(a) === entry)) {
      console.warn('现有 quest MCP 已停用或指向其他版本，请核对 codex mcp get quest。');
    }
  }
  if (!market) codex('plugin', 'marketplace', 'add', root);
  codex('plugin', 'add', 'quest@dsh-quest-local');
  console.log('Quest 插件已安装。请在新会话中检查 quest_wait。已运行的旧版 Quest 服务需另行重启。');
} catch (err) {
  console.error('安装未完成，请检查 Codex CLI、插件支持及 npm ci。', err.message);
  process.exitCode = 1;
}
