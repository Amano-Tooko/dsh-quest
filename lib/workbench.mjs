// Read model only. No dispatch, scheduler, notification consumption or background timer.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { nonAcceptanceBucket } from './codex-verification.mjs';

function stamp(file) {
  const s = fs.statSync(file, { throwIfNoEntry: false });
  return s ? [s.ino, s.size, s.mtimeMs].join(':') : '-';
}
export function signature(dir) {
  return stamp(path.join(dir, 'plan.md')) + '|' + stamp(path.join(dir, 'ledger.jsonl'));
}
export function bounded(map, k, v, max) {
  map.delete(k);
  map.set(k, v);
  if (map.size > max) map.delete(map.keys().next().value);
  return v;
}
export function createViews({ home, read, build, parse, delivery }) {
  const cache = new Map();
  // Only the Go display needs this distinction. Keep evidence keyed to the
  // immutable replay row, out of the desktop tray, ledger and scheduler.
  const goOutcome = new WeakMap();
  function current(c,e){
    const run=c.runs.get(e.id);
    return !!e.job && run?.job===e.job && run.seq===e.seq && c.nodes.get(e.id)?.job===e.job;
  }
  function snapshot(key, since) {
    const dir = path.join(home, key),
      rev = signature(dir);
    let c = cache.get(key);
    if (c?.rev !== rev) {
      const lines = read(key);
      const incremental =
        c &&
        rev.split('|')[0] === c.rev.split('|')[0] &&
        lines.length > c.length &&
        lines[c.length - 1] === c.last &&
        !lines.slice(c.length).some((e) => e?.t?.startsWith('plan.') && !e.quick);
      if (!incremental) {
        const md = fs.existsSync(path.join(dir, 'plan.md'))
          ? fs.readFileSync(path.join(dir, 'plan.md'), 'utf8')
          : '';
        const plan = parse(md);
        c = {
          length: 0,
          md,
          plan,
          defs: new Map(plan.nodes.map((n) => [n.id, n])),
          byId: new Map(),
          nodes: new Map(),
          events: [],
          receipts: new Map(),
          runs: new Map(), planKey:'initial', planCompletions:0, successes:0, failures:0, reviews:0,
        };
      }
      const dirty = new Set();
      for (let i = c.length; i < lines.length; i++) {
        const e = lines[i];
        if (!e) continue;
        if(e.t==='plan.archived'||(['plan.created','plan.reloaded'].includes(e.t)&&!e.quick)){
          c.planKey=String(i)+'@'+(e.planId||e.at||'');
          c.planCompletions=0;
        }
        if (e.t === 'plan.archived') {
          for(const id of c.runs.keys()) if(!/^(quick-|codex-)/.test(id))c.runs.delete(id);
          for (const id of c.byId.keys()) if (!/^(quick-|codex-)/.test(id)) c.byId.delete(id);
        }
        // Old terminal events omit jobId. Resolve at their ledger position, never at display time.
        if(e.node && ['node.dispatched','node.preflight-failed','quick.dispatched'].includes(e.t))
          c.runs.set(e.node,{job:e.jobId,seq:i});
        const run=c.runs.get(e.node);
        if(e.t==='node.rejudged'&&run&&(!e.jobId||run.job===e.jobId))run.outcome=null;
        // Conflicting legacy outcomes without an intervening dispatch/rejudgement
        // are not safe to attribute to the current job.
        const uncertain=!e.jobId && ((run?.outcome==='bad' && e.t==='node.completed') ||
          (run?.outcome==='ok' && e.t==='node.failed'));
        const job=uncertain?undefined:e.jobId||run?.job;
        const seq=run?.job===job?run?.seq:undefined;
        const late=uncertain || (e.jobId && run && run.job!==e.jobId &&
          /^node\.(completed|failed|timeout|rejudged|judged|exited)$/.test(e.t));
        // A net count misses a new failure when another issue clears in the same poll.
        // Keep occurrence counters independent of the 100-row display window.
        if(!late){
          if(e.t==='node.completed' && !nonAcceptanceBucket(e.verdict,e.verificationState) && run?.outcome!=='ok'){
            c.successes++;
            if(c.defs.has(e.node))c.planCompletions++;
            if(run)run.outcome='ok';
          }
          if(['node.failed','node.frozen','node.timeout','node.preflight-failed','fix.stopped'].includes(e.t)
              || (e.t==='codex.reviewed' && e.opinion==='changes' && run?.job===e.jobId)){
            if(run?.outcome!=='bad')c.failures++;
            if(run)run.outcome='bad';
          }
          if(e.t==='gate.pending'||e.t==='review.requested')c.reviews++;
        }
        if (e.node && !late) {
          if (!c.byId.has(e.node)) c.byId.set(e.node, []);
          c.byId.get(e.node).push(e);
          dirty.add(e.node);
          if(job && (e.codexReceipt || ['node.completed','node.failed','node.timeout','node.cancelled'].includes(e.t))){
            const receipt=delivery(key,job);
            if(receipt)c.receipts.set(receipt.receiptId,{id:e.node,job,seq});
          }
        }
        if (e.t === 'notify.codex') {
          const targets = (Array.isArray(e.ids)?e.ids:e.receiptId?[e.receiptId]:[]).map((id) => c.receipts.get(id));
          for (const target of targets.length ? targets : [null]) {
            c.events.push({
              t: e.t,
              at: e.at,
              status: e.fetchedAt ? '已读取' : e.status,
              id: target?.id,
              job: target?.job, seq:target?.seq,
            });
            if (target && c.runs.get(target.id)?.seq===target.seq) dirty.add(target.id);
          }
        } else if (e.node && /^(node\.|fix\.|worker\.|gate\.|codex\.|quick\.)/.test(e.t)) {
          c.events.push({ t: e.t, at: e.at, id: e.node, verdict: e.verdict??e.to, verificationState: e.verificationState ?? e.verification?.state, job, seq });
        }
        if (c.events.length > 200) c.events.splice(0, c.events.length-100);
      }
      if (!incremental) for (const id of c.defs.keys()) dirty.add(id);
      // Only replay affected nodes; buildState owns the shared event semantics.
      const replay = [];
      for (const id of dirty) for (const e of c.byId.get(id) || []) replay.push(e);
      const st = build(key, { lines: replay, plan: c.md, ids: c.defs });
      for (const id of dirty) {
        const def = c.defs.get(id),
          n = Object.hasOwn(st.nodes, id) ? st.nodes[id] : null;
        if (
          !def &&
          (!n ||
            (!/^(quick-|codex-)/.test(id) &&
              !n.events.includes('quick.dispatched') &&
              !n.codexWorker &&
              n.status !== 'running'))
        )
          continue;
        const history = c.byId.get(id) || [];
        // Handoffs and reports have no acceptance result. Exclude from both rate denominators.
        const verdicts = history.filter((e) => e.t === 'node.rejudged' ||
          (e.t === 'node.judged' && !nonAcceptanceBucket(e.verdict, e.verification?.state)));
        const attempts = history.filter((e) => e.t === 'node.dispatched').length;
        const first = verdicts[0],
          last = verdicts.at(-1);
        const receipt = n?.jobId ? delivery(key, n.jobId) : undefined;
        if (receipt) c.receipts.set(receipt.receiptId, { id, job: n.jobId, seq:c.runs.get(id)?.seq });
        const row = {
          id,
          receipt: receipt?.status,
          logTs: n?.status === 'running' ? n.logTs : undefined,
          lane: n?.shell || def?.shell || undefined,
          status: n?.status || (def?.draft ? 'draft' : 'pending'),
          plan: !!def,
          after: def?.after,
          title: n?.codexWorker?.title || def?.intent || undefined,
          agent: n?.codexWorker?.threadId || n?.by || undefined,
          role: n?.codexWorker?.role,
          job: n?.jobId,
          attempt: c.runs.get(id)?.seq,
          started: n?.startedAt,
          end: n?.endedAt,
          judgmentAt: n?.rejudgedAt ?? n?.endedAt ?? n?.completedAt,
          sec: n?.runSeconds,
          exited: n?.exitCode != null || undefined,
          verdict: n?.verdict,
          verificationState: n?.codexWorker?.verification?.state,
          via: n?.via,
          detail: String(n?.judgeDetail || n?.detail || '').slice(0, 400) || undefined,
          manual: def?.manual || undefined,
          fix: n?.fixing || undefined,
          stopped: n?.fixStopped || undefined,
          review: n?.review?.opinion,
          first: first?.verdict ?? first?.from,
          final: last?.verdict ?? last?.to,
          retries: attempts > 1 ? attempts - 1 : undefined,
        };
        if (row.verdict==='ok' && row.status==='completed') {
          const state=row.verificationState;
          const checked=/^success-declared（[1-9]\d* 项）$/.test(row.via) ||
            (row.via==='codex-checks' && state==='passed');
          goOutcome.set(row,state==='failed'?'suspect':
            row.via==='codex-delivery'?'delivered':
            checked && n.exitCode===0?'verified':'unverified');
        }
        c.nodes.set(id, row);
      }
      c.events = c.events.slice(-100);
      c.prev = incremental ? c.version : null;
      c.delta = incremental ? [...dirty].map((id) => c.nodes.get(id)).filter(Boolean) : [];
      c.version = randomUUID();
      c.rev = rev;
      c.length = lines.length;
      c.last = lines.at(-1);
      c.full = null;
      c.tray = null;
      c.active = [...c.nodes.values()]
        .filter((n) => n.status === 'running' && n.logTs && n.lane !== 'wsl')
        .sort((a, b) => String(b.started).localeCompare(String(a.started)))
        .slice(0, 4);
      bounded(cache, key, c, 4);
    }
    const head = {
      version: c.version,
      title: c.plan.meta?.title,
      workspace: c.plan.meta?.workspace,
      events: c.events.map(e=>({...e,historical:!current(c,e) ||
        (e.t==='node.completed' && c.nodes.get(e.id)?.status!=='completed') ||
        (e.t==='node.failed' && c.nodes.get(e.id)?.status==='completed')})),
    };
    if (since === c.version) return { version: c.version, unchanged: true };
    if (since && since === c.prev) return { ...head, delta: c.delta };
    return (c.full ??= { ...head, nodes: [...c.nodes.values()] });
  }
  snapshot.active = (key) => cache.get(key)?.active || [];
  // Retain only bounded rows for the native panel. Do not duplicate a full history in a tray process.
  snapshot.tray = (key) => {
    const c = cache.get(key);
    if (c.tray) return c.tray;
    const running = [], issues = [], recent = [], pending = [];
    let latest=-Infinity, lastJudgment, lastRow, missingTime=false;
    let waiting=0, errors=0, active=0, verify=0, completed=0, failed=0, manual=0, total=0, done=0;
    const row = n => ({id:n.id, title:n.title || n.id, agent:n.agent, started:n.started,
      status:n.status, verdict:n.verdict, detail:n.detail, receipt:n.receipt, job:n.job});
    for (const n of c.nodes.values()) {
      if (['pending','ready'].includes(n.status)) waiting++;
      if (['failed','timeout'].includes(n.status)) errors++;
      // Only current rows, already filtered for late jobs and archived plans.
      // A preflight failure has no job ID. Never fall back to a stale success
      // when the newest terminal outcome cannot be ordered or identified.
      if (n.verdict || ['failed','timeout','completed','cancelled'].includes(n.status)) {
        const time=typeof n.judgmentAt==='number' ? n.judgmentAt : Date.parse(n.judgmentAt);
        if (!Number.isFinite(time)) missingTime=true;
        if (time>=latest) {
          lastRow=time===latest?undefined:n;
          const bucket = n.status==='completed' && nonAcceptanceBucket(n.verdict,n.verificationState);
          lastJudgment=time===latest ? undefined :
            bucket==='delivered' ? 'delivered' :
            n.status==='failed' && n.verdict==='suspect' && ['strict-unverified','strict-unmet'].includes(n.via) ? n.via :
            bucket==='reportOnly' || (n.status==='completed' && n.via==='codex-turn') ? 'report-only' :
            n.verdict==='ok' && n.via==='exit-code-0' ? 'exit-only' : n.verdict;
          latest=time;
        }
      }
      if (n.plan) { total++; if (n.status==='completed') done++; }
      if (n.status==='completed') completed++;
      if (n.status==='running') {
        active++;
        if(n.exited && !n.verdict) verify++;
        if (running.length<5) running.push(row(n));
      }
      const bad=['failed','timeout','frozen'].includes(n.status)||n.stopped||n.review==='changes';
      if (bad || (n.manual && ['pending','ready'].includes(n.status) &&
        (n.after||[]).every(id=>c.nodes.get(id)?.status==='completed'))) {
        if (bad) failed++; else {manual++;pending.push('manual:'+n.id);}
        if (issues.length<4) issues.push({...row(n),reason:bad?(n.stopped?'修复停止':n.review==='changes'?'需修改':({timeout:'超时',frozen:'冻结'}[n.status]||'失败')):'待派发'});
      }
    }
    for (const e of [...c.events].reverse()) {
      if (!['node.completed','notify.codex'].includes(e.t)) continue;
      const n=c.nodes.get(e.id);
      const receipt=e.t==='notify.codex';
      const historical=!current(c,e)||(!receipt && n?.status!=='completed');
      recent.push({id:e.id,job:e.job,title:historical?(e.id||'工作区'):n.title||n.id,
        historical,verdict:e.verdict,status:receipt?e.status:'completed',receipt:receipt?e.status:undefined,
        reason:(historical?e.job?'历史 · ':'批次未知 · ':'')+(receipt?'回执 '+(e.status||'更新'):e.verdict==='delivered'?'已交付，待主对话验收':e.verificationState==='report-only'?'仅交回报告':'已完成')});
      if(recent.length>=4) break;
    }
    // Preserve tie/missing-time suppression and the existing run/epoch filter.
    c.goLast=missingTime || !lastRow ? undefined :
      lastJudgment==='ok' ? goOutcome.get(lastRow) || 'unverified' :
      lastJudgment==='verified' ? undefined : lastJudgment;
    return c.tray={waiting,errors,lastJudgment:missingTime ? undefined : lastJudgment,planKey:c.planKey,planCompletions:c.planCompletions,successes:c.successes,failures:c.failures,reviews:c.reviews,pending,active,verify,completed,failed,manual,total,done,running,issues,recent};
  };
  snapshot.go = key => {
    const {active,waiting,errors}=snapshot.tray(key);
    return {go:1,active,waiting,errors,lastJudgment:cache.get(key).goLast};
  };
  return snapshot;
}

