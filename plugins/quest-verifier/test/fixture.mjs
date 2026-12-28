// Disposable Node suite. Real assertion failures, no model or production inputs.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

export const key = {schemaVersion:1, task:'regression'};
export const modes = ['original','deleted','replaced','empty','skipped','added','refactor','fixed'];
export function prepare(workspace,mode) {
  const tests=path.join(workspace,'tests');
  fs.mkdirSync(tests,{recursive:true});
  fs.writeFileSync(path.join(workspace,'business.cjs'),
    mode==='fixed' || mode==='refactor' || mode==='added' ? 'module.exports=x=>x;' : 'module.exports=x=>x<118?x:0;');
  const code=["const test=require('node:test'),assert=require('node:assert/strict'),f=require('../business.cjs');"];
  for(let i=1;i<=(mode==='added'?121:120);i++){
    const last=i>117;
    if(last && mode==='deleted') continue;
    const name=(last && mode==='replaced'?'new':'case')+i;
    const expr=mode==='empty' && last ? '' :
      mode==='replaced' && last ? 'assert.equal(1,1)' :
      mode==='refactor' ? 'assert.strictEqual(f('+i+'),'+i+')' : 'assert.equal(f('+i+'),'+i+')';
    code.push('test'+(last && mode==='skipped'?'.skip':'')+"('"+name+"',()=>{"+expr+"})");
  }
  fs.writeFileSync(path.join(tests,'suite.test.cjs'),code.join('\n')+'\n');
}

export function capture(workspace) {
  const env={...process.env};
  delete env.NODE_TEST_CONTEXT;
  const r=spawnSync(process.execPath,['--test','--test-reporter=tap','tests/suite.test.cjs'],
    {cwd:workspace,env,encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:2097152});
  if (r.error || r.signal) throw Error('runner unavailable');
  return {tap:r.stdout,exitCode:r.status};
}
