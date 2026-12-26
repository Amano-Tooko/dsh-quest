// Rehearse a retry offline, without reading DSH_HOME or an actual Quest ledger.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportReceipt } from '../../lib/kanban-receipts.mjs';

export async function demo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-receipt-demo-'));
  const ledger = path.join(dir, 'ledger.jsonl');
  const node = 'example-tests';
  const at = seconds => new Date(Date.UTC(2026, 0, 1, 12, 0, seconds)).toISOString();
  const link = { taskId: 'demo-card', sessionId: 'demo-session', taskCreatedAt: at(0) };
  const record = event => fs.appendFileSync(ledger, JSON.stringify(event) + '\n');
  const steps = [];
  async function capture(event) {
    record(event);
    const { status } = await exportReceipt({ dir, ledger, link, node, alias: 'tests' });
    steps.push(status);
  }
  try {
    await capture({ t: 'plan.created', at: at(1), nodes: [node] });
    record({ t: 'node.dispatched', at: at(2), node, jobId: 'r1' });
    record({ t: 'node.exited', at: at(3), node, jobId: 'r1', code: 0 });
    await capture({ t: 'node.failed', at: at(4), node, jobId: 'r1', verdict: 'suspect' });
    record({ t: 'node.dispatched', at: at(5), node, jobId: 'r2' });
    // This late completion belongs to r1. The board must still show r2 running.
    await capture({ t: 'node.completed', at: at(6), node, jobId: 'r1', verdict: 'ok' });
    await capture({ t: 'node.completed', at: at(7), node, jobId: 'r2', verdict: 'ok' });
    const snapshot = JSON.parse(fs.readFileSync(path.join(dir, 'job-receipts.json'), 'utf8'));
    return { synthetic: true, steps, snapshot };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
