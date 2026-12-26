#!/usr/bin/env node
import { parseArgs } from 'node:util';
import path from 'node:path';
import os from 'node:os';
import { readJson, exportReceipt } from '../lib/kanban-receipts.mjs';

const usage = [
  'dsh-quest-mcp kanban-export --demo',
  'dsh-quest-mcp kanban-export --ledger <ledger.jsonl> --link <card.json> --node <Quest ID> --as <short alias>',
].join('\n');
try {
  const string = { type: 'string' };
  const { values: args } = parseArgs({ options: {
    ledger: string, link: string, node: string, as: string,
    help: { type: 'boolean', short: 'h' }, demo: { type: 'boolean' },
  } });
  if (args.help) console.log(usage);
  else if (args.demo) {
    if (Object.keys(args).length !== 1) throw new Error(usage);
    const { demo } = await import('../examples/06-super-kanban/demo.mjs');
    console.log(JSON.stringify(await demo(), null, 2));
  } else {
    if (!args.ledger || !args.link || !args.node || !args.as) throw new Error(usage);
    const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
    if (!path.isAbsolute(home)) throw new Error('DSH_HOME must be absolute.');
    const result = await exportReceipt({
      ledger: args.ledger, node: args.node, alias: args.as, link: readJson(args.link, 4096),
      dir: path.join(home, 'storages', 'super-kanban'),
    });
    console.log(JSON.stringify(result));
  }
} catch (error) {
  // Never echo local file names, event text, copied card data or bad argument values.
  const message = { EEXIST: 'Export locked. Check for another writer.', ENOENT: 'Check file paths and board storage.' };
  console.error(error.code ? message[error.code] || usage : error.message);
  process.exitCode = 1;
}
