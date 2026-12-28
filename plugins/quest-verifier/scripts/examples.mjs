// Run via npm --prefix plugins/quest-verifier run test:sdk --offline [-- --gate].
// Never touch an existing installation. Each run leaves a fresh private QA directory.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const qa=path.join(root,'qa');
fs.mkdirSync(qa,{recursive:true});
const dir=fs.mkdtempSync(path.join(qa,'sdk-'));
const env={...process.env,npm_config_cache:path.join(dir,'empty-cache'),NODE_PATH:''};
const node=(args,extra={})=>execFileSync(process.execPath,args,{
  cwd:dir,env,encoding:'utf8',windowsHide:true,timeout:90000,...extra});
const npm=(...args)=>JSON.parse(node([process.env.npm_execpath,...args,
  '--offline','--ignore-scripts','--no-fund','--no-audit','--no-update-notifier','--json']));
fs.writeFileSync(path.join(dir,'package.json'),'{"private":true,"type":"module"}');
console.log('Artifacts',dir);
const packages=[];
for(const relative of ['plugins/quest-verifier','verifiers/daily-rainfall',
    'verifiers/mesh-convergence','verifiers/author-template']){
  const src=path.join(root,relative);
  const manifest=JSON.parse(fs.readFileSync(path.join(src,'package.json')));
  const [pkg]=npm('pack',src);
  const files=pkg.files.map(f=>f.path).sort();
  assert.equal(pkg.name,manifest.name);
  assert.deepEqual(files,['package.json',...manifest.files].sort());
  const sha256=createHash('sha256').update(fs.readFileSync(path.join(dir,pkg.filename))).digest('hex');
  packages.push({file:pkg.filename,sha256,files});
  console.log(pkg.filename,sha256,files.length,'files');
}
fs.writeFileSync(path.join(dir,'packages.json'),JSON.stringify(packages,null,2)+'\n');
npm('install',...packages.map(p=>'./'+p.file));
const lock=JSON.parse(fs.readFileSync(path.join(dir,'package-lock.json')));
assert.equal(Object.keys(lock.packages).length,1+packages.length);
assert(!Object.hasOwn(lock.packages,'node_modules/dsh-quest-service'));
for(const pkg of packages) {
  const entry=Object.values(lock.packages).find(p=>p.resolved==='file:'+pkg.file);
  assert(entry && entry.integrity, pkg.file);
}
function run(name,args,extra) {
  const output=node(args,extra);
  fs.writeFileSync(path.join(dir,name+'.log'),output);
  console.log(output.split(/\r?\n/).filter(l=>l && !l.startsWith('{"schemaVersion"')).join('\n'));
}
run('rain',['node_modules/quest-example-daily-rainfall/demo.mjs','--json']);
run('mesh',['node_modules/quest-example-mesh-convergence/demo.mjs']);
run('template',['--input-type=module','-e',[
  "import assert from 'node:assert/strict';",
  "import {createRuleHost} from 'dsh-quest-verifier/sdk';",
  "import {rule} from 'quest-example-author-template';",
  "const host=createRuleHost().register(rule), task={schemaVersion:1,task:'count'};",
  "for(const [count,status] of [[10,'passed'],[9,'failed'],[null,'unverified']]) {",
  "  const ref={...task,run:host.begin(task).run};",
  "  host.capture({...ref,evidence:{count}});",
  "  const report=await host.verify(ref);",
  "  assert.equal(report.status,status);",
  "  assert.equal(host.canSubmit(report),status==='passed');",
  "  console.log('count',count,status);",
  "}"
].join('\n')]);
if(process.argv.includes('--gate')) {
  run('gate',[path.join(root,'tests/quest-sdk-gate.mjs')],{env:{...env,QUEST_SDK_ROOT:dir}});
}
console.log('PASS clean offline rule packages',dir);
