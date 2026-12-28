// Opt-in protocol for a trusted Plan script. No command runner, network client or
// retries here. The adapter owns transport, authentication and receipt semantics.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const hash = s => createHash('sha256').update(s).digest('hex');
const label = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
const location = (root, operation) => path.join(root, 'effect-' + hash(operation));
const absent = Symbol('absent');
const damaged = Symbol('damaged');

function checkRoot(root) {
  if (!path.isAbsolute(root) || !fs.lstatSync(root).isDirectory()) throw Error('invalid journal root');
}

function contract({ version, operation, round, goal, nonce, sha256 }) {
  if (version !== 1 || !label(operation) || !label(round) ||
      typeof goal !== 'string' || !/^[\p{L}\p{N} _-]{1,96}$/u.test(goal) || !goal.trim() ||
      typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce) ||
      typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) throw Error('invalid effect ticket');
  return Object.freeze({version, operation, round, goal, nonce, sha256});
}

// Flush the file before exposing any intent to the transport. Node on Windows
// cannot fsync directories. See the documented local-filesystem assumptions.
function flushDirectory(dir) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
function create(file, data) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}
function read(file) {
  try {
    const st = fs.lstatSync(file);
    return st.isFile() && st.size <= 1024 ? fs.readFileSync(file, 'utf8') : damaged;
  } catch (e) { return e.code === 'ENOENT' ? absent : damaged; }
}

// Explicit enrollment, never part of a worker's startup/retry path. Persist the
// returned ticket independently in the trusted job input before dispatching.
export function prepareEffect(root, {operation, round, goal, payload}) {
  checkRoot(root);
  if (typeof payload !== 'string') throw Error('expected a UTF-8 string');
  const ticket = contract({version:1, operation, round, goal, nonce:randomUUID(), sha256:hash(payload)});
  const dir = location(root, operation);
  fs.mkdirSync(dir, {mode:0o700}); // one reservation per business effect, across all rounds
  flushDirectory(root);
  create(path.join(dir, 'armed'), JSON.stringify(ticket));
  flushDirectory(dir);
  return ticket;
}

// Embed this public binding in a strict Plan, never the payload or the receipt.
export function effectGuard(ticket) {
  const t = contract(ticket);
  return t.operation + '@' + hash(JSON.stringify(t));
}

export function effectState(root, guard) {
  try {
    checkRoot(root);
    const operation = guard.split('@')[0];
    if (!label(operation)) return 'unknown';
    const dir = location(root,operation);
    if (!fs.lstatSync(dir).isDirectory()) return 'unknown';
    const intent = read(path.join(dir,'intent'));
    const binding = intent === absent ? read(path.join(dir,'armed')) : intent;
    if (typeof binding !== 'string') return 'unknown';
    const t = JSON.parse(binding);
    if (effectGuard(t) !== guard) return 'unknown';
    return openEffect(root,t).handoff().state;
  } catch { return 'unknown'; }
}

export function openEffect(root, ticket) {
  checkRoot(root);
  const t = contract(ticket);
  const {operation, round, goal, nonce, sha256} = t;
  const identity = Object.freeze({operation, round, nonce, sha256});
  const dir = location(root, operation);
  const file = name => path.join(dir, name);
  const binding = JSON.stringify(t);
  const record = outcome => JSON.stringify({outcome, checksum:hash(binding + '\n' + outcome)});

  function inspect() {
    try {
      if (!fs.lstatSync(dir).isDirectory()) return 'untrusted';
      const armed = read(file('armed'));
      const intent = read(file('intent'));
      const result = read(file('result'));
      if (armed === binding && intent === absent && result === absent && read(file('lost')) === absent)
        return 'not-attempted';
      if (armed !== absent || intent !== binding) return 'untrusted';
      if (result === absent) return 'unknown';
      if (result === record('applied')) return 'verified';
      if (result === record('not-applied')) return 'not-applied';
    } catch { /* missing directory or unreadable evidence */ }
    return 'untrusted';
  }

  function handoff() {
    const state = inspect();
    const h = {version:1, operation, round, goal, state:state === 'untrusted' ? 'unknown' : state,
      verified:[], notAttempted:[], failed:[], unknown:[], evidence:[], at:'journal',
      next:'stop-check-journal-and-ticket', needsHuman:true};
    if (state === 'untrusted') {
      h.unknown.push('effect', 'journal-binding');
    } else if (state === 'not-attempted') {
      h.notAttempted.push('effect');
      h.evidence.push('bound-armed-record');
      h.needsHuman = false;
      h.next = 'attempt-once';
    } else {
      h.verified.push('intent-recorded');
      h.at = 'receipt-check';
      h.evidence.push('bound-intent');
      if (read(file('lost')) === record('lost')) h.failed.push('initial-response-check');
      if (state === 'verified') {
        h.verified.push('effect-applied');
        h.evidence.push('unique-bound-applied-receipt');
        h.needsHuman = false;
        h.next = 'resume-strict-gate';
      } else if (state === 'not-applied') {
        h.verified.push('confirmed-not-applied');
        h.evidence.push('unique-bound-negative-receipt');
        h.failed.push('effect');
        h.next = 'stop-review-rejection';
      } else {
        h.unknown.push('effect');
        h.next = 'human-read-authoritative-receipt-only';
      }
    }
    return h;
  }

  function save(name, value) {
    try {
      // First terminal receipt wins. A torn file fails closed, never re-arms.
      create(file(name), record(value));
      flushDirectory(dir);
    } catch (e) {
      if (e.code !== 'EEXIST') throw Error('journal write failed; stop and inspect');
    }
  }

  async function attempt(payload, send) {
    if (typeof payload !== 'string' || hash(payload) !== sha256 || typeof send !== 'function')
      throw Error('invalid effect request');
    if (inspect() !== 'not-attempted') return handoff();
    // One atomic consume, also across processes. Even death immediately after
    // rename leaves an unknown outcome. No reconciliation path can re-arm it.
    try { fs.renameSync(file('armed'), file('intent')); }
    catch { if (inspect() !== 'not-attempted') return handoff(); throw Error('cannot reserve effect'); }
    flushDirectory(dir);
    if (inspect() !== 'unknown') return handoff();
    // An ACK (including a self-reported success) is never proof of application.
    let acknowledged = false;
    try { acknowledged = await send(identity, payload) === true; } catch {}
    if (!acknowledged && inspect() === 'unknown') save('lost','lost');
    return handoff();
  }

  async function reconcile(lookup) {
    if (typeof lookup !== 'function') throw Error('expected a read-only receipt lookup');
    if (inspect() !== 'unknown') return handoff();
    let outcome;
    try {
      // Require the complete authoritative result set for this operation.
      // A duplicate with the same nonce is also ambiguous. No "first hit wins".
      const rows = await lookup(identity);
      const proof = Array.isArray(rows) && rows.length === 1 && rows[0];
      if (proof && Object.keys(identity).every(k => proof[k] === identity[k]) &&
          ['applied','not-applied'].includes(proof.outcome)) outcome = proof.outcome;
    } catch { /* no response is not a negative acknowledgement */ }
    if (outcome && inspect() === 'unknown') save('result',outcome);
    return handoff();
  }
  return Object.freeze({handoff, attempt, reconcile});
}
