import http from 'node:http';
import path from 'node:path';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {startSandbox} from '../tests/lib.mjs';
const port=32929;
const s=await startSandbox({name:'native-'+process.pid,port});
const calls=[];
const fake=http.createServer((req,res)=>{
 calls.push({route:req.url,headers:req.headers});
 const d=JSON.stringify({service:'dsh-quest',protocol:1,version:'0.13.0',instance:'invalid',proof:'untrusted'});
 res.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(d)});
 res.end(d);
});
try{
 fake.listen(0,'127.0.0.1');await once(fake,'listening');
 const p=spawn(path.resolve('qa/TrayChecks.exe'),[s.home,String(port),String(fake.address().port)],{stdio:'inherit',timeout:20000});
 const [code]=await once(p,'exit');
 assert.equal(code,0);
 assert.equal(calls.length,1);
 const req=calls[0];
 assert.equal(req.route,'/api/tray/identity');
 assert(req.headers['x-quest-challenge']&&!req.headers['x-quest-tray']&&!req.headers['x-quest-token']);
 assert(!JSON.stringify(calls).includes(s.token));
 console.log('PASS unconfirmed port received only a nonce, no path, token or signature');
} finally{fake.close();s.stop()}
