// Copied into the isolated example workspace next to the library.
import fs from 'node:fs';
import { openEffect } from './effect-recovery.mjs';

const {ticket, port, payload} = JSON.parse(fs.readFileSync('sample.json','utf8'));
const effect = openEffect(process.cwd(), ticket);
const result = await effect.attempt(payload, async (identity, body) => {
  const response = await fetch('http://127.0.0.1:' + Number(port) + '/orders', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(3000),
    headers:{'content-type':'application/json'},
    body:JSON.stringify({identity, body}),
  });
  return response.ok;
});
// Even a successful process exit cannot authorize a downstream job by itself.
console.log(result.state === 'verified' ? 'ORDER_VERIFIED' : 'ORDER_NOT_CONFIRMED');
