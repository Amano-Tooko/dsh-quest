import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// Mirror the bounded legacy quest_status mailbox. This is independent of Codex delivery.
export function statusInbox(home) {
  const file=path.join(home,'.status-inbox-v1.json');
  const rows=fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : [];
  if(!Array.isArray(rows)||rows.length>50||rows.some(m=>!m||typeof m.node!=='string'))
    throw new Error('Invalid status inbox. Preserve it and restore a valid backup before starting.');
  function save(next) {
    const tmp=file+'.'+randomUUID();
    try {
      fs.writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:0o600,flush:true});
      fs.renameSync(tmp,file);
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
  return {
    rows,
    push(msg) {
      rows.push({ts:Date.now(),...msg});
      if(rows.length>50)rows.shift();
      try { save(rows); }
      catch { console.error('Quest: unable to persist status inbox. Keep service running and check disk permissions.'); }
    },
    consume(keep) {
      if(keep.length===rows.length)return;
      save(keep);
      rows.splice(0,rows.length,...keep);
    }
  };
}
