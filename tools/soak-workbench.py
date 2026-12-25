"""Three Edge windows, concurrent jobs, repeated inbox-safe reads, GC and large log checks."""
import importlib.util,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('bench','tools/bench-workbench.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
import json,subprocess,time,tempfile,statistics,urllib.request
from pathlib import Path
def call(route,body=None):
 start=time.perf_counter()
 req=urllib.request.Request(base+'/api/'+route,headers={'x-quest-token':token,'content-type':'application/json'},data=json.dumps(body).encode() if body else None)
 with urllib.request.urlopen(req,timeout=30) as r:raw=r.read()
 return json.loads(raw),len(raw),round((time.perf_counter()-start)*1000,1)
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 home=Path(td);port=mod.port();base=f'http://127.0.0.1:{port}'
 cfg=dict(port=port,notify=dict(kind='off'),workersEnabled=False,dshHome=td,dshBaseUrl='http://127.0.0.1:1',updateCheck=False,sweepSeconds=3600,judge=dict(graceMs=0))
 (home/'quest-config.json').write_text(json.dumps(cfg))
 proc=subprocess.Popen(['node','server.mjs','--home',td,'--port',str(port)],stdout=subprocess.DEVNULL)
 try:
  for i in range(100):
   if (home/'.token').exists():break
   time.sleep(.1)
  token=(home/'.token').read_text().strip();mod.fixture(home,10000)
  b=pw.chromium.launch(channel='msedge',headless=True)
  errors=[]
  pages=[b.new_page() for _ in range(3)]
  for page in pages:
   page.on('pageerror',lambda e:errors.append(str(e)[:120]))
   page.add_init_script("if(location.origin==="+repr(base)+")localStorage.setItem('questTok',"+repr(token)+")")
   page.goto(base+'/workbench/?ws=bench')
   page.wait_for_selector('[data-ready]')
  p=pages[0];cdp=p.context.new_cdp_session(p)
  def sample():
   cdp.send('HeapProfiler.collectGarbage')
   return [round(cdp.send('Runtime.getHeapUsage')['usedSize']/1048576,2),*cdp.send('Memory.getDOMCounters').values()]
  before=sample()
  api='workbench?ws=bench'
  v=call(api)[0]['version'];assert call(api+'&since='+v)[0]['unchanged']
  print('idle bytes ms',call(api+'&since='+v)[1:],flush=True)
  first=call('log?ui=1&ws=bench&node=stage0&tail=99999999')[0]
  assert first['older']==65536 and len(first['log'])==65536
  test=home/'bench/ledger.jsonl'
  with test.open('a') as f:
   print(json.dumps(dict(t='node.dispatched',node='stage0',jobId='r2',at='2026-01-01T00:00:00Z')),file=f)
  delta,size,ms=call(api+'&since='+v);assert len(delta['delta'])==1
  print('delta bytes ms',size,ms,flush=True)
  # Real parallel launches in a second synthetic workspace. Never use a production port.
  lab=home/'jobs';lab.mkdir();ws=lab.as_posix()
  md='workspace: '+ws+'\n'
  for j in range(4):
   (lab/f'work{j}.cjs').write_text('setTimeout(()=>console.log("OK"),2000)')
   md+=f'---node: task{j}---\ncwd: {ws}\ncommand: node work{j}.cjs\nmanual: true\nsuccess: "OK"\n'
  call('plan?ws='+ws,dict(markdown=md))
  with ThreadPoolExecutor(4) as pool:
   rows=list(pool.map(lambda j:call('dispatch?ws='+ws,dict(node='task'+str(j)))[0],range(4)))
   assert all(r.get('ok') for r in rows)
   t=time.monotonic();lat=[];max_active=0
   while time.monotonic()-t<20:
    call(api+'&since='+delta['version'])
    lat.append(call('ping')[2])
    state=call('workbench?ws='+ws)[0]['nodes']
    max_active=max(max_active,sum(n['status']=='running' for n in state))
    if all(n['status']=='completed' for n in state):break
    time.sleep(.04)
   assert max_active==4 and all(n['status']=='completed' for n in state)
   print('4 simultaneous jobs OK, ping samples median max',len(lat),statistics.median(lat),max(lat),flush=True)
  start=time.monotonic()
  for i in range(120):
   p.locator('aside [data-view=tasks]').click()
   p.fill('#search','quick-test-'+str(8000+i))
   p.locator('aside [data-view=home]').click()
   if i in (19,59,119):print(i+1,'heapMiB documents nodes listeners',sample(),flush=True)
  p.wait_for_timeout(21000)
  print('initial',before,'final',sample(),'seconds',round(time.monotonic()-start),'errors',errors)
  for i in range(5):
   p.evaluate('''()=>{for(let j=0;j<120;j++){navigate("tasks");document.querySelector("#search").value="quick-test-8091";navigate("tasks");navigate("home")}}''')
   print("direct DOM",120*(i+1),sample(),flush=True)
  assert not errors
  b.close()
 finally:proc.terminate();proc.wait()
