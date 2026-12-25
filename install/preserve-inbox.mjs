// Run only against a trusted, idle 0.12.2 instance, before stopping it.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const [home,flag,value]=process.argv.slice(2);
const port=Number(value);
if(!home||!path.isAbsolute(home)||flag!=='--trusted-port'||!Number.isInteger(port)||port<1||port>65535)
  throw Error('Usage: node install/preserve-inbox.mjs <absolute-home> --trusted-port <verified-old-service-port>');
const file=path.join(home,'.status-inbox-v1.json');
if(fs.existsSync(file))throw Error('Existing inbox. Do not overwrite it.');
const token=fs.readFileSync(path.join(home,'.token'),'utf8').trim();
if(!token)throw Error('Missing local token');
async function get(endpoint){
  const r=await fetch('http://127.0.0.1:'+port+'/api/'+endpoint,{
    redirect:'error',headers:{'x-quest-token':token},signal:AbortSignal.timeout(60000)
  });
  if(!r.ok)throw Error('Unable to read legacy service: '+r.status);
  return r.json();
}
const ping=await get('ping');
if(ping.questVersion!=='0.12.2'||!ping.capabilities?.peek)throw Error('Expected 0.12.2 with non-consuming reads');
async function snapshot(){
  const {workspaces}=await get('workspaces');
  if(workspaces.some(w=>w.running))throw Error('Wait for all jobs to finish.');
  const rows=[];
  let globals=false;
  for(const w of workspaces.filter(w=>w.nodes||w.workspace)){
    const result=await get('status?ui=1&peek=1&ws='+encodeURIComponent(w.wsKey));
    for(const m of result.unread){
      if(m.wsKey && m.wsKey!==w.wsKey)throw Error('Unexpected workspace');
      if(m.wsKey||!globals)rows.push(m);
    }
    globals=true;
  }
  if(rows.length>50)throw Error('Mailbox changed while reading');
  return JSON.stringify(rows.sort((a,b)=>a.ts-b.ts));
}
const raw=await snapshot();
if(raw!==await snapshot())throw Error('Activity detected. Pause clients and retry.');
const tmp=file+'.'+randomUUID();
fs.writeFileSync(tmp,raw,{flag:'wx',mode:0o600,flush:true});
try {fs.linkSync(tmp,file);} finally {fs.unlinkSync(tmp);}
console.log('Preserved',JSON.parse(raw).length,'status entries. Stop the old service now.');
