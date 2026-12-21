#!/usr/bin/env node
// 用本地 .tmp-esbuild 作为 TEMP 跑 vite（Windows 上 esbuild 清理系统临时文件时偶尔会 Access denied）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const tmp = path.join(root, '.tmp-esbuild');
fs.mkdirSync(tmp, { recursive: true });
const bin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const child = spawn(process.execPath, [bin, ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp },
});
child.on('exit', (code) => process.exit(code ?? 0));
