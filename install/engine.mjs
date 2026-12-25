import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { trayComponent, installTray, trayInstalled } from './tray.mjs';

const win = process.platform === 'win32';
export const root = path.resolve(process.env.QUEST_INSTALL_ROOT || path.join(os.homedir(), 'quest-eco'));
const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
const github = 'https://github.com/Amano-Tooko/';
const wheel =
  github +
  'mcp-libre/releases/download/v0.1.0/mcp_libre-0.1.0-py3-none-any.whl#sha256=f36f9dbd899ee87cdaef3c2d37915806bee971de5fbca809fe3fa6b1059a2ca1';
const tutorial = github + 'cae-lanes/tree/v0.6.0/examples/';
export const catalog = [
  {
    id: 'quest-core',
    name: 'Quest',
    version,
    desc: '管理后台任务、依赖与验收。选择客户端查看注册方式，不修改已有配置。',
    kind: 'guide',
    links: { 使用文档: github + 'dsh-quest/blob/main/README-MCP.md' },
  },
  {
    id: 'cae',
    name: 'cae-lanes',
    entry: 'cae-lanes-mcp',
    version: '0.6.0',
    desc: '参数化建模、局部网格加密、有限元求解、收敛分析与独立数值验收。可脱离 Quest 使用。',
    extras: { cad: '参数化 CAD', calculix: '悬臂梁', plate: '开孔板 · 大型依赖' },
    links: {
      '3D 演示': 'https://amano-tooko.github.io/cae-lanes/',
      悬臂梁教程: tutorial + 'calculix_cantilever',
      开孔板教程: tutorial + 'plate_hole',
    },
  },
  {
    id: 'paper',
    name: 'paper-fetch-mcp',
    entry: 'paper-fetch-mcp',
    version: '0.1.3',
    desc: '优先检索开放获取论文，按授权下载全文。可选 PyMuPDF 文本提取。',
    extras: { pdf: 'PDF 文本提取' },
  },
  {
    id: 'libre',
    name: 'mcp-libre',
    entry: 'mcp-libre',
    version: '0.1.0',
    desc: '文档处理与 PDF 转换。安装 GitHub 正式 wheel，校验 SHA-256。转换需另装 LibreOffice。',
    extras: {},
  },
  trayComponent(),
  {
    id: 'qq',
    name: 'QQ 消息桥',
    kind: 'guide',
    desc: '仅接入现有部署。公开版支持 DSH 群工作区路由、消息派单与 DSH 工具审批。',
    steps: [
      '已有部署 · 先确认桥的 /api/send/private 与鉴权兼容，再按通知文档配置 notify.kind=bridge、bridgeUrl、userId 和 tokenFile。仅推送通知无需开放远程派单。',
      '全新安装 · SnowLuma 公开下载不可用，向导不下载协议端。可先使用 Quest 本地回执或 webhook。',
      '公开版未确认支持 Codex 远程派单或审批。',
    ],
    links: { 公开仓库: github + 'qq-bridge-work', 通知配置: github + 'dsh-quest/blob/main/README-MCP.md' },
  },
];
export function run(cmd, args, { timeout = 6000, cwd, env = {}, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      cwd,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONNOUSERSITE: '1', ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '',
      err = '',
      expired = false;
    const timer = setTimeout(() => {
      expired = true;
      child.kill();
    }, timeout);
    child.stdout.on('data', (b) => (out = (out + b).slice(-16384)));
    child.stderr.on('data', (b) => (err = (err + b).slice(-4096)));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(path.basename(cmd) + ' 无法启动 · ' + e.code));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (!expired && code === 0) return resolve(out.trim());
      const detail = err
        .replace(/https?:\/\/[^\s]+/g, '[源]')
        .trim()
        .slice(-480);
      reject(new Error(path.basename(cmd) + (expired ? ' 执行超时' : ' 退出码 ' + code + ' ' + detail)));
    });
  });
}
const check = async (cmd, args = ['--version']) => {
  try {
    return (await run(cmd, args)) || '已检测';
  } catch {
    return null;
  }
};
const exe = (dir, name) => path.join(dir, win ? 'Scripts' : 'bin', name + (win ? '.exe' : ''));
const shellPath = (name) =>
  (process.env.PATH || '')
    .split(path.delimiter)
    .some(
      (d) =>
        d && (win ? ['.exe', '.cmd', '.bat'] : ['']).some((ext) => fs.existsSync(path.join(d, name + ext))),
    );
