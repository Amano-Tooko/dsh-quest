// Local opt-in smoke. No account, API key, active profile, or model calls.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { spawn,spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import net from 'node:net';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../',import.meta.url));
const cli = path.resolve(process.env.DSH_CLI);
const tgz = path.resolve(process.argv[2]);
const pkg = 'dsh-quest-verifier';
const qa = path.join(root,'qa');
fs.mkdirSync(qa,{recursive:true});
const lab = fs.mkdtempSync(path.join(qa,'verifier-'));
const ws = path.join(lab,'sample 工程');
const home = path.join(lab,'.dsh'),profile = path.join(home,'profiles/web');
const mods = path.join(profile,'node_modules');
const write = (file,val) => {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,typeof val==='string'?val:JSON.stringify(val));
};
const read = file => JSON.parse(fs.readFileSync(file));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|systemroot|windir|comspec|pathext|systemdrive|programfiles|programfiles\(x86\))$/i.test(key)));
Object.assign(env,{DSH_HOME:home,HOME:lab,USERPROFILE:lab,APPDATA:path.join(lab,'roaming'),
  LOCALAPPDATA:path.join(lab,'local'),TEMP:lab,TMP:lab,TMPDIR:lab,DO_NOT_TRACK:'1',NO_COLOR:'1',
  npm_config_offline:'true',npm_config_ignore_scripts:'true',npm_config_update_notifier:'false',
  npm_config_cache:path.join(lab,'cache'),PNPM_HOME:path.join(lab,'pnpm')});
fs.mkdirSync(ws);
console.log('DSH',read(path.join(path.dirname(cli),'../package.json')).version,path.basename(lab));
const manage = (...args) => {
  const r = spawnSync(process.execPath,[cli,'plugin','--profile','web',...args],
    {env,cwd:ws,windowsHide:true,encoding:'utf8',timeout:45000});
  if (r.status !== 0) throw Error('Profile operation failed: '+(r.error?.code??r.status));
};
const bundles = () => read(path.join(profile,'package.json')).dsh.profile.bundles;
const relative = path.relative(ws,tgz);
manage('add','--offline',path.isAbsolute(relative)?tgz:relative);
assert.equal(bundles().filter(s=>s===pkg).length,1);
const version=read(path.join(root,'plugins/quest-verifier/package.json')).version;
assert.equal(read(path.join(mods,pkg,'package.json')).version,version);
console.log('PASS offline DSH profile install and bundle registration');

const installed=read(path.join(profile,'package.json'));
const probe = path.join(mods,'verifier-probe');
write(path.join(probe,'package.json'),{name:'verifier-probe',type:'module',version:'0.0.0',main:'index.js',
  dsh:{bundle:{patch:'./cordis.patch.yml'}}});
write(path.join(probe,'cordis.patch.yml'),'- insert:\n    - id: verifier-probe\n      name: verifier-probe\n');
async function probeBody(ctx) {
  let phase = 'registry';
  const save = v => fs.writeFileSync('out.json',JSON.stringify(v));
  try {
    if (!ctx.tools.registered('quest_verify')) throw Error('missing');
    const coexist = !!ctx.tools.registered('quest_plan');
    phase = 'agent';
    const {agent} = await ctx.agents.create({sessionId:'session-'+randomUUID(),meta:{cwd:process.cwd()}});
    const call = async args => {
      const {results:[{result}]} = await ctx.tools.execute({agent,signal:AbortSignal.timeout(8000),
        calls:[{type:'tool-call',id:'call-'+randomUUID(),name:'quest_verify',arguments:JSON.stringify(args)}]});
      if (result.isError) throw Error(result.error.code);
      if (!result.content[0].text.includes('ready')) throw Error('render');
      return result.value;
    };
    const task = process.env.QA_TASK;
    const attempt = async loss => {
      phase = 'begin';
      const v = await call({action:'begin',task,tests:['synthetic'],metrics:['val_loss < 0.1'],artifact:'out.csv'});
      if (!/^quest-evidence\/[a-f0-9]{32}$/.test(v.folder)) throw Error('missing-folder');
      const check = () => call({action:'check',task,run:v.run});
      phase = 'check';
      const missing = await check();
      fs.mkdirSync(v.folder,{recursive:true});
      const tap = spawnSync(process.execPath,['--test','--test-reporter=tap','test.cjs'],{windowsHide:true});
      if (tap.status !== 0) throw Error('TAP');
      fs.writeFileSync(v.folder+'/tests.tap',tap.stdout);
      fs.writeFileSync(v.folder+'/metrics.log','val_loss=0.04\nINFO: val_loss='+loss+'\n');
      fs.writeFileSync(v.folder+'/out.csv','x\n1\n');
      return {missing,result:await check(),again:await check()};
    };
    save({coexist,bad:await attempt('0.23'),good:await attempt('0.04')});
  } catch(e) {
    save({phase,error:e.name,code:/^[A-Z_]+$/.test(e.message)?e.message:undefined});
  }
}
write(path.join(probe,'index.js'),`import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
export const inject=['tools','agents'];
export function apply(ctx){ setTimeout(()=>void (${probeBody})(ctx),1500) }`);
const manifest = path.join(profile,'package.json');
const add = id => {
  const config=read(manifest);
  config.dependencies[id]='*';
  config.dsh.profile.bundles.push(id);
  write(manifest,config);
};
add('verifier-probe');
write(path.join(ws,'test.cjs'),"require('node:test')('synthetic',()=>{})");

