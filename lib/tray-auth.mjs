import {createHmac, timingSafeEqual,randomBytes} from 'node:crypto';

// The tray never sends the owner's bearer token. A challenge and a signed,
// single-use GET bind the installed home, listener, protocol and exact URL.
// Local support preferences use a separate signature domain and URL-only actions.
// A tray POST signature is valid only on /api/support. No task writes are permitted.
export function trayAuth(token, version) {
  const instance=randomBytes(16).toString('hex');
  const seen=new Map();
  const mac=msg=>createHmac('sha256',token).update(msg).digest('hex');
  const local=req=>req.socket.remoteAddress==='127.0.0.1' && !req.headers.origin;
  function identify(req) {
    const nonce=req.headers['x-quest-challenge'];
    if (!local(req)||req.method!=='GET'||!/^[a-f0-9]{32}$/.test(nonce)) return null;
    const port=req.socket.localPort;
    return {service:'dsh-quest',protocol:1,version,instance,
      proof:mac(['quest.tray.identity.v1',nonce,port,version,instance].join('|'))};
  }
  function verify(req,url) {
    const signature=req.headers['x-quest-tray'];
    const support=req.method==='POST'&&url.pathname==='/api/support';
    if(!signature||!local(req)||!support&&(req.method!=='GET'||
       !['/api/workbench','/api/workbench/index','/api/workbench/resource','/api/log'].includes(url.pathname)))return false;
    const [at,nonce,proof,extra]=signature.split('.');
    const now=Date.now();
    if(extra!==undefined||!/^\d{13}$/.test(at)||Math.abs(Number(at)-now)>30000||
      !/^[a-f0-9]{32}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(proof)||seen.has(nonce))return false;
    const correct=mac([support?'quest.tray.support.v1':'quest.tray.get.v1',instance,req.socket.localPort,at,nonce,req.url].join('|'));
    if(!timingSafeEqual(Buffer.from(correct),Buffer.from(proof)))return false;
    for(const [id,t] of seen){if(t>=now)break;seen.delete(id);}
    if(seen.size>=4096)return false;
    seen.set(nonce,now+61000);
    return true;
  }
  return {identify,verify};
}
