import path from 'node:path';
import { createVerifier, schemaVersion } from './core.js';
import { directory } from './storage.js';

export const name = 'dsh-quest-verifier';
export const inject = ['tools', 'sandboxPolicy'];
const refused = reason => ({ ready:false, error:reason });
const samePath = (a,b) => path.relative(a,b) === '';

function scope(ctx, exec) {
  const agent = exec?.agent, session = agent?.session, header = session?.header;
  if (exec?.host !== undefined || exec?.signal?.aborted || !agent?.id ||
      agent.id !== session?.id || header?.id !== agent.id || typeof agent.id !== 'string') return;
  const root = header.cwd;
  if (typeof root !== 'string' || !path.isAbsolute(root) || /^[\\/]{2}/.test(root) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(root)) ||
      samePath(root, path.parse(root).root)) return;
  const policy = ctx.sandboxPolicy.resolve({session});
  if (policy.sessionId !== session.id || !path.isAbsolute(policy.workspaceRoot) ||
      !samePath(root,policy.workspaceRoot)) return;
  const st = directory(root);
  return { id:agent.id, root:path.resolve(root), identity:st.dev+':'+st.ino };
}

function project(result) {
  if (result.status === 'error') return refused(result.code);
  if (result.status === 'begun') return {ready:false,run:result.run,folder:result.folder};
  const {ready} = result;
  const summary = ready ? 'Quest checks passed' : 'Quest checks incomplete or failed';
  const checks = result.checks.map(({name,state}) => ({name,state:state === 'unverified' ? 'skipped' : state}));
  const evidence = result.checks.map(({name,reason}) => ({name,reason}));
  return {ready,report:{summary,checks},evidence};
}

const parameters = {
  type:'object', additionalProperties:false, required:['action','task'],
  properties:{
    action:{ type:'string', enum:['begin','check'] },
    task:{ type:'string', description:'Current work task ID, e.g. t123ab.' },
    artifact:{ type:'string', description:'Optional output basename such as result.json. No paths.' },
    tests:{ type:'array', items:{type:'string'}, description:'1–256 required flat Node test names in tests.tap, e.g. ["smoke"]. Use node --test --test-reporter=tap.' },
    metrics:{ type:'array', items:{type:'string'}, description:'1–6 mandatory limits in order, e.g. ["val_loss < 0.1"]. Read metrics.log.' },
    run:{ type:'string', description:'For check only. Use the run from begin.' },
  },
};
const string = {type:'string'};
const rows = (key,field) => ({ type:'array', items:{ type:'object', additionalProperties:false,
  required:['name',key], properties:{ name:string,[key]:field } } });
const schema = {
  type:'object', additionalProperties:false, required:['ready'],
  properties:{
    ready:{type:'boolean'}, error:string, run:string, folder:string,
    evidence:rows('reason',string),
    report:{ type:'object',additionalProperties:false,required:['summary','checks'],
      properties:{summary:string,checks:rows('state',{type:'string',enum:['passed','failed','skipped']})} },
  },
};

export function apply(ctx) {
  // One active contract per local session. No background activity or persistent state.
  const runs = new Map();
  ctx.tools.register({
    name:'quest_verify',
    description:'Local read-only evidence checks, no command execution. Before each attempt use begin with task, tests and/or metrics, optional artifact. Produce fresh outputs inside the returned folder using your normal authorized workflow. Then check with only task and run. Only if ready:true may you pass report to peers_work with done. Otherwise fix and begin again or ask for help. No automatic Hive enforcement.',
    parameters,
    output:{ schema,render:(_args,value) => [{type:'text',text:JSON.stringify(value)}] },
    isConcurrencySafe:() => false,
    async execute(a,exec) {
      const id = exec?.agent?.id;
      try {
        const session = scope(ctx,exec);
        const run = runs.get(id);
        if (!session || (run && (run.identity !== session.identity || run.root !== session.root))) {
          runs.delete(id);
          if (!session || a?.action !== 'begin') return refused('Local session or workspace unavailable');
        }
        if (a?.action === 'begin') runs.delete(id);
        if (!a || typeof a.task !== 'string' || !/^t[a-z0-9]{5}$/.test(a.task))
          return refused('Expected a Hive task ID');
        if (!['begin','check'].includes(a.action) || 'schemaVersion' in a) return refused('Invalid request');
        const {action,...request} = a;
        let entry = run;
        if (action === 'begin') {
          if (runs.size >= 256) runs.delete(runs.keys().next().value);
          entry = {...session,verifier:createVerifier({workspace:session.root})};
          runs.set(id,entry);
        }
        if (!entry) return refused('Missing run. Begin again');
        const result = await entry.verifier[action === 'begin' ? 'begin' : 'verify']({schemaVersion,...request});
        if (runs.get(id) !== entry || exec.signal?.aborted) return refused('Run superseded or cancelled');
        return project(result);
      } catch {
        runs.delete(id);
        return refused('Cannot verify local workspace or evidence');
      }
    },
  });
}
