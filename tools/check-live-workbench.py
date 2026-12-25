"""End-to-end UI and authenticated API in an isolated local Quest instance."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile,subprocess,time,json,socket,urllib.request
with tempfile.TemporaryDirectory() as folder,socket.socket() as sock,sync_playwright() as pw:
 home=Path(folder);sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
 base=f'http://127.0.0.1:{port}'
 (home/'quest-config.json').write_text(json.dumps(dict(port=port,notify=dict(kind='off'),workersEnabled=False,dshBaseUrl='http://127.0.0.1:1',dshHome=folder,updateCheck=False,judge=dict(graceMs=0))))
 server=subprocess.Popen(['node','server.mjs','--home',folder,'--port',str(port)],stdout=subprocess.DEVNULL)
 try:
  for _ in range(100):
   if (home/'.token').exists():break
   time.sleep(.05)
  token=(home/'.token').read_text().strip()
  ws=(home/'lab space').as_posix();Path(ws).mkdir()
  (Path(ws)/'script.cjs').write_text("console.log('ON_START');setTimeout(()=>console.log('x'.repeat(75000)+' END_OK'),4800)")
  def post(route,body):
   req=urllib.request.Request(base+'/api/'+route+'?ws='+urllib.parse.quote(ws),headers={'x-quest-token':token,'content-type':'application/json'},data=json.dumps(body).encode())
   with urllib.request.urlopen(req) as r:assert json.load(r)['ok']
  post('plan',{'markdown':f'title: Live test\nworkspace: {ws}\n---node: audit---\ncommand: node script.cjs\ncwd: {ws}\nsuccess: "END_OK"\nmanual: true'})
  b=pw.chromium.launch(channel='msedge');p=b.new_page();p.set_default_timeout(12000)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)[:80]))
  p.add_init_script("if(location.origin==="+repr(base)+")localStorage.setItem('questTok',"+repr(token)+")")
  p.goto(base+'/workbench/')
  p.wait_for_selector('[data-ready]')
  assert token not in p.url
  start=time.monotonic()
  post('dispatch',{'node':'audit'})
  p.wait_for_selector('.task[data-id=audit] .running')
  p.click('.task[data-id=audit]')
  p.locator('#output').filter(has_text='END_OK').wait_for()
  p.click('[data-act=older]')
  p.locator('#output').filter(has_text='x'*32000).wait_for()
  with p.expect_popup() as win:p.click('#drawer [data-act=legacy]')
  v2=win.value;v2.wait_for_selector('#nodes tr')
  assert 'audit' in v2.locator('#nodes').inner_text()
  v2.close();p.click('[data-act=close]')
  probes=[]
  p.on('request',lambda r: probes.append(1) if '/api/workbench/resource?' in r.url else None)
  p.click('nav [data-view=resources]')
  p.select_option('#resourceSeconds','10')
  p.wait_for_timeout(10700)
  assert len(probes)==2,len(probes)
  p.evaluate('''()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))}''')
  p.wait_for_timeout(10700)
  assert len(probes)==2,len(probes)
  p.evaluate('''()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}''')
  p.wait_for_timeout(550)
  assert len(probes)==3,len(probes)
  p.select_option('#resourceSeconds','0')
  print('PASS visible auto refresh, simulated hidden pause, resume')
  p.get_by_text('未开启 DSH',exact=False).first.wait_for()
  p.click('nav [data-view=summary]')
  p.get_by_text('未开启 DSH',exact=False).first.wait_for()
  p.click('nav [data-view=home]')
  p.click('[data-filter=completed]')
  p.wait_for_selector('.task[data-id=audit]')
  assert not errors,errors
  b.close();print('PASS live isolated task, worker updates, judgement, segmented log, V2 link, plugin fallback')
 finally:
  if 'b' in locals():b.close()
  if 'start' in locals():time.sleep(max(0,start+5.3-time.monotonic()))
  server.terminate();server.wait()
