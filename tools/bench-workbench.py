"""Run from the repo root with Python, playwright and Edge. All data is synthetic."""
import tempfile,sys,subprocess,json,time,pathlib,urllib.request,statistics,socket,platform,datetime
from playwright.sync_api import sync_playwright
P=pathlib.Path
def port():
 with socket.socket() as s:
  s.bind(('127.0.0.1',0));return s.getsockname()[1]
def fixture(home,n):
 d=home/'bench'; (d/'logs').mkdir(parents=True)
 ids=['stage'+str(i) if i<12 else 'quick-test-'+str(i) for i in range(n)]
 (d/'plan.md').write_text('# 任务线：Benchmark\nworkspace: bench\n'+''.join(f'---node: {i}---\ncommand: echo ok\nmanual: true\n' for i in ids[:12]),encoding='utf8')
 with (d/'ledger.jsonl').open('w',encoding='utf8') as f:
  for i,x in enumerate(ids):
   for j,t in enumerate(['node.dispatched','node.exited','node.judged','node.completed']):
    a=dict(t=t,node=x,at=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(seconds=4*(n-i)-j)).isoformat(),jobId='j'+str(i))
    a.update([dict(dispatchedBy='bench',logTs='sample'),dict(code=0,runSec=3),dict(verdict='ok'),{}][j])
    print(json.dumps(a),file=f)
 (d/'logs/stage0-sample.log').write_bytes(b'x'*16777216)
def run(browser,n,route):
 with tempfile.TemporaryDirectory() as tmp:
  home=P(tmp);pt=port();base=f'http://127.0.0.1:{pt}'
  (home/'quest-config.json').write_text(json.dumps(dict(port=pt,notify=dict(kind='off'),workersEnabled=False,updateCheck=False,dshBaseUrl='http://127.0.0.1:1',dshHome=tmp,dshToken='sandbox',sweepSeconds=3600)))
  p=subprocess.Popen(['node','server.mjs','--home',tmp,'--port',str(pt)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  page=browser.new_page(viewport=dict(width=1366,height=768));page.set_default_timeout(60000)
  try:
   for _ in range(100):
    if (home/'.token').exists():break
    time.sleep(.05)
   token=(home/'.token').read_text().strip()
   fixture(home,n)
   def get(url):
    start=time.perf_counter()
    with urllib.request.urlopen(urllib.request.Request(base+url,headers={'x-quest-token':token}),timeout=45) as r:data=r.read()
    return round((time.perf_counter()-start)*1000,1),len(data)
   wb=route=='workbench'
   url='/api/workbench?ws=bench' if wb else '/api/status?ws=bench&peek=1'
   page.on('pageerror',lambda e:print(str(e)[:90],file=sys.stderr))
   page.add_init_script("if(location.origin==="+repr(base)+")localStorage.setItem('questTok',"+repr(token)+")")
   t=time.perf_counter();page.goto(base+'/'+route+'?ws=bench',wait_until='domcontentloaded')
   page.wait_for_selector('[data-ready]' if wb else '#nodes tr')
   page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))')
   first=round((time.perf_counter()-t)*1000)
   samples=[get(url) for _ in range(5)]
   page.evaluate("()=>{window.m=0;new MutationObserver(a=>window.m+=a.length).observe(document.body,{childList:true,subtree:true})}")
   page.wait_for_timeout(5600)
   dom,mut,heap=page.evaluate("()=>[document.querySelectorAll('*').length,window.m,performance.memory.usedJSHeapSize]")
   log=get('/api/log?ws=bench&node=stage0&tail=60000')
   out=dict(route=route,n=n,first_ms=first,dom=dom,mutations=mut,heap_mb=round(heap/1048576,1),api_ms=statistics.median(x[0] for x in samples),bytes=samples[0][1],log_ms=log[0])
   if wb:
    page.click('[data-view=tasks]');start=time.perf_counter();page.fill('#search','quick-test-'+str(n-1));page.wait_for_selector('[data-id="quick-test-'+str(n-1)+'"]');out['filter_ms']=round((time.perf_counter()-start)*1000,1)
   print(json.dumps(out),flush=True)
  finally:
   page.close();p.terminate();p.wait()
if __name__=='__main__':
 with sync_playwright() as pw:
  b=pw.chromium.launch(channel='msedge',headless=True)
  print(platform.system(),platform.release(),b.version,subprocess.check_output(['node','-v']).decode().strip(),flush=True)
  for route in sys.argv[1:] or ['dashboard-v2']:
   for n in [100,1000,10000]:run(b,n,route)
  b.close()
