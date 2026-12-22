#!/usr/bin/env node
import os from 'node:os';
import path from 'node:path';
import { governance } from '../lib/codex-governance.mjs';

const [action, ws, id] = process.argv.slice(2);
const standalone = ['list', 'disable', 'dashboard-key', 'lock-dashboard'];
if (!ws || (!standalone.includes(action) && (!['approve', 'reject', 'revoke'].includes(action) || !id))) {
  console.error('dsh-quest-mcp codex-owner list|approve|reject|revoke|disable|dashboard-key|lock-dashboard <absolute-workspace> [gateId|threadId]');
  process.exitCode = 2;
} else {
  try {
    const home = process.env.QUEST_HOME || path.join(os.homedir(), '.dsh', 'quests');
    console.log(JSON.stringify(governance(home).owner(ws, action, id), null, 2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
