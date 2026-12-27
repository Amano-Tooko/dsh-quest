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
const legacy=json('dsh-plugin/package.json');
const inputs={
  'index.js':'plugins/dsh-go-quest/index.js',
  'cordis.patch.yml':'plugins/dsh-go-quest/cordis.patch.yml',
  'README.md':'plugins/dsh-go-quest/README.md',
  'go.js':'dsh-plugin/go.js','flow.js':'dsh-plugin/flow.js','panel.js':'dsh-plugin/panel.js',
  LICENSE:'LICENSE',
};
const pkg={
  name:entry.name,version:entry.version,description:entry.summary.en,
  license:'MIT',homepage:entry.homepage,type:'module',main:'index.js',
  exports:{'.':'./index.js','./package.json':'./package.json'},
  engines:{node:'^24.22.3 || >=26.13.1',dsh:'0.3.0-rc.3'},
  files:Object.keys(inputs),dsh:{bundle:legacy.dsh.bundle},dshGo:legacy.dshGo,
};
// A static panel link makes even a dormant bundle tappable on the stock bridge.
// Register the tap at runtime only if this bundle owns the tool.
delete pkg.dshGo.contributes['composer.strip'][0].panel;
assert.equal(pkg.name,'dsh-go-quest');
assert.equal(pkg.dshGo.title,'Quest');
assert.deepEqual(entry.title,{en:'Quest',zh:'Quest'});
assert.equal(pkg.dsh.bundle.patch,'./cordis.patch.yml');
fs.mkdirSync(out,{recursive:true});
const stage=fs.mkdtempSync(path.join(out,'build-'));
for (const [file,source] of Object.entries(inputs)) fs.copyFileSync(path.join(root,source),path.join(stage,file));
fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(pkg,null,2)+'\n');
const cli=process.env.npm_execpath || path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
const cmd=fs.existsSync(cli)?[process.execPath,cli]:['npm'];
const [info]=JSON.parse(execFileSync(cmd[0],[...cmd.slice(1),'pack','--offline','--ignore-scripts','--json','--pack-destination',out],
  {cwd:stage,encoding:'utf8'}));
assert.deepEqual(info.files.map(f=>f.path).sort(),['package.json',...pkg.files].sort());
const digest=createHash('sha256').update(fs.readFileSync(path.join(out,info.filename))).digest('hex');
fs.writeFileSync(path.join(out,info.filename+'.sha256'),digest+'  '+info.filename+'\n');
console.log(info.filename,info.size,'bytes',digest,info.files.map(f=>f.path).join(', '));
