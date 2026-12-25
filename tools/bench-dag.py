"""10k-node DAG, 200 dormant workspaces, tabs returning from the background."""
import importlib.util,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('bench','tools/bench-workbench.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
from playwright.sync_api import sync_playwright
import json,subprocess,time,tempfile,urllib.request
from pathlib import Path
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
 home=Path(td);port=mod.port();base=f'http://127.0.0.1:{port}'
 cfg=dict(port=port,notify=dict(kind='off'),workersEnabled=False,dshHome=td,dshBaseUrl='http://127.0.0.1:1',updateCheck=False,sweepSeconds=3600)
 (home/'quest-config.json').write_text(json.dumps(cfg))
 proc=subprocess.Popen(['node','server.mjs','--home',td,'--port',str(port)],stdout=subprocess.DEVNULL)
 try:
  for i in range(100):
   if (home/'.token').exists():break
   time.sleep(.1)
  token=(home/'.token').read_text().strip()
  for i in range(200):
   d=home/f'sample-{i}';d.mkdir();(d/'plan.md').write_text(f'workspace: sample-{i}\n')
  d=home/'dense';d.mkdir()
  with (d/'plan.md').open('w') as f:
   print('title: synthetic DAG\nworkspace: dense',file=f)
   for i in range(10000):
    print(f'---node: node{i}---\ncommand: echo DEMO\nmanual: true',file=f)
    if i:print('after: '+','.join('node'+str(j) for j in sorted(set(range(max(0,i-3),i))|{i//2,i//5,max(0,i-53),max(0,i-257)})),file=f)
  print('edges total',sum(len(set(range(max(0,i-3),i))|{i//2,i//5,max(0,i-53),max(0,i-257)}) for i in range(1,10000)))
  b=pw.chromium.launch(channel='msedge',headless=True)
  p=b.new_page(viewport=dict(width=1366,height=768))
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)[:120]))
  p.add_init_script("if(location.origin==="+repr(base)+")localStorage.setItem('questTok',"+repr(token)+")")
  t=time.monotonic();p.goto(base+'/workbench/?ws=dense')
  p.wait_for_selector('[data-ready]')
  print('first ms',round((time.monotonic()-t)*1000),'workspaces',p.locator('#ws option').count(),flush=True)
  t=time.monotonic();p.click('nav [data-view=flows]');p.wait_for_selector('.nodeLine')
  print('DAG ms',round((time.monotonic()-t)*1000),'DOM',p.locator('*').count(),'edges',p.locator('.map path').count(),flush=True)
  assert p.locator('.map .node').count()==32
  t=time.monotonic();p.click('[data-act=next]');p.wait_for_selector('.nodeLine[data-id="node32"]')
  print('next page ms',round((time.monotonic()-t)*1000),flush=True)
  p.select_option('#ws','sample-1');p.wait_for_selector('.empty')
  p.select_option('#ws','dense');p.wait_for_selector('.nodeLine')
  p.click('nav [data-view=home]')
  c=p.context.new_cdp_session(p)
  def sample():
   c.send('HeapProfiler.collectGarbage')
   return [round(c.send('Runtime.getHeapUsage')['usedSize']/1048576,2),*c.send('Memory.getDOMCounters').values()]
  for i in range(7):
   print(i*30,'seconds',sample(),flush=True)
   if i<6:p.wait_for_timeout(30000)
  assert not errors,errors
  print('PASS',flush=True)
  b.close()
 finally:proc.terminate();proc.wait()