export async function tools() {
  const [uv, py, python3, python, launcher] = await Promise.all([
    check('uv'),
    win ? check('py', ['-3', '-V']) : null,
    check('python3'),
    check('python'),
    win ? check('wsl.exe', ['--status']) : null,
  ]);
  const cmd = py ? 'py' : python3 ? 'python3' : python ? 'python' : null;
  return {
    uv,
    cmd,
    python: py || python3 || python,
    node: process.version,
    gmsh: shellPath('gmsh'),
    ccx: shellPath('ccx'),
    wsl: !!launcher,
    office:
      shellPath('soffice') ||
      shellPath('libreoffice') ||
      !!(
        win &&
        process.env.ProgramFiles &&
        fs.existsSync(path.join(process.env.ProgramFiles, 'LibreOffice/program/soffice.exe'))
      ),
  };
}
const store = (c) => path.join(root, '.quest-' + c.id + '-v1');
function directory(p) {
  const st = fs.lstatSync(p);
  if (!st.isDirectory() || st.isSymbolicLink()) throw Error('目录被重定向或不是文件夹，已停止');
}
function current(c) {
  const base = store(c);
  if (!fs.existsSync(base)) return null;
  directory(root);
  directory(base);
  const file = path.join(base, 'current.json');
  if (!fs.existsSync(file)) return null;
  if (!fs.lstatSync(file).isFile()) throw Error('安装记录异常，请检查目录');
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (
    r.id !== c.id ||
    !/^env-[a-zA-Z0-9]{6}$/.test(r.dir) ||
    !/^\d+\.\d+\.\d+$/.test(r.version) ||
    !Array.isArray(r.extras) ||
    r.extras.some((x) => typeof x !== 'string' || !Object.hasOwn(c.extras, x))
  )
    throw Error('非向导安装记录，已保留');
  const dir = path.join(base, r.dir);
  if (fs.existsSync(dir)) directory(dir);
  const entry = exe(dir, c.entry);
  const lib = path.join(dir, win ? 'Lib' : 'lib');
  const roots = !fs.existsSync(lib)
    ? []
    : win
      ? [lib]
      : fs
          .readdirSync(lib)
          .filter((x) => /^python3[.]\d+$/.test(x))
          .map((x) => path.join(lib, x));
  const metadata = roots.some((d) =>
    fs.existsSync(
      path.join(d, 'site-packages', c.name.replaceAll('-', '_') + '-' + r.version + '.dist-info', 'METADATA'),
    ),
  );
  const valid =
    metadata &&
    fs.existsSync(entry) &&
    fs.existsSync(exe(dir, 'python')) &&
    fs.existsSync(path.join(dir, 'pyvenv.cfg'));
  return {
    id: c.id,
    version: r.version,
    dir: r.dir,
    extras: r.extras,
    entry: valid ? entry : null,
    doctor: valid && typeof r.doctor === 'string' ? r.doctor.slice(0, 160) : '',
  };
}
export function components() {
  return catalog.map((c) => {
    try {
      if (c.entry) {
        const old = current(c);
        return {
          ...c,
          links: { ...c.links, 仓库: github + c.name },
          old,
          legacy: fs.existsSync(path.join(root, c.name)),
        };
      }
      if (c.id === 'quest-tray' && trayInstalled(root))
        return {
          ...c,
          version: trayInstalled(root),
          kind: 'guide',
          installed: true,
          steps: ['桌面组件已安装，未更改登录启动设置。'],
        };
      return c;
    } catch (e) {
      return { ...c, kind: 'blocked', steps: [e.message] };
    }
  });
}
export const mirrors = [
  'https://pypi.org/simple',
  'https://pypi.tuna.tsinghua.edu.cn/simple',
  'https://mirrors.aliyun.com/pypi/simple/',
];
export async function fallback(attempt, send) {
  const errors = [];
  for (const [i, url] of mirrors.entries()) {
    send({ t: 'step', title: (i ? '切换镜像 · ' : '下载依赖 · ') + new URL(url).host });
    try {
      return await attempt(url);
    } catch (e) {
      if (/无法启动|permission denied|access is denied|no space left|disk full/i.test(e.message)) throw e;
      errors.push(e.message);
      send({ t: 'log', line: e.message });
    }
  }
  throw Error('三个 Python 源均未成功，检查网络、Python 版本和可用空间。GitHub 附件需直连。' + errors.at(-1));
}
export async function install(c, selected, env, send, execute = run) {
  if (c.kind === 'tray') return '已安装 · ' + installTray(root);
  if (!c.entry) return '请按组件说明手动配置';
  const old = current(c);
  const extras = [...new Set([...(old?.extras || []), ...selected])].sort();
  if (extras.some((x) => typeof x !== 'string' || !Object.hasOwn(c.extras, x))) throw Error('未知组件选项');
  if (old && old.version.localeCompare(c.version, 'en', { numeric: true }) > 0)
    throw Error('本地版本更新，已拒绝降级');
  if (old?.entry && old.version === c.version && extras.length === old.extras.length)
    return '已安装，跳过 · ' + old.entry;
  if (!env.cmd) throw Error('请先安装 Python 3.12 或 3.13 并加入 PATH，再重新检测');
  const prefix = env.cmd === 'py' ? ['-3'] : [];
  const v = Number(
    await execute(env.cmd, [
      ...prefix,
      '-I',
      '-c',
      'import sys;print(sys.version_info.major*100+sys.version_info.minor)',
    ]),
  );
  if (
    !(
      v >=
      (c.id === 'libre'
        ? 312
        : c.id === 'paper' || extras.some((x) => ['cad', 'plate'].includes(x))
          ? 310
          : 309)
    ) ||
    (v >= 315 && extras.some((x) => ['cad', 'plate'].includes(x)))
  )
    throw Error('Python 版本不兼容，建议 Python 3.12 或 3.13');
  fs.mkdirSync(root, { recursive: true });
  directory(root);
  const base = store(c);
  if (!fs.existsSync(base)) fs.mkdirSync(base);
  directory(base);
  const lock = path.join(base, 'install.lock');
  const fd = fs.openSync(lock, 'wx');
  let dir,
    tmp,
    committed = false;
  try {
    if (current(c)?.dir !== old?.dir) throw Error('安装记录已变化，请刷新');
    // Never rename a virtual environment: launchers contain absolute paths.
    dir = fs.mkdtempSync(path.join(base, 'env-'));
    const py = exe(dir, 'python');
    send({ t: 'step', title: '创建独立 Python 环境' });
    await execute(env.cmd, [...prefix, '-I', '-m', 'venv', ...(env.uv ? ['--without-pip'] : []), dir], {
      timeout: 120000,
    });
    const spec =
      c.id === 'libre'
        ? wheel
        : c.name + (extras.length ? '[' + extras.join(',') + ']' : '') + '==' + c.version;
    await fallback(
      (url) =>
        execute(
          env.uv ? 'uv' : py,
          [
            ...(env.uv
              ? ['--no-config', 'pip', 'install', '--python', py]
              : ['-I', '-m', 'pip', '--isolated', 'install', '--disable-pip-version-check']),
            '--index-url',
            url,
            spec,
          ],
          {
            cwd: dir,
            timeout: 600000,
            env: {
              UV_INDEX: '',
              UV_EXTRA_INDEX_URL: '',
              UV_DEFAULT_INDEX: url,
              UV_INDEX_URL: url,
              UV_HTTP_RETRIES: '1',
              PIP_CONFIG_FILE: os.devNull,
            },
          },
        ),
      send,
    );
    send({ t: 'step', title: '核验版本与启动入口' });
    const entry = exe(dir, c.entry);
    if (!fs.existsSync(entry)) throw Error('缺少 MCP 入口 ' + c.entry);
    const installed = await execute(py, [
      '-I',
      '-c',
      'import importlib.metadata as m,sys;print(m.version(sys.argv[1]))',
      c.name,
    ]);
    if (installed !== c.version) throw Error('版本核验失败');
    let note = '';
    if (c.id === 'cae') {
      send({ t: 'step', title: '运行 cae-lanes-doctor' });
      const report = await execute(exe(dir, 'cae-lanes-doctor'), [], { cwd: dir, timeout: 45000 });
      if (!report.includes('cae-lanes')) throw Error('未收到 doctor 诊断');
      const ccx = report.split('\n').find((s) => /^\s*\[OK\]\s+CalculiX\b/.test(s));
      note = ' · doctor 已运行 · CalculiX ' + (ccx ? (/wsl/i.test(ccx) ? 'WSL 已检测' : '已检测') : '未确认');
      // The 0.6.0 doctor does not probe gmsh. A PATH hit cannot verify the Python binding.
      const modules = new Set();
      if (extras.includes('plate')) modules.add('gmsh');
      if (extras.includes('cad') || extras.includes('plate')) modules.add('build123d');
      if (extras.includes('calculix') || extras.includes('plate')) modules.add('matplotlib');
      for (const name of modules) {
        send({ t: 'step', title: '验证扩展 · ' + name });
        try {
          const v = await execute(
            py,
            [
              '-I',
              '-c',
              'import importlib,sys;print(importlib.import_module(sys.argv[1]).__version__)',
              name,
            ],
            { cwd: dir, timeout: 90000 },
          );
          note += ' · ' + name + ' ' + v.split('\n').at(-1);
        } catch (e) {
          throw Error(name + ' 导入失败，请检查系统动态库。' + e.message);
        }
      }
    }
    tmp = path.join(base, randomUUID() + '.tmp');
    fs.writeFileSync(
      tmp,
      JSON.stringify({ id: c.id, version: installed, dir: path.basename(dir), extras, doctor: note }),
      {
        flag: 'wx',
      },
    );
    fs.renameSync(tmp, path.join(base, 'current.json'));
    committed = true;
    return '安装完成' + note + ' · ' + entry;
  } finally {
    fs.closeSync(fd);
    try {
      if (tmp && !committed && fs.existsSync(tmp)) fs.unlinkSync(tmp);
      if (!committed && dir && path.dirname(dir) === base) {
        directory(base);
        directory(dir);
        fs.rmSync(dir, { recursive: true, maxRetries: 3 });
      }
    } finally {
      fs.unlinkSync(lock);
    }
  }
}
