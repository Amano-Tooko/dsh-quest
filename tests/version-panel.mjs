import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { startSandbox } from './lib.mjs';

const read = f => fs.readFileSync(new URL('../'+f, import.meta.url), 'utf8');
const version = JSON.parse(read('package.json')).version;
const html = read('dashboard-v2.html');
new vm.Script(html.split('<script>')[1].split('</script>')[0]);
const source = read('server.mjs');
let now = 1000000, calls = 0;
const ctx = vm.createContext({
  QUEST_VERSION: version, QUEST_REPO:'test', Date:{now:()=>now}, AbortSignal,
  fetch: async () => {
    calls++;
    if (calls===2) throw Error('offline');
    return {ok:true,json:async()=>({tag_name:calls===1?'v99.0.0':'v99.1.0-alpha'})};
  }
});
vm.runInContext(source.slice(source.indexOf('function newerVersion('), source.indexOf('async function checkQuestUpdate(')),ctx);
ctx.observeBridge('0.1.0');
await Promise.all([ctx.queryStable(),ctx.queryStable()]);
assert.equal(calls,1);
assert.equal(ctx.versionInfo().newer,true);
now+=900001;
assert.equal(ctx.versionInfo().bridges.length,0);
assert.equal(await ctx.queryStable(),null);
assert.equal(ctx.versionInfo().failed,true);
assert.equal(ctx.versionInfo().stable,'99.0.0');
now+=31000;
assert.equal(await ctx.queryStable(),null);

const port = 32871;
const s = await startSandbox({name:'version-panel',port});
try {
  const url = 'http://127.0.0.1:'+port;
  const info = async () => (await s.api('GET','/api/workspaces?codex=1')).json.versions;
  assert.equal((await fetch(url+'/api/version/check',{method:'POST'})).status,401);
  assert.deepEqual((await info()).bridges,[]);
  for (const v of ['invalid',version,'0.8.5']) {
    const r = await fetch(url+'/api/ping',{headers:{'x-quest-token':s.token,'x-quest-bridge-version':v}});
    assert.equal(r.status,200);
  }
  const v = await info();
  assert.equal(v.service,version);
  assert.deepEqual(v.bridges,[version,'0.8.5']);
  assert.equal(v.stable,null);
  const el = {};
  const ui = vm.createContext({$:selector=>el[selector]??={}});
  vm.runInContext(html.slice(html.indexOf('function showVersions('),html.indexOf('async function refreshVersions(')),ui);
  ui.showVersionData({versions:v,workspaces:[{running:2},{running:1}]});
  assert.match(el['#vJobs'].textContent,/3 个任务/);
  assert.match(el['#vMatch'].textContent,/不同/);
  ui.showVersions({...v,bridges:[version]});
  assert.match(el['#vMatch'].textContent,/一致/);
  ui.showVersions({...v,bridges:[]});
  assert.match(el['#vMatch'].textContent,/未知/);
  console.log('version panel OK');
} finally { s.stop(); }
