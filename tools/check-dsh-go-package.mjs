// Run tools/pack-dsh-go.mjs first. Never use a live DSH profile or registry.
// Node 24, local dsh-go-market checkout with its dependencies, DSH and pnpm.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const root=path.resolve(import.meta.dirname,'..'), out=path.join(root,'qa/go-q3');
const market=path.resolve(process.env.GO_MARKET || path.join(out,'market'));
const cli=process.env.DSH_TEST_CLI || path.join(process.env.APPDATA,'npm/node_modules/@deepseek-ai/dsh/lib/bin.js');
const {inspect,unpack}=await import(pathToFileURL(path.join(market,'scripts/core.mjs')));
const Ajv=createRequire(path.join(market,'package.json'))('ajv');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const entry=json(path.join(root,'market-draft/plugins/dsh-go-quest.json'));
const check=new Ajv().compile(json(path.join(market,'schema/plugin.schema.json')));
assert.ok(check(entry),JSON.stringify(check.errors));
const {name,version}=entry, file=name+'-'+version+'.tgz';
const tar=path.join(out,file), tarball=fs.readFileSync(tar);
const digest=alg=>createHash(alg).update(tarball);
const sha=digest('sha256').digest('hex');
assert.equal(fs.readFileSync(tar+'.sha256','utf8').trim(),sha+'  '+file);
// Synthetic packument and empty advisory response only test the offline code path.
const packument={time:{[version]:new Date().toISOString()},versions:{[version]:{dist:{
  integrity:'sha512-'+digest('sha512').digest('base64'),tarball:'https://registry.npmjs.org/'+name+'/-/'+file,
}}}};
const report=await inspect(entry,{packument,tarball,advisories:{},fetcher:()=>assert.fail('unexpected request')});
assert.equal(report.status,'passed',JSON.stringify(report.denials));
assert.equal(report.dshGo.adapted,true);
const {files}=await unpack(tarball);
assert.deepEqual([...files.keys()].sort(),['LICENSE','README.md','cordis.patch.yml','flow.js','go.js','index.js','package.json','panel.js','verifier/checks.js','verifier/core.js','verifier/count.js','verifier/roots.js','verifier/sdk.js','verifier/storage.js','verifier/suite.js','verify.js']);
const manifest=JSON.parse(files.get('package.json'));
assert.equal(manifest.name,entry.name);
assert.equal(manifest.version,entry.version);
assert.equal(manifest.description,entry.summary.en);
const verifier=fs.readFileSync(path.join(root,'qa/dsh-quest-verifier-0.4.0.tgz'));
assert.equal(createHash('sha256').update(verifier).digest('hex'),
  'b74924ffc7493225e9d5c734c910a8a1fa4a794ec44ac614b1dcb0234ee719f1','Use the original npm Verifier tarball');
const official=await unpack(verifier);
for(const f of ['core.js','checks.js','storage.js','roots.js','sdk.js','suite.js']){
  assert.deepEqual(files.get('verifier/'+f),official.files.get(f),f);
}
console.log('PASS six runtime modules identical to published dsh-quest-verifier 0.4.0');
assert.equal(manifest.license,'MIT');
assert.equal(manifest.dependencies,undefined);
assert.equal(manifest.scripts,undefined);
assert.equal(manifest.dshGo.title,'Quest');
assert.match(files.get('cordis.patch.yml').toString(),/id: quest-go\s+name: dsh-go-quest\s*$/);
for (const content of files.values())
  assert.doesNotMatch(content.toString(),/\b[A-Z]:[\\/]|[\\/]Users[\\/]|[\\/]home[\\/]|[?&]token=|BEGIN PRIVATE KEY|\bgh[pousr]_[\w]{20,}/i);
const brief={sha,market:'offline fixtures only; no registry/advisory lookup',risk:report.risk,evidence:report.evidence,adapted:report.dshGo,files:[...files.keys()]};
console.log('PASS offline schema + market inspect',JSON.stringify(brief));

