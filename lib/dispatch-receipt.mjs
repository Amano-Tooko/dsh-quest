import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const pending = new Map();
const digest = value => createHash('sha256').update(value).digest('hex');
const response = (code, body) => ({ code, body });
const conflict = error => response(409, { ok: false, error });

// Reserve before any side effects. A crash between reservation and receipt leaves
// an uncertain request; never launch another process on that key automatically.
export async function dispatchOnce(directory, route, body, execute, authorize) {
  const { requestId } = body;
  if (requestId === undefined) {
    authorize?.();
    return execute(response);
  }
  if (typeof requestId !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(requestId)) {
    return response(400, { ok: false, error: 'invalid-request-id' });
  }
  const dir = path.join(directory, 'requests');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, digest(requestId) + '.json');
  // Both dispatch APIs accept flat JSON. Include the source and route.
  const fingerprint = digest(JSON.stringify([route, Object.keys(body).sort().map(k => [k, body[k]])]));
  const active = pending.get(file);
  if (active) return active.fingerprint === fingerprint ? active.promise : conflict('request-id-conflict');
  if (fs.existsSync(file)) {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.fingerprint !== fingerprint) return conflict('request-id-conflict');
    return saved.result ?? conflict('request-uncertain: 请先核对账本，禁止自动重派');
  }
  authorize?.();
  fs.writeFileSync(file, JSON.stringify({ fingerprint }), { flag: 'wx', mode: 0o600 });
  const promise = Promise.resolve().then(async () => {
    const result = await execute(response);
    result.body.requestId = requestId;
    const tmp = file + '.' + randomUUID();
    fs.writeFileSync(tmp, JSON.stringify({ fingerprint, result }), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
    return result;
  });
  pending.set(file, { fingerprint, promise });
  try { return await promise; } finally { pending.delete(file); }
}
