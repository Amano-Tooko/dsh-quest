// Narrow stdio transport. The server gets only the read function, and
// exposes no starter, configuration, session, filesystem, or action tools.
import { createRequire } from 'node:module';
const {version} = createRequire(import.meta.url)('./package.json');
const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const tool = {
  name:'quest_verify',
  description:'Recheck a host-started Quest run in this workspace. Only passed with ready=true means all evidence passed. Advisory only.',
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  inputSchema:{
    type:'object',additionalProperties:false,required:['schemaVersion','task','run'],
    properties:{
      schemaVersion:{type:'integer',const:1},
      task:{type:'string',pattern:'^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$'},
      run:{type:'string',pattern:'^[a-f0-9]{32}$'},
    },
  },
};

export async function serve(requests,write,verify) {
  let phase = 'start';
  for await (const req of requests) {
    const validId = typeof req?.id === 'string' || Number.isSafeInteger(req?.id);
    const envelope = {jsonrpc:'2.0',id:validId ? req.id : null};
    const error = (code,message) => write({...envelope,error:{code,message}});
    const reply = result => write({...envelope,result});
    if (req === null) { error(-32700,'Parse error'); continue; }
    if (req?.jsonrpc !== '2.0' || typeof req.method !== 'string' ||
        (req.id !== undefined && !validId)) { error(-32600,'Invalid request'); continue; }
    const {method,params} = req;
    if (!validId) {
      if (phase === 'init' && method === 'notifications/initialized') phase = 'ready';
      continue;
    }
    if (method === 'ping') { reply({}); continue; }
    if (method === 'initialize' && phase === 'start') {
      if (typeof params?.protocolVersion !== 'string') { error(-32602,'Invalid params'); continue; }
      const protocolVersion = versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0];
      phase = 'init';
      reply({protocolVersion,capabilities:{tools:{}},serverInfo:{name:'quest-verifier',version}});
    } else if (phase !== 'ready') error(-32600,'Initialize first');
    else if (method === 'tools/list') reply({tools:[tool]});
    else if (method === 'tools/call') {
      if (params?.name !== tool.name) { error(-32602,'Unknown tool'); continue; }
      const value = await verify(params.arguments);
      reply({isError:value.status === 'error',structuredContent:value,
        content:[{type:'text',text:JSON.stringify(value)}]});
    } else error(-32601,'Method not found');
  }
}
