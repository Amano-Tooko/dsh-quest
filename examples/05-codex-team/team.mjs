import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { governance } from '../../lib/codex-governance.mjs';

export async function team({ home, ws, base, token }) {
  console.log('Offline demo / 离线演示 · synthetic Codex workers, real Quest and Node checks');
  const main = randomUUID();
  // The example owns a fresh temporary home. Real clients must use the role workflow.
  const policy = governance(home);
  policy.owner(ws, 'approve', policy.profile(ws, main, 'main').gateId);
  const client = new Client({ name: 'codex', version: '1' });
  async function call(name, args = {}) {
    const result = await client.callTool({ name, arguments: args, _meta: { threadId: main } });
    if (result.isError) throw Error(name + ' failed · ' + result.content[0].text.slice(0, 180));
    return JSON.parse(result.content[0].text);
  }
  async function assign(title, handoff, file) {
    const job = await call('quest_spawn', {
      ws, title, handoff, target: 'codex', receipt: 'queue', requestId: randomUUID(),
      ...(file ? { role: 'worker', sandbox: 'scoped-write', writePaths: [file], verification: 'parent' }
               : { role: 'reviewer', sandbox: 'read-only' }),
    });
    const row = await call('quest_wait', { ws, node: job.nodeId, jobId: job.jobId, seconds: 20 });
    assert.equal(row.status, 'completed', title + ' did not complete');
    assert.equal(row.jobId, job.jobId);
    assert.equal(row.codexWorker.verification.state, file ? 'pending-parent' : 'report-only');
    if (file) {
      assert.equal(row.verdict, 'delivered');
      assert.deepEqual(row.codexWorker.filesChanged, [file]);
    } else {
      assert.equal(row.codexWorker.sandbox, 'read-only');
      assert.equal(row.summary, 'Review complete');
    }
    console.log(title, row.codexWorker.verification.state);
    return row;
  }
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [fileURLToPath(new URL('../../mcp-server.mjs', import.meta.url))],
      env: { QUEST_CLIENT: 'codex', QUEST_HOME: home, QUEST_URL: base, QUEST_TOKEN: token },
    }));
    const { capabilities } = await call('quest_capabilities');
    assert.ok(capabilities.codexScopedWrite && capabilities.codexWorkerVerification);
    for (const file of ['name.cjs', 'greet.cjs']) fs.writeFileSync(path.join(ws, file), '// TODO');
    const patches = await Promise.all([
      assign('Normalize', 'NORMALIZE_NAME Trim the name. Default to Guest.', 'name.cjs'),
      assign('Greeting', 'FORMAT_GREETING Call name.cjs to build the greeting.', 'greet.cjs'),
    ]);
    const review = await assign('Review', 'REVIEW_BOTH Inspect the integration without editing.');
    const { items } = await call('quest_receipts', { ws });
    assert.equal(items.length, 3);
    for (const row of [...patches, review]) {
      const receipt = items.find(r => r.jobId === row.jobId);
      assert.equal(receipt?.verificationState, row.codexWorker.verification.state);
    }
    const { line } = await call('quest_status', { ws });
    const { delivered, reportOnly, ok } = line.verdictBuckets;
    assert.deepEqual([delivered, reportOnly, ok], [2, 1, 0]);
    console.log('3 receipts · delivered=2 reportOnly=1 ok=0');
    // The parent owns the acceptance test. It is outside both workers' write paths.
    execFileSync(process.execPath, ['-e', [
      "const assert = require('node:assert/strict');",
      "const greet = require('./greet.cjs');",
      "assert.equal(greet('  Ada  '), 'Hello, Ada!');",
      "assert.equal(greet('   '), 'Hello, Guest!');",
    ].join('\n')], { cwd: ws, windowsHide: true });
    console.log('Parent checks passed · 2/2');
  } finally {
    await client.close();
  }
}
