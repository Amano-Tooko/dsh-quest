import { startSandbox } from './lib.mjs';
import {createHmac,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const port=32925;
const sandbox=await startSandbox({name:'tray-proof-'+process.pid,port});
const origin='http://127.0.0.1:'+port;
const nonce=()=>randomBytes(16).toString('hex');
const mac=(...fields)=>createHmac('sha256',sandbox.token).update(fields.join('|')).digest('hex');
try {
 assert.equal(JSON.parse(fs.readFileSync(path.join(sandbox.home,'.tray-port'),'utf8')).port,port);
 const challenge=nonce(), url=origin+'/api/tray/identity';
 assert.equal((await fetch(url)).status,401);
 assert.equal((await fetch(url,{headers:{origin:'http://other.invalid','x-quest-challenge':challenge}})).status,401);
 const id=await (await fetch(url,{headers:{'x-quest-challenge':challenge}})).json();
 assert.equal(id.service,'dsh-quest');assert.equal(id.protocol,1);
 assert.equal(id.proof,mac('quest.tray.identity.v1',challenge,port,id.version,id.instance));
 assert(!JSON.stringify(id).includes(sandbox.token));
 const sign=(route,at=Date.now(),p=port)=>{
  const n=nonce();return {'x-quest-tray':[at,n,mac('quest.tray.get.v1',id.instance,p,at,n,route)].join('.')};
 };
 const route='/api/workbench/index',headers=sign(route);
 const good=await fetch(origin+route,{headers});
 assert.ok(good.ok && Array.isArray((await good.json()).workspaces));
 const reject=async(path,h,method='GET')=>assert.equal((await fetch(origin+path,{headers:h,method})).status,401);
 await reject(route,headers);
 await reject(route,sign(route,Date.now()-61000));
 await reject(route,sign(route,Date.now(),port+1));
 await reject(route+'?ws=other',sign(route));
 for(const path of ['/api/status?ws=ws','/api/dispatch','/api/codex-receipts'])await reject(path,sign(path));
 await reject(route,sign(route),'POST');
 assert(!sandbox.log().includes(sandbox.token.slice(0,12)));
 console.log('PASS identity, scope, expiry, replay, endpoint binding and redaction');
} finally{sandbox.stop();}