// Keep the index and the hub's first-plan check on the same bounded header.
export function workspaceHeader(text) {
  const header = text.split('---node:')[0];
  const workspace = header.match(/^workspace:[ \t]*(.+)$/m)?.[1]?.trim();
  const title = header.match(/^(?:title:|# 任务线：)[ \t]*(.+)$/m)?.[1]?.trim();
  return { workspace, title };
}

// Listing workspaces must not replay all their ledgers. Read a bounded header only.
export function workspaceIndex(home) {
  let cached,
    until = 0;
  async function scan() {
    const dirs = (await fs.promises.readdir(home, { withFileTypes: true })).filter(
      (d) => d.isDirectory() && !/^(_orphaned|-mnt-|logs$)/.test(d.name),
    );
    const rows = [];
    let next = 0;
    async function work() {
      while (next < dirs.length) {
        const key = dirs[next++].name,
          dir = path.join(home, key);
        let fh;
        try {
          fh = await fs.promises.open(path.join(dir, 'plan.md'), 'r');
          const buf = Buffer.alloc(4096);
          const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
          rows.push({ wsKey: key, ...workspaceHeader(buf.subarray(0, bytesRead).toString()) });
        } catch {
          try {
            await fs.promises.access(path.join(dir, 'ledger.jsonl'));
            rows.push({ wsKey: key });
          } catch {}
        } finally {
          await fh?.close();
        }
      }
    }
    await Promise.all(Array.from({ length: 6 }, work));
    return rows.sort((a, b) => a.wsKey.localeCompare(b.wsKey));
  }
  return () => {
    if (!cached || Date.now() > until) {
      cached = scan();
      until = Date.now() + 5000;
    }
    return cached;
  };
}
