import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {statusInbox} from '../lib/status-inbox.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quest-inbox-'));
try{
  let m=statusInbox(dir);
  for(let n=0;n<52;n++)m.push({node:String(n),wsKey:n%2?'a':'b'});
  m=statusInbox(dir);
  assert.equal(m.rows.length,50);
  assert.equal(m.rows[0].node,'2');
  m.consume(m.rows.filter(row=>row.wsKey!=='a'));
  m=statusInbox(dir);
  assert.equal(m.rows.length,25);
  assert.ok(m.rows.every(row=>row.wsKey==='b'));
  m.consume([]);
  assert.deepEqual(statusInbox(dir).rows,[]);
  console.log('PASS persisted inbox, restart, workspace isolation, bounded retention');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
