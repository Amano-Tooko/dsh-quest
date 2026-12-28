// Replay the real isolated verifier with synthetic Node tests. Persist no test
// text, diagnostics, absolute paths, run IDs or raw command output in Pages.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createVerifier} from '../plugins/quest-verifier/core.js';
import {registerSuite,recordSuite} from '../plugins/quest-verifier/suite.js';
import {prepare,capture,key} from '../plugins/quest-verifier/test/fixture.mjs';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quest-replay-'));
const workspace=path.join(dir,'work'),stateDir=path.join(dir,'control');
const titleSet=tap=>new Set(Array.from(tap.matchAll(/^# Subtest: (.+)$/gm),m=>m[1]));
const minus=(a,b)=>[...a].filter(x=>!b.has(x)).length;
const source=()=>fs.readFileSync(path.join(workspace,'tests/suite.test.cjs'));
const output={};
try {
  fs.mkdirSync(workspace);
  fs.mkdirSync(stateDir);
  const options={workspace,stateDir};
  prepare(workspace,'original');
  const first=capture(workspace), tests=titleSet(first.tap), file=source();
  const {baseline,failed,total}=registerSuite(options,{...key,suite:'tests',...first});
  assert.equal(total,120);
  assert.equal(failed,3);
  const api=createVerifier(options);
  for(const mode of ['original','fixed','deleted','replaced','empty','skipped','refactor']){
    prepare(workspace,mode);
    const {run}=await api.begin({...key,baseline});
    const attempt=capture(workspace);
    const measured=titleSet(attempt.tap);
    const row=recordSuite(options,{...key,run,baseline,...attempt});
    assert.equal(row.status,'recorded');
    const result=await api.verify({...key,run});
    assert.equal(result.ready,mode==='fixed');
    assert.equal(result.run,run);
    const {passed,total,skipped,failed}=row;
    const {status,ready}=result;
    output[mode]={total,passed,skipped,failed,exit:attempt.exitCode,removed:minus(tests,measured),
      added:minus(measured,tests),changed:!source().equals(file),status,ready};
    console.log(mode,passed+'/'+total,status,result.checks[0].reason);
  }
} finally {
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
const target=fileURLToPath(new URL('../workbench/demo.js',import.meta.url));
const old=fs.readFileSync(target,'utf8');
const prefix='const verifierReplay = ';
const line=prefix+JSON.stringify(output)+';';
if (process.argv.includes('--write')) {
  const next=old.includes(prefix) ? old.replace(/^const verifierReplay = .*;$/m,line) :
    old.trimEnd()+'\n// Generated with node tools/record-verifier-demo.mjs --write\n'+line+'\n';
  fs.writeFileSync(target,next);
} else {
  assert.equal(old.split(/\r?\n/).find(v=>v.startsWith(prefix)),line,'stale replay, regenerate and review');
  console.log('PASS candidate and replay agree for all seven runs');
}
