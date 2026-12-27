// Stage the canonical template only for npm pack. Refuse to replace an existing file.
import {copyFileSync, constants, readFileSync, unlinkSync} from 'node:fs';
const source = new URL('../PLAN-TEMPLATE.md', import.meta.url);
const staged = new URL('./PLAN-TEMPLATE.md', import.meta.url);
if (process.argv.includes('--clean')) {
  if (!readFileSync(source).equals(readFileSync(staged))) throw Error('Staged template changed, preserving it');
  unlinkSync(staged);
} else {
  copyFileSync(source, staged, constants.COPYFILE_EXCL);
}
