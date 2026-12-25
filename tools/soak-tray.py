"""Windows-only, isolated, >30 minutes. Compile the test-only partial class first."""
import importlib.util,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('bench','tools/bench-workbench.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
import json,subprocess,time,tempfile,datetime,csv
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
 home=Path(tmp);port=mod.port()
 cfg=dict(port=port,notify=dict(kind='off'),workersEnabled=False,dshHome=tmp,dshBaseUrl='http://127.0.0.1:1',dshToken='isolated',updateCheck=False,sweepSeconds=3600)
 (home/'quest-config.json').write_text(json.dumps(cfg))
 def service():
  return subprocess.Popen(['node','server.mjs','--home',tmp,'--port',str(port)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 svc=service()
 try:
  for i in range(150):
   if (home/'.token').exists():break
   time.sleep(.04)
  mod.fixture(home,10000)
  (home/'other').mkdir()
  (home/'other/plan.md').write_text('workspace: other\n')
  panel=subprocess.Popen(['qa/TraySoak.exe','--home',tmp,'--port',str(port),'--bench'])
  start=time.monotonic();restart=0;write=0
  while panel.poll() is None:
   elapsed=time.monotonic()-start
   if elapsed>1900:raise TimeoutError()
   if restart==0 and elapsed>=505:svc.terminate();svc.wait();restart=1
   if restart==1 and elapsed>=549:svc=service();restart=2
   if elapsed>=write:
    for w in ['bench','other']:
     with (home/w/'ledger.jsonl').open('a') as f:
      for t in ['node.dispatched','node.judged','node.failed' if write%28==0 else 'node.completed']:
       print(json.dumps(dict(node='quick-soak-'+str(write%11),jobId='soak-'+str(write),t=t,at=datetime.datetime.now(datetime.timezone.utc).isoformat(),verdict='suspect' if write%28==0 else 'ok')),file=f)
    write+=4
   time.sleep(.5)
  rows=list(csv.DictReader(open('qa/soak.csv',encoding='utf-8-sig')))
  print('samples',len(rows),'last',rows[-1])
  assert int(rows[-1]['seconds'])>=1800 and int(rows[-1]['opens'])==1000
  assert any(r['online']=='False' and 510<int(r['seconds'])<545 for r in rows)
  assert rows[-1]['online']=='True' and int(rows[-1]['changes'])>60
  print('PASS')
 finally:
  if svc.poll() is None:svc.terminate();svc.wait()
  if 'panel' in locals() and panel.poll() is None:panel.terminate();panel.wait()
