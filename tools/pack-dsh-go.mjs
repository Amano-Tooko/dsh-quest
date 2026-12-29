// Offline build of the standalone read-only DSH bundle. No publication step.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=path.resolve(import.meta.dirname,'..');
const out=path.join(root,'qa/go-q3');
const json=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const entry=json('market-draft/plugins/dsh-go-quest.json');
const source=path.join(root,'plugins/dsh-go-quest');
const pkg=json('plugins/dsh-go-quest/package.json');
assert.equal(pkg.name,'dsh-go-quest');
assert.equal(pkg.name,entry.name);
assert.equal(pkg.version,entry.version);
assert.equal(pkg.description,entry.summary.en);
assert.equal(pkg.dshGo.title,'Quest');
assert.deepEqual(entry.title,{en:'Quest',zh:'Quest'});
assert.equal(pkg.dsh.bundle.patch,'./cordis.patch.yml');
assert.equal(pkg.dshGo.contributes['composer.strip'][0].panel,undefined);
// npm pack runs directly in the plugin directory too. Fail on drift between
// the offline copy and the exact reviewed Verifier source in this checkout.
const verifier=['core.js','checks.js','suite.js','storage.js','roots.js','sdk.js'];
assert.equal(json('plugins/quest-verifier/package.json').version,'0.4.0');
for(const file of [...verifier,'count.js']){
  const original=file==='count.js'?'verifiers/author-template/index.js':'plugins/quest-verifier/'+file;
  assert.deepEqual(fs.readFileSync(path.join(source,'verifier',file)),fs.readFileSync(path.join(root,original)),original);
}
fs.mkdirSync(out,{recursive:true});
const cli=process.env.npm_execpath || path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
const cmd=fs.existsSync(cli)?[process.execPath,cli]:['npm'];
const [info]=JSON.parse(execFileSync(cmd[0],[...cmd.slice(1),'pack','--offline','--ignore-scripts','--json','--pack-destination',out],
  {cwd:source,encoding:'utf8'}));
assert.deepEqual(info.files.map(f=>f.path).sort(),['package.json',...pkg.files.filter(f=>f!=='verifier'),
  ...[...verifier,'count.js'].map(f=>'verifier/'+f)].sort());
const digest=createHash('sha256').update(fs.readFileSync(path.join(out,info.filename))).digest('hex');
fs.writeFileSync(path.join(out,info.filename+'.sha256'),digest+'  '+info.filename+'\n');
console.log(info.filename,info.size,'bytes',digest,info.files.map(f=>f.path).join(', '));