const lab=fs.mkdtempSync(path.join(out,'verify-')), home=path.join(lab,'.dsh');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES|PROGRAMFILES\(X86\)|SYSTEMDRIVE)$/i.test(k)));
Object.assign(env,{DSH_HOME:home,USERPROFILE:lab,HOME:lab,TEMP:lab,TMP:lab,APPDATA:path.join(lab,'Roaming'),
  LOCALAPPDATA:path.join(lab,'Local'),PNPM_HOME:path.join(lab,'pnpm'),DO_NOT_TRACK:'1',NO_COLOR:'1',
  npm_config_cache:path.join(lab,'cache'),npm_config_offline:'true',npm_config_update_notifier:'false'});
const npm=process.env.npm_execpath || path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
function run(bin,args,cwd=lab) {
  return execFileSync(process.execPath,[bin,...args],{env,cwd,timeout:50000,encoding:'utf8',stdio:'pipe'});
}
fs.writeFileSync(path.join(lab,'package.json'),'{"private":true}');
run(npm,['install','--offline','--no-audit','--no-fund','--ignore-scripts',tar]);
const dir=path.join(lab,'node_modules',name);
for (const [key,bytes] of files) assert.deepEqual(fs.readFileSync(path.join(dir,key)),bytes);
console.log('PASS npm install from tarball, fresh empty offline cache, byte match');
const older='0.1.0';
const previous=path.join(root,'qa',name+'-'+older+'.tgz');
assert.equal(createHash('sha256').update(fs.readFileSync(previous)).digest('hex'),
  'd051d1a28a873d5fefd2d216889d6152dd249d97630c865d5b6e76fa4ea60956','Use the original npm 0.1.0 tarball');
const profile=path.join(home,'profiles/web');
const plugin=(...args)=>run(cli,['plugin','--profile','web',...args]);
const checkProfile=target=>{
  const meta=json(path.join(profile,'package.json'));
  assert.equal(meta.dsh.profile.bundles.filter(k=>k===name).length,target?1:0);
  assert.equal(Object.hasOwn(meta.dependencies||{},name),!!target);
  if (target) assert.equal(json(path.join(profile,'node_modules',name,'package.json')).version,target);
};
const add=(tgz,v)=>{plugin('add','--offline',tgz);checkProfile(v)};
const remove=()=>{plugin('remove',name);checkProfile(null)};
add(tar,version);
add(tar,version);
remove();
add(previous,older);
add(tar,version);
add(previous,older);
remove();
console.log('PASS real DSH CLI profile add, repeat, remove, upgrade and rollback (published 0.1.0)');

const legacy=path.join(root,'dsh-plugin');
const mobile=await import(pathToFileURL(path.join(dir,'index.js')));
const full=await import(pathToFileURL(path.join(legacy,'index.js')));
function host() {
  const names=new Set(),disposers=[];
  return {names,tools:{registered:k=>names.has(k),register:t=>{assert.ok(!names.has(t.name));names.add(t.name)}},
    on:(_,fn)=>disposers.push(fn),close:()=>disposers.forEach(f=>f())};
}
const ctx=host();
mobile.apply(ctx);mobile.apply(ctx);
assert.deepEqual([...ctx.names].sort(),['quest_go_verify','quest_verdicts']);
ctx.close();
const other=host();
full.apply(other);mobile.apply(other);
assert.ok(other.names.has('quest_plan'));
const siblings=path.join(lab,'coexist/node_modules');
const old=path.join(siblings,'dsh-quest');
fs.mkdirSync(old,{recursive:true});
fs.cpSync(dir,path.join(siblings,name),{recursive:true});
fs.copyFileSync(path.join(legacy,'package.json'),path.join(old,'package.json'));
const reverse=host();
const second=await import(pathToFileURL(path.join(siblings,name,'index.js')));
second.apply(reverse);
assert.equal(reverse.names.size,0);
full.apply(reverse);
assert.ok(reverse.names.has('quest_plan'));
assert.equal(reverse.names.size,other.names.size);
console.log('PASS duplicate tool guard; legacy first and sibling-first (isolated registries)');
const installed=path.relative(out,dir);
fs.writeFileSync(path.join(out,'package-check.json'),JSON.stringify({...brief,installed},null,2)+'\n');
