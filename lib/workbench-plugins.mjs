// Explicit, local-only DSH adapter. Credentials stay in the service environment.
const text = (x) => (typeof x === 'string' ? x.slice(0, 300) : '');
const number = (x) => (Number.isFinite(x) ? x : null);
const normalized = (x) =>
  String(x || '')
    .replaceAll('\\', '/')
    .replace(/\/+$/, '')
    .replace(/^([a-z]):/i, (m) => m.toUpperCase());
export function adapters(cookie = process.env.QUEST_WORKBENCH_DSH_COOKIE) {
  const cache = new Map();
  return async function load(config, kind, ws) {
    const path = { summary: '/api/task-summary', resource: '/api/python-manager/data' }[kind];
    if (!path || config?.[kind] !== true) return { message: '未开启 DSH 适配器 · Quest 可独立运行' };
    if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(config.origin) || !ws)
      return { message: '请配置本机 DSH 地址并选择有工作区路径的计划' };

    if (!cookie) return { message: '未提供 DSH 会话，请配置服务端 Cookie' };
    const key = JSON.stringify([config.origin, kind, ws]);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 10000) return hit.promise;
    async function read() {
      const res = await fetch(config.origin + path + '?ws=' + encodeURIComponent(ws), {
        headers: { cookie, accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(kind==='resource'?18000:5000),
      });
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
        return { message: 'DSH 未授权或插件不可用' };
      let size = 0;
      const parts = [];
      for await (const chunk of res.body) {
        if ((size += chunk.length) > 2097152) throw Error('limit');
        parts.push(chunk);
      }
      const d = JSON.parse(Buffer.concat(parts).toString());
      if (!Array.isArray(d.tasks)) throw Error('format');
      if (kind === 'summary')
        return {
          tasks: d.tasks
            .filter((t) => t.workspace && normalized(t.workspace) === normalized(ws))
            .map((t) => ({
              title: text(t.title),
              status: text(t.status),
              next: text(t.next),
              done: Array.isArray(t.done) ? t.done.map(text) : [],
            })),
        };
      if (!d.currentWs || normalized(d.currentWs) !== normalized(ws))
        return { message: '未取得可确认工作区的资源快照' };
      const g = d.gpu?.available ? d.gpu : {};
      return {
        matchStatus: d.tasks.length ? 'matched' : d.matchStatus === 'unavailable' ? 'unavailable' : 'unconfirmed',
        cpu: d.tasks.length ? number(d.totalCpu) : null,
        memory: number(d.totalMemMb),
        gpu: number(g.util),
        used: number(g.memoryUsed),
        total: number(g.memoryTotal),
        tasks: d.tasks.map((t) => ({
          name: text(t.name || t.exeName) || 'Python',
          pid: number(t.pid),
          cpu: number(t.cpu),
          mem: number(t.memMb),
          sec: number(t.runSeconds),
        })),
      };
    }
    const promise = read().catch(() => ({ message: '插件离线、响应超时或格式不兼容' }));
    if (cache.size >= 16) cache.delete(cache.keys().next().value);
    const entry={at: Infinity,promise};
    cache.set(key,entry);
    promise.then(()=>{entry.at=Date.now()});
    return promise;
  };
}
