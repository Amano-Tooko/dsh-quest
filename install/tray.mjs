// The CLI tarball includes the small manifest, never the Windows binary.
// No download, execution, Run entry, registry write or Quest service operation.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const exe = process.env.QUEST_TRAY_EXE || path.resolve(import.meta.dirname, '../qa/QuestTray.exe');
const expected = fs.readFileSync(new URL('./tray.sha256', import.meta.url), 'utf8').trim();
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
// Only advance this pin after verifying the public ZIP and its embedded executable.
const published = '0.13.1';
const releases = 'https://github.com/Amano-Tooko/dsh-quest/releases';
const stable = '061815abaae8b5fb5c9402d10dae48a2f8fc502c1f1c3b533b88e31502fa3988';
const previous = 'd6bf97bd7ec8e189c02bddfe0f8e327b8dca8c3ab70a64f52c693b0543037320';
function release(data) {
  const digest = sha(data);
  if (digest === stable) return published;
  if (digest === previous) return '0.13.0';
  if (digest === expected)
    return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
}
function source() {
  if (process.platform !== 'win32' || !/^[A-Za-z]:[\\/]/.test(exe) || !fs.existsSync(exe)) return;
  const st = fs.lstatSync(exe);
  if (!st.isFile() || st.size > 2 * 1024 * 1024) return;
  const data = fs.readFileSync(exe);
  if (release(data)) return data;
}
export function trayComponent() {
  let ready = false,
    version = published;
  try {
    const data = source();
    ready = !!data;
    if (data) version = release(data);
  } catch {}
  return {
    id: 'quest-tray',
    version,
    name: 'Quest Tray · 快捷工作台',
    lang: 'Windows 11 x64',
    size: '可选',
    desc: '系统托盘、全局快捷键、任务状态与合并提醒。独立卸载，默认不随登录启动。',
    kind: ready ? 'tray' : 'manual',
    links: {
      ['公开版 ' + published]: releases + '/download/v' + published + '/QuestTray-' + published + '-win-x64.zip',
      ['校验值 ' + published]: releases + '/tag/v' + published,
    },
    steps: ready
      ? []
      : [
          '当前没有匹配的本机安装文件。可下载已发布的 Windows x64 便携包，在发行页核对 SHA-256，解压后运行 QuestTray.exe（未签名）。候选功能需使用配套本地构建。',
          '也可以将 QUEST_TRAY_EXE 指向配套 EXE 的完整路径，再打开此向导。不会自动下载。',
        ],
  };
}
export function trayInstalled(root) {
  const dest = path.join(root, 'quest-tray');
  const f = path.join(dest, 'bin', 'QuestTray.exe');
  return (
    fs.existsSync(f) &&
    fs.statSync(f).size <= 2 * 1024 * 1024 &&
    [
      'files.json',
      'uninstall-tray.ps1',
      'workbench/index.html',
      'workbench/app.js',
      'workbench/style.css',
      'workbench/demo.js',
    ].every((n) => fs.existsSync(path.join(dest, n))) &&
    release(fs.readFileSync(f))
  );
}
export function installTray(root) {
  const bytes = source();
  if (!bytes) throw new Error('未找到版本匹配的桌面组件');
  fs.mkdirSync(root, { recursive: true });
  const dest = path.join(root, 'quest-tray');
  if (trayInstalled(root)) return path.join(dest, 'bin', 'QuestTray.exe');
  if (fs.existsSync(dest)) throw Error('已有桌面目录，请保留旧版或先独立卸载。');
  const stage = fs.mkdtempSync(path.join(root, '.tray-'));
  try {
    build(stage, bytes);
    fs.renameSync(stage, dest);
  } catch (e) {
    fs.rmSync(stage, { recursive: true, force: true });
    throw e;
  }
  return path.join(dest, 'bin', 'QuestTray.exe');
}
function build(dest, bytes) {
  fs.mkdirSync(path.join(dest, 'bin'));
  const entry = path.join(dest, 'bin', 'QuestTray.exe');
  fs.writeFileSync(entry, bytes, { flag: 'wx' });
  const resources = ['index.html', 'app.js', 'style.css', 'demo.js'];
  fs.mkdirSync(path.join(dest, 'workbench'));
  for (const name of resources)
    fs.copyFileSync(
      path.join(import.meta.dirname, '..', 'workbench', name),
      path.join(dest, 'workbench', name),
      fs.constants.COPYFILE_EXCL,
    );
  fs.copyFileSync(
    path.join(import.meta.dirname, 'uninstall-tray.ps1'),
    path.join(dest, 'uninstall-tray.ps1'),
    fs.constants.COPYFILE_EXCL,
  );
  const files = ['bin/QuestTray.exe', ...resources.map((n) => 'workbench/' + n)];
  fs.writeFileSync(
    path.join(dest, 'files.json'),
    JSON.stringify(Object.fromEntries(files.map((n) => [n, sha(fs.readFileSync(path.join(dest, n)))]))),
    { flag: 'wx' },
  );
  return entry;
}
