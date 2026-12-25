// Compare stdout decoding for the original plugin and the candidate in isolated children.
// No command lines, paths or other processes' data are emitted or retained.
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-encoding-'));
const dir=path.join(root,'模拟 X');
fs.mkdirSync(dir);
const probe=spawn('python',['-c','import time;time.sleep(55)'],{cwd:dir,windowsHide:true,stdio:'ignore'});
try{
 await once(probe,'spawn');
 for (const [name,original] of [['baseline',true],['candidate',false]]){
  const src=original?execFileSync('git',['-C','../python-manager','show','456f0ea:lib/index.js'],{encoding:'utf8'}):fs.readFileSync('../python-manager-quest-rc/lib/index.js','utf8');
  const mod=path.join(root,name+'.mjs');
  // Instrument only the byte decoding boundary. Keep the plugin's own cwd reader and PowerShell invocation.
  const edited=src.replace('windowsHide: true,','windowsHide: true, encoding:"buffer",').replace('return stdout;','globalThis.sample = stdout; return stdout.toString("utf8");');
  fs.writeFileSync(mod,edited+'\nexport {collectPythonProcesses};');
  await (await import(pathToFileURL(mod))).collectPythonProcesses();
  const result={name};
  for(const enc of ['utf-8','gbk']){
   try{
    const data=JSON.parse(new TextDecoder(enc).decode(globalThis.sample));
    const match=data.procs.find(p=>p.pid===probe.pid);
    result[enc]={found:!!match,exact:match?.cwd?.replace(/[\\/]+$/,'')===dir,invalid:match?.cwd?.includes('\ufffd')};
   }catch{result[enc]='invalid JSON'}
  }
  console.log(JSON.stringify(result));
  delete globalThis.sample;
 }
}finally{
 if(probe.exitCode===null){probe.kill();await once(probe,'exit')}
 fs.rmSync(root,{recursive:true,force:true});
}
