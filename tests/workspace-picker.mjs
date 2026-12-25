import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {governance} from '../lib/codex-governance.mjs';
import {startSandbox} from './lib.mjs';

const sb=await startSandbox({name:'picker-'+randomUUID(),port:3197});
try {
  const root=sb.ws.ws, child=root+'/out/独立项目';
  const key=s=>s.replaceAll(':','').replaceAll('/','-');
  const read=async(route='workbench/index')=>(await sb.api('GET','/api/'+route)).json;
  const keys=data=>data.workspaces.map(w=>w.wsKey);
  const files=[root,child,root+'/out/job',root+'-sibling'];
  for(const ws of files){
    fs.mkdirSync(ws,{recursive:true});
    const dir=path.join(sb.home,key(ws));
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'plan.md'),'workspace: '+ws+'\n');
  }
  const bare=path.join(sb.home,key(root) + '-out-another');
  fs.mkdirSync(bare);
  fs.writeFileSync(path.join(bare,'ledger.jsonl'),'');
  const all=keys(await read());
  assert.ok(all.includes(path.basename(bare)) && files.every(ws=>all.includes(key(ws))));
  const state=path.join(sb.home,'converge-state.json');
  const raw=JSON.stringify({[key(root)]:{mainSessionId:'session-'+randomUUID()},[key(files[2])]:{quiet:true}});
  fs.writeFileSync(state,raw);
  assert.deepEqual(keys(await read()),[key(root)]);
  const policy=governance(sb.home);
  const gate=policy.profile(child,randomUUID(),'main').gateId;
  assert.deepEqual(keys(await read()),[key(root)]);
  policy.owner(child,'approve',gate);
  const main=[key(root),key(child)].sort();
  assert.deepEqual(keys(await read()).sort(),main);
  assert.deepEqual(keys(await read('workbench/index?all=1')),all);
  assert.deepEqual((await read('workspaces?codex=1')).mainKeys.sort(),main);
  assert.equal(fs.readFileSync(state,'utf8'),raw);
  console.log('PASS standalone, DSH registration, independent nested Codex main, pending role, full history, read-only');
} finally {sb.stop();}
