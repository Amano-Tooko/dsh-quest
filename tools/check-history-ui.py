"""Browser isolation check: completed A, failed B, no old log may switch to B."""
import json,socket,subprocess,tempfile,time,datetime
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock,sync_playwright() as pw:
 home=Path(tmp);sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
 base=f'http://127.0.0.1:{port}'
 (home/'quest-config.json').write_text(json.dumps(dict(port=port,notify=dict(kind='off'),workersEnabled=False,updateCheck=False,dshHome=tmp,dshBaseUrl='http://127.0.0.1:1',sweepSeconds=3600)))
 proc=subprocess.Popen(['node','server.mjs','--home',tmp,'--port',str(port)],stdout=subprocess.DEVNULL)
 try:
  for _ in range(120):
   if (home/'.token').exists():break
   time.sleep(.05)
  token=(home/'.token').read_text().strip()
  d=home/'lab';(d/'logs').mkdir(parents=True)
  (d/'plan.md').write_text('workspace: lab\n---node: solve---\ncommand: echo x\nmanual: true\n')
  def run(job,ok):
   with (d/'ledger.jsonl').open('a') as f:
    for ev in [dict(t='node.dispatched',jobId=job,logTs=job),dict(t='node.completed' if ok else 'node.failed')]:
     print(json.dumps(dict(**ev,node='solve',at=datetime.datetime.now(datetime.timezone.utc).isoformat())),file=f)
   (d/'logs'/f'solve-{job}.log').write_text('LOG_'+job)
  run('jobA',True)
  b=pw.chromium.launch(channel='msedge')
  p=b.new_page();logs=[]
  p.add_init_script("if(location.origin==="+repr(base)+")localStorage.setItem('questTok',"+repr(token)+")")
  p.on('request',lambda r:logs.append(r.url) if '/api/log?' in r.url else None)
  p.goto(base+'/workbench/?ws=lab');p.wait_for_selector('[data-ready]')
  p.click('nav [data-view=activity]')
  p.locator('.event').first.click()
  p.locator('#output').filter(has_text='LOG_jobA').wait_for()
  run('jobB',False)
  p.wait_for_timeout(200)
  p.evaluate("()=>document.dispatchEvent(new Event('visibilitychange'))")
  p.locator('#drawer').wait_for(state='hidden')
  item=p.locator('.event').filter(has_text='历史批次 jobA').first
  item.wait_for()
  assert item.is_disabled()
  assert logs and all('jobId=jobA' in url for url in logs)
  p.locator('.event').first.click()
  p.locator('#output').filter(has_text='LOG_jobB').wait_for()
  assert 'jobId=jobB' in logs[-1]
  print('PASS historical event disabled, old drawer closed on rerun, exact batch logs only')
  b.close()
 finally:proc.terminate();proc.wait()
