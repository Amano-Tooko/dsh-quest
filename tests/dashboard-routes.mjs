import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../dashboard-v2.html', import.meta.url), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];
new vm.Script(script);
const elements = new Map();
const $ = key => {
  if (!elements.has(key)) elements.set(key, { style: {} });
  return elements.get(key);
};
const ui = { $, esc: s => String(s).replaceAll('<','&lt;'), nodeAt: n => n.at, TRK_TXT: {},
  codexRoleLabels: { reviewer: '审核' }, openLog: id => { ui.log = id; } };
vm.runInNewContext(script.slice(script.indexOf('function renderSpawned('), script.indexOf('function renderRoute(')), ui);
const nodes = [
  {id:'old',status:'completed'}, {id:'draft',status:'draft'},
  {id:'input',status:'completed'}, {id:'live',status:'running',after:['input']},
  {id:'score',status:'pending',after:['live','parallel']}, {id:'parallel',status:'completed'},
];
const selected = () => Array.from(ui.routeSelection(nodes,false),n=>n.id);
assert.deepEqual(selected(),['input','live','score','parallel']);
nodes.push({id:'independent',status:'running'});
assert.ok(selected().includes('independent'));
nodes[3].status = nodes[4].status = 'completed';
assert.deepEqual(selected(),['independent']);
assert.equal(ui.routeSelection(nodes,true).length,nodes.length);
vm.runInNewContext("routeChoice = 'all'", ui);
assert.equal(selected().length,nodes.length);
vm.runInNewContext("routeChoice = ''", ui);
nodes.at(-1).status='completed';
assert.deepEqual(selected(),['draft']);
const large = Array.from({length:259}, (_,i)=>({id:'past'+i,status:'completed',at:i+1}));
large.push({id:'report',status:'completed',at:260,after:['past258']}, {id:'todo',status:'draft'});
const choose = choice => {
  vm.runInNewContext('routeChoice = '+JSON.stringify(choice),ui);
  return Array.from(ui.routeSelection(large,false),n=>n.id);
};
assert.deepEqual(choose(''),['todo']);
assert.deepEqual(choose('recent'),['past258','report']);
assert.equal(choose('all').length,261);
assert.equal(ui.routeSelection(large,true).length,261);
assert.deepEqual(choose('branch:past9'),['past9']);
large[8].status = large[9].status = 'running';
assert.deepEqual(choose(''),['past8','past9']);
const workers = [
  {id:'x',status:'failed',judgeDetail:'cli-not-found',codexWorker:{title:'<test>'}},
  {id:'y',status:'running',codexWorker:{threadId:'worker-id',role:'reviewer'}},
];
ui.renderSpawned({plan:{nodes:workers},spawned:[{status:'reported',title:'dsh-test'}]});
const list = $('#workerList');
assert.match(list.innerHTML,/未找到 CLI/);
assert.match(list.innerHTML,/worker-id/);
assert.ok(!list.innerHTML.includes('<test>'));
assert.match($('#spawnedList').innerHTML,/dsh-test/);
list.onclick({target:{dataset:{worker:'x'}}});
assert.equal(ui.log,'x');
console.log('PASS route focus, parallel branches, history, Codex worker logs and DSH reports');
