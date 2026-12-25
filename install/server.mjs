#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { tools, components, install } from './engine.mjs';

const port = Number(process.env.QUEST_INSTALL_PORT || 3111);
let busy = false,
  origin;
const server = http.createServer(async (req, res) => {
  const fail = (status, error) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error }));
  };
  res.setHeader('cache-control', 'no-store');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader(
    'content-security-policy',
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
  if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin))
    return fail(403, '仅允许本机向导访问');
  try {
    if (req.method === 'GET') {
      const file = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' }[req.url];
      if (typeof file === 'string') {
        res.setHeader(
          'content-type',
          { '/': 'text/html', '/app.js': 'text/javascript', '/style.css': 'text/css' }[req.url] +
            '; charset=utf-8',
        );
        return res.end(fs.readFileSync(new URL(file, import.meta.url)));
      }
      if (req.url === '/api/components') {
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ components: components(), tools: await tools(), busy }));
      }
    }
    if (req.method !== 'POST' || req.url !== '/api/install') return fail(404, '找不到接口');
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return fail(403, '需要 JSON');
    let payload = '';
    for await (const chunk of req) {
      payload += chunk;
      if (payload.length > 4096) return fail(413, '请求过大');
    }
    const { selected, extras = {} } = JSON.parse(payload);
    const list = components();
    if (
      !Array.isArray(selected) ||
      !selected.length ||
      selected.length > list.length ||
      !extras ||
      selected.some(
        (id) => !list.some((c) => c.id === id && c.kind !== 'blocked') || !Array.isArray(extras[id] ?? []),
      )
    )
      return fail(400, '组件选择无效');
    if (busy) return fail(409, '已有安装在进行，请稍后刷新');
    busy = true;
    try {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      const send = (obj) => {
        if (!res.destroyed) res.write('data: ' + JSON.stringify(obj) + '\n\n');
      };
      const env = await tools();
      for (const id of new Set(selected)) {
        const c = list.find((x) => x.id === id);
        send({ t: 'comp-start', id, name: c.name });
        try {
          const note = await install(c, extras[id] || [], env, send);
          send({ t: 'comp-done', id, ok: true, note });
        } catch (e) {
          send({ t: 'comp-done', id, ok: false, note: e.message });
        }
      }
      send({ t: 'all-done' });
      res.end();
    } finally {
      busy = false;
    }
  } catch (e) {
    if (!res.headersSent) fail(400, e.message);
    else res.end();
  }
});
server.on('error', (e) => {
  console.error('无法启动向导 · ' + e.code + '，请检查 QUEST_INSTALL_PORT 或端口占用');
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port;
  console.log('Quest 生态安装向导 ' + origin + '（Ctrl+C 退出）');
  if (process.env.QUEST_INSTALL_NO_OPEN === '1') return;
  const [cmd, ...args] =
    process.platform === 'win32'
      ? ['explorer.exe', origin]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', origin];
  spawn(cmd, args, { stdio: 'ignore', windowsHide: true })
    .on('error', () => console.warn('请手动打开上面的本机地址'))
    .unref();
});
