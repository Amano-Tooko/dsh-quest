// Siblings: dsh-task-summary at 6256a5a and python-manager-quest-rc with
// the candidate patch. --baseline reads 456f0ea from python-manager via Git.
// Never load the user profile of the running DSH host.
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {adapters} from '../lib/workbench-plugins.mjs';
import {pathToFileURL} from 'node:url';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qwin-'));
let py,server;
const workers=[];
try{
 const root=path.join(temp,process.argv.includes('--cjk')?'实验 A':'Lab A');fs.mkdirSync(root);
 const summary=path.resolve('../dsh-task-summary'),resource=path.resolve('../python-manager');
 const fromGit=(repo,rev)=>execFileSync('git',['-C',repo,'show',rev+':lib/index.js']);
 const candidate=path.resolve('../python-manager-quest-rc/lib/index.js');
 fs.writeFileSync(path.join(temp,'resource.mjs'),process.argv.includes('--baseline')?fromGit(resource,'456f0ea'):fs.readFileSync(candidate));
 assert.ok(fs.readFileSync(path.join(summary,'lib/index.js')).equals(fromGit(summary,'6256a5a')));
 process.env.USERPROFILE=process.env.HOME=temp;
 assert.equal(os.homedir(),temp);
 fs.mkdirSync(path.join(temp,'.dsh'));
 fs.writeFileSync(path.join(temp,'.dsh/task-summary.json'),JSON.stringify({tasks:[
 {workspace:root,title:'lab',next:'check',done:['start'],status:'active'},
 {workspace:root+'B',title:'other'}, {title:'unassigned'}]}));
 const routes=new Map(),ctx={webServer:{register:x=>routes.set(x.path,x.handler)},tools:{register(){}},inject:(_,cb)=>cb(ctx),effect:f=>f()};
 for(const file of [path.join(summary,'lib/index.js'),path.join(temp,'resource.mjs')])
   (await import(pathToFileURL(file))).apply(ctx);
 const cookie='sid='+randomUUID();
 server=http.createServer((req,res)=>{
   const handler=routes.get(req.url.split('?')[0]);
   if(!handler||req.headers.cookie!==cookie){res.writeHead(403);res.end();return}
   handler(req,res);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const config={summary:true,resource:true,origin:'http://127.0.0.1:'+server.address().port};
 const read=adapters(cookie);
 assert.equal((await adapters('bad')(config,'summary',root)).tasks,undefined);
 const s=await read(config,'summary',root);
 assert.deepEqual(s.tasks,[{title:'lab',status:'active',next:'check',done:['start']}]);
 console.log('PASS original task-summary HTTP handler, authenticated isolated workspace');
 const file=path.join(root,'load.py');
 fs.writeFileSync(file,'import time\na=bytearray(8388608)\nend=time.time()+160\nwhile time.time()<end:\n sum(range(50000))\n time.sleep(.001)\n');
 py=spawn('python',[file],{cwd:root,windowsHide:true,stdio:'ignore'});
 workers.push(py);await once(py,'spawn');
 const names=['中文目录','Mixed 项目 2026','Lab A','Lab AB'];
 const matrix=process.argv.includes('--matrix');
 const groups=new Map([[root,[py.pid]]]);
 if(matrix)for(const name of names){
   const folder=path.join(temp,name);
   fs.mkdirSync(folder,{recursive:true});
   fs.writeFileSync(path.join(folder,'same.py'),'import time;time.sleep(160)');
   if(!groups.has(folder))groups.set(folder,[]);
   for(let i=0;i<2;i++){
     const worker=spawn('python',['same.py'],{cwd:folder,windowsHide:true,stdio:'ignore'});
     workers.push(worker);await once(worker,'spawn');groups.get(folder).push(worker.pid);
   }
 }
 for(let i=0;i<2;i++){
   await new Promise(r=>setTimeout(r,i?10500:1000));
   const d=await read(config,'resource',root);
   console.log(JSON.stringify({cpu:d.cpu,memory:d.memory,gpu:d.gpu,used:d.used,total:d.total,match:d.tasks?.some(t=>t.pid===py.pid),mem:d.tasks?.find(t=>t.pid===py.pid)?.mem,message:d.message}));
   assert.ok(d.tasks?.some(t=>t.pid===py.pid&&t.mem>0)&&d.memory>0&&(i===0||Number.isFinite(d.cpu)));
 }
 if(matrix){
   for (const [folder,expected] of groups){
     const query=folder.replace(/^[A-Z]/,v=>v.toLowerCase()).replaceAll('\\','/')+'/';
     const result=await adapters(cookie)(config,'resource',query);
     assert.deepEqual(result.tasks?.map(t=>t.pid).sort(),[...expected].sort());
     console.log('PASS exact membership',path.basename(folder),expected.length,'mixed slashes and drive case');
   }
   const empty=await read(config,'resource',path.join(temp,'absent'));
   assert.equal(empty.tasks?.length,0);
   assert.equal(empty.cpu,null);
   assert.equal(empty.matchStatus,'unconfirmed');
   console.log('PASS unknown usage, no fallback to zero');
 }
}finally{
 server?.close();
 await Promise.all(workers.filter(w=>w.exitCode===null&&w.pid).map(async w=>{const exit=once(w,'exit');w.kill();await exit}));
 fs.rmSync(temp,{recursive:true,force:true});
}