async function check(coexist) {
  const sock = net.createServer();
  await new Promise(resolve=>sock.listen(0,'127.0.0.1',resolve));
  const {port} = sock.address();
  await new Promise(resolve=>sock.close(resolve));
  const guard = path.join(lab,'guard.mjs');
  write(guard,`import net from 'node:net';
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
  const x=Array.isArray(args[0])?args[0][0]:args[0];
  if(!x?.path && !(x?.host==='127.0.0.1' && x.port==${port}))throw Error('offline');
  return connect.apply(this,args);
};`);
  const out=path.join(ws,'out.json');
  const proc=spawn(process.execPath,['--import',pathToFileURL(guard).href,cli,'web','--host','127.0.0.1','--port',String(port),'--no-open'],
    {env,cwd:ws,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='';
  for (const stream of [proc.stdout,proc.stderr]) stream.on('data',chunk=>log=(log+chunk).slice(-8192));
  try {
    for(let i=0;!fs.existsSync(out) && i<200 && proc.exitCode===null;i++) await sleep(100);
    if (!fs.existsSync(out)) throw Error('DSH startup '+JSON.stringify({exit:proc.exitCode,
      codes:log.match(/(ERR_[A-Z_]+|EADDRINUSE|ENOENT|offline|[A-Za-z]+Error)/g)?.slice(0,8)}));
    const result=read(out);
    if(result.phase) throw Error('DSH probe '+JSON.stringify(result));
    assert.equal(result.coexist,coexist);
    for(const [kind,expected] of [['bad',false],['good',true]]) {
      const {missing,result:v,again} = result[kind];
      assert.equal(missing.ready,false);
      assert.equal(v.ready,expected);
      assert.deepEqual(v,again);
      assert.deepEqual(v.report.checks.map(c=>c.state),['passed','passed',expected?'passed':'failed']);
    }
    console.log('PASS DSH agent + tools.execute + rendering, missing/fail/pass/repeat, full Quest:',coexist);
    fs.renameSync(out,path.join(lab,coexist?'coexist.json':'alone.json'));
  } finally {
    if(proc.exitCode===null) {
      const stopped=new Promise(resolve=>proc.once('exit',resolve));
      proc.kill();
      await stopped;
    }
  }
}
// If a stock upstream checkout is supplied, take a real fixture task and
// hand the installed plugin's canonical output to the actual work handler.
async function exercise() {
  if (!process.env.DSH_GO_ROOT) {
    env.QA_TASK='t123ab';
    await check(false);
    console.log('SKIP optional Hive runtime (set DSH_GO_ROOT)');
    return;
  }
  const fixture=path.resolve(process.env.DSH_GO_ROOT,'runtime/tests/fixtures/room-stage.mjs');
  const {stage,idOf}=await import(pathToFileURL(fixture));
  const cleanups=[];
  const dataDir=path.join(lab,'hive');
  fs.mkdirSync(dataDir);
  try {
    const a=await stage({after:fn=>cleanups.push(fn)},['dsh'],()=> 'ok',dataDir);
    const key=await a.open('dsh'), work=args=>a.peers.call(key,'work',args);
    const view=await work({title:'local',add:[{title:'verify'},{title:'report',needs:['verify']}]});
    const room=/room\/(\w+)/.exec(view)[1];
    const task=env.QA_TASK=idOf(view,'verify');
    await work({take:task});
    await check(false);
    const {bad,good}=read(path.join(lab,'alone.json'));
    assert.equal(bad.result.ready,false);
    assert.match(await work({}),/"report": free after /);
    assert.equal(good.result.ready,true);
    const answer=await work({done:'Rechecked',report:good.result.report});
    assert.match(answer,/"report": free$/m);
    assert.deepEqual(a.room(room).board().get(task).report,good.result.report);
    console.log('PASS installed report round-trip through upstream Hive work and RoomLog');
  } finally {
    for(const close of cleanups) await close();
  }
}
await exercise();
// Mirror the full plugin's pack list, including the template staged by prepack.
const legacy=path.join(mods,'dsh-quest');
fs.mkdirSync(legacy);
const full=path.join(root,'dsh-plugin');
for (const file of ['package.json',...read(path.join(full,'package.json')).files]) {
  assert.match(file,/^[\w.-]+$/);
  const dir=file==='PLAN-TEMPLATE.md'?root:full;
  fs.copyFileSync(path.join(dir,file),path.join(legacy,file));
}
fs.mkdirSync(path.join(legacy,'node_modules/@deepseek-ai'),{recursive:true});
const link=path.join(legacy,'node_modules/@deepseek-ai/dsh-tools');
fs.symlinkSync(path.join(path.dirname(cli),'../node_modules/@deepseek-ai/dsh-tools'),link,'junction');
try {
  add('dsh-quest');
  await check(true);
} finally {
  if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
}
// Restore the temporary profile's declarations before invoking its manager.
write(manifest,installed);
manage('remove',pkg);
assert.ok(!bundles().includes(pkg));
assert.ok(!fs.existsSync(path.join(mods,pkg)));
console.log('PASS offline removal');
