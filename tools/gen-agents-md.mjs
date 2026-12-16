#!/usr/bin/env node
// gen-agents-md.mjs — write AGENTS.md from the quest usage-discipline template.
// Usage: node tools/gen-agents-md.mjs [--force] [target-dir]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const here = path.dirname(fileURLToPath(import.meta.url));
const template = path.join(here, '..', 'AGENTS.example.md');
const args = process.argv.slice(2);
const force = args.includes('--force');
const targetDir = args.find((a) => !a.startsWith('-')) || process.cwd();
const out = path.join(targetDir, 'AGENTS.md');

if (!fs.existsSync(template)) {
  console.error(`gen-agents-md: template not found: ${template}`);
  process.exit(1);
}
if (fs.existsSync(out) && !force) {
  console.error(`${out} already exists — use --force to overwrite`);
  process.exit(1);
}
fs.copyFileSync(template, out);
console.log(`wrote ${out} (from AGENTS.example.md)`);
