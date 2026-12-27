import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const root=path.resolve(import.meta.dirname,'..');
const source=path.join(root,'dsh-plugin');
const expected=fs.readFileSync(path.join(root,'PLAN-TEMPLATE.md'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'quest-pack-'));
function npm(cwd,...args) {
  const cli=process.env.npm_execpath || path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
  const options={cwd,encoding:'utf8'};
  return fs.existsSync(cli) ? execFileSync(process.execPath,[cli,...args],options)
    : execFileSync('npm',args,options);
}
async function check(dir, template) {
  const {apply}=await import(pathToFileURL(path.join(dir,'index.js')));
  let plan;
  apply({tools:{register(t){if(t.name==='quest_plan') plan=t;}}});
  assert.ok(plan.description.includes(template), 'quest_plan must point at its own readable template');
  assert.deepEqual(fs.readFileSync(template),expected);
}
try {
  await check(source,path.join(root,'PLAN-TEMPLATE.md'));
  const [pkg]=JSON.parse(npm(source,'pack','--json','--pack-destination',temp));
  console.log(pkg.files.map(f=>f.path).join(', '));
  fs.writeFileSync(path.join(temp,'package.json'),'{"private":true}');
  npm(temp,'install','--offline','--ignore-scripts','--no-fund','--no-audit','./'+pkg.filename);
  const installed=path.join(temp,'node_modules','dsh-quest');
  assert.equal(fs.existsSync(path.join(installed,'..','PLAN-TEMPLATE.md')),false);
  await check(installed,path.join(installed,'PLAN-TEMPLATE.md'));
  console.log('PASS source and external offline install: template byte-identical');
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
