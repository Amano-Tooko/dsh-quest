import fs from 'node:fs';
import {createRuleHost} from '../plugins/quest-verifier/sdk.js';
import {rules} from '../verifiers/daily-rainfall/index.js';
import {rule} from '../verifiers/mesh-convergence/index.js';

const days=Array.from({length:1826},(_,i)=>[new Date(Date.UTC(2021,0,i+1)).toISOString().slice(0,10),1]);
const cases={};
async function record(key,specs,evidence,expected){
  const host=createRuleHost().load(specs), task={schemaVersion:1,task:key};
  const ref={...task,run:host.begin(task).run};
  const input=host.capture({...ref,evidence});
  const result=await host.verify(ref);
  if(input.status!=='captured'||result.status!==expected||host.canSubmit(result)!==(expected==='passed')) throw Error(key);
  cases[key]={status:result.status,codes:result.checks.map(x=>x.code),hash:result.inputSha256};
}
for(const [key,n,unit,status] of [['rain91',91,'mm','passed'],['rain92',92,'mm','failed'],['unit',91,null,'unverified']]){
  await record(key,rules,{rows:days.slice(n),metadata:unit?{unit}:{}},status);
}
for(const [key,y,status] of [['stable',99,'passed'],['changing',98,'failed'],['partial',null,'unverified']]){
  await record(key,[rule],{levels:y===null?[[4,94],[1,100]]:[[4,94],[2,y],[1,100]]},status);
}
const dir=new URL('../_site/rules/',import.meta.url);
fs.mkdirSync(dir,{recursive:true});
fs.copyFileSync(new URL('./rules.html',import.meta.url),new URL('index.html',dir));
fs.writeFileSync(new URL('rules.js',dir),'const results='+JSON.stringify(cases)+';\n'+fs.readFileSync(new URL('./rules.js',import.meta.url),'utf8'));
