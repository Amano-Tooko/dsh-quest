// Run with npm run test:pack from this package. Every npm operation is offline.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const source = fileURLToPath(new URL('../',import.meta.url));
const dir = fs.mkdtempSync(path.join(tmpdir(),'quest-package-'));
const node = (args,extra={})=>execFileSync(process.execPath,args,{
  cwd:dir,encoding:'utf8',timeout:60000,windowsHide:true,...extra});
const npm = (...args)=>node([process.env.npm_execpath,...args,'--offline','--ignore-scripts',
  '--no-fund','--no-audit','--no-update-notifier','--json']);
try {
  fs.writeFileSync(path.join(dir,'package.json'),'{"private":true,"type":"module"}');
  const [pkg] = JSON.parse(npm('pack',source));
  assert.equal(pkg.name,'dsh-quest-verifier');
  const tgz = path.join(dir,pkg.filename);
  const sha = createHash('sha256').update(fs.readFileSync(tgz)).digest('hex');
  const files = pkg.files.map(f=>f.path).sort();
  assert.deepEqual(files,[
    'CHANGELOG.md','CORE.md','CORE.zh.md','HOST.md','LICENSE','README.md','README.zh.md',
    'RELEASING.md','sdk.js','SDK.md','SDK.zh.md','SUITE.md','suite.js','checks.js','cli.js','cordis.patch.yml','core.js','effect.mjs','example.py',
    'index.js','mcp.js','package.json','roots.js','schema.json','storage.js','trace.js'
  ].sort());
  npm('install',tgz);
  const installed = path.join(dir,'node_modules',pkg.name);
  const meta = JSON.parse(fs.readFileSync(path.join(installed,'package.json')));
  assert.equal(meta.version,pkg.version);
  assert.equal(meta.bin['quest-verifier'],'./cli.js');
  assert.equal(Object.keys(meta.dependencies ?? {}).length,0);
  assert(!meta.exports['./budget']);
  assert(!fs.existsSync(path.join(dir,'node_modules','dsh-quest-service')));
  node(['--input-type=module','-e',[
    "import assert from 'node:assert/strict';",
    "import {apply} from 'dsh-quest-verifier';",
    "import {createRuleHost,defineRule} from 'dsh-quest-verifier/sdk';",
    "import {registerSuite,recordSuite} from 'dsh-quest-verifier/suite';",
    "import {createVerifier} from 'dsh-quest-verifier/core';",
    "import {checkTrace, checkTaskTraces} from 'dsh-quest-verifier/trace';",
    "import {checkEffect} from 'dsh-quest-verifier/effect';",
    "for (const fn of [apply,createRuleHost,defineRule,createVerifier,registerSuite,recordSuite,checkTrace,checkTaskTraces,checkEffect]) assert.equal(typeof fn,'function');",
  ].join('\n')]);
  node(['--test',path.join(source,'test/trace.mjs'),path.join(source,'test/standalone.mjs'),path.join(source,'test/suite.mjs'),path.join(source,'test/sdk.mjs')],
    {env:{...process.env,QUEST_VERIFIER_PACKAGE:installed},stdio:'inherit'});
  console.log('PASS offline',pkg.filename,files.length,'files, SHA-256',sha);
} finally {
  fs.rmSync(dir,{force:true,recursive:true,maxRetries:5});
}
