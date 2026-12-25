"""UI acceptance for a synthetic preview. python tools/check-workbench.py"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
Path('qa').mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 p=b.new_page(viewport={'width':1600,'height':1000})
 p.set_default_timeout(5000)
 errors=[];req=[]
 p.on('pageerror',lambda e:errors.append(str(e)[:120]))
 p.on('request',lambda r:req.append(r.url))
 p.goto('http://127.0.0.1:33387/demo/')
 p.wait_for_selector('[data-ready]')
 def click(s):p.locator(s).first.click()
 def nav(name):
  if p.locator('#toggle').is_visible():click('#toggle')
  click('aside [data-view="'+name+'"]')
 def shot(s):
  p.mouse.move(0,0);p.wait_for_timeout(180);p.screenshot(path='qa/'+s+'.png',full_page=True)
 def check(name):
  info=p.evaluate("""()=>[document.documentElement.scrollWidth,innerWidth,[...document.querySelectorAll('button, h2,.box,.clip')].filter(e=>e.scrollWidth>e.clientWidth+2&&e.clientWidth>0).map(e=>[e.className,e.textContent.slice(0,15)])]""")
  if info[0]>info[1] or info[2]:print(name,info[:2],info[2][:4])
  assert info[0]<=info[1]
 shot('light')
 nav('settings');click('[data-theme-pick=dark]');nav('home');shot('dark')
 nav('resources');shot('resources')
 nav('settings');click('[data-theme-pick=auto]');click('[data-theme-pick=light]')
 nav('home');click('[data-act=advance]');nav('flows');shot('workflow')
 nav('issues');shot('issues')
 click('[data-id="mesh-b"]');assert p.locator('#drawer').is_visible();shot('inspect');click('[data-act=close]')
 click('[data-act=advance]');click('[data-act=advance]');click('[data-act=advance]')
 assert '交付报告' in p.locator('#demoBar').inner_text()
 click('[data-act=restart]');click('[data-act=play]');click('[data-act=play]')
 p.reload();p.wait_for_selector('[data-ready]')
 nav('stats');click('[data-days="30"]');shot('statistics');click('[data-days="1"]')
 nav('home');click('[data-filter=running]');assert p.locator('.task').count()==3
 p.fill('#search','mesh-b');assert p.locator('.task').count()==1
 p.fill('#search','');click('[data-act=next]');click('[data-act=prev]')
 for w,h in [(1366,768),(1920,1080),(2560,1440),(3840,2160),(1093,614),(911,512),(390,844)]:
  p.set_viewport_size(dict(width=w,height=h))
  for name in ['home','tasks','flows','issues','activity','stats','summary','resources','settings']:
   nav(name);check(str(w)+' '+name)
   if w==1366 and name=='home':shot('compact')
 print('requests',set(req),'errors',errors)
 assert not errors and all(url.startswith('http://127.0.0.1:33387/demo/') for url in req)
 b.close()
