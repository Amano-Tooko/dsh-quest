"""Local Windows integration test. Pass --keep for a temporary interactive read-only test workspace."""
import importlib.util,sys
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('bench','tools/bench-workbench.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
import json,subprocess,time,tempfile,urllib.request,urllib.parse,os
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
 home=Path(tmp);port=mod.port();base=f'http://127.0.0.1:{port}'
 cfg=dict(port=port,notify=dict(kind='off'),workersEnabled=False,dshHome=tmp,dshBaseUrl='http://127.0.0.1:1',dshToken='isolated',updateCheck=False,sweepSeconds=3600,judge=dict(graceMs=0))
 (home/'quest-config.json').write_text(json.dumps(cfg))
 svc=subprocess.Popen(['node','server.mjs','--home',tmp,'--port',str(port)],stdout=subprocess.DEVNULL)
 try:
  for i in range(150):
   if (home/'.token').exists():break
   time.sleep(.04)
  key=(home/'.token').read_text().strip()
  def api(url,data=None):
   req=urllib.request.Request(base+'/api/'+url,headers={'x-quest-token':key,'content-type':'application/json'},data=json.dumps(data).encode() if data else None)
   with urllib.request.urlopen(req,timeout=12) as r:return json.load(r)
  mod.fixture(home,10000)
  args=['qa/QuestTray.exe','--home',tmp,'--port',str(port)]
  if '--keep' in sys.argv:
   print('Temporary workspace. Sign in using local file:',home/'.token')
   print('Close the tray via its menu to end this temporary service.')
   subprocess.run(args+['--show'],check=True)
  else:
   subprocess.run(args+['--bench'],timeout=120,check=True)
   assert Path('qa/tray-10k.txt').read_text('utf-8-sig').rstrip().endswith('PASS')
   print('PASS tray exited. Independent Quest service still responding:',api('workbench?ws=bench&tray=1')['completed'])
  if '--keep' not in sys.argv:
   lab=home/'lab';lab.mkdir();ws=urllib.parse.quote(lab.as_posix())
   (lab/'test.cjs').write_text("console.log('PROBE_OK')")
   plan=f'title: isolated\nworkspace: {lab.as_posix()}\n---node: test---\ncommand: node test.cjs\ncwd: {lab.as_posix()}\nsuccess: "PROBE_OK"\nmanual: true'
   assert api('plan?ws='+ws,{'markdown':plan})['ok']
   assert api('dispatch?ws='+ws,{'node':'test'})['ok']
   peek='status?ui=1&peek=1&ws='+ws
   for i in range(100):
    msgs=api(peek)['unread']
    if msgs:break
    time.sleep(.15)
   assert msgs and msgs[0]['node']=='test',len(msgs)
   for i in range(10):
    for route in ['workbench/index','workbench?preview=1&ws='+ws,'log?ui=1&node=test&ws='+ws,'workbench?tray=1&ws='+ws,'workbench?tray=1&ws=bench','workbench/resource?ws='+ws,'workbench/summary?ws='+ws,peek]:
     api(route)
   assert api(peek)['unread']==msgs
   assert api('status?ws='+ws)['unread']==msgs and not api(peek)['unread']
   print('PASS 80 UI reads, real unread unchanged, explicit original consumer received it once')
 finally:
  svc.terminate();svc.wait()
