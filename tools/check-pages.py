"""Use a local static server or check the public Pages deployment."""
import sys, threading, http.server, functools, pathlib, re
from playwright.sync_api import sync_playwright
online='--online' in sys.argv
if not online:
    class Static(http.server.SimpleHTTPRequestHandler):
        def log_message(self,*a):pass
    svc=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Static,directory='_site'))
    threading.Thread(target=svc.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{svc.server_port}/'
else:base='https://amano-tooko.github.io/dsh-quest/'
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='msedge',headless=True)
 for w,h,lang in [(1440,1024,''),(1366,768,'en/'),(390,844,'en/'),(375,812,'')]:
    p=b.new_page(viewport=dict(width=w,height=h))
    p.set_default_timeout(6000)
    errors=[];requests=[]
    p.on('pageerror',lambda ex:errors.append(str(ex)))
    p.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
    p.on('request',lambda r:requests.append(r.url))
    p.add_init_script("Storage.prototype.getItem=Storage.prototype.setItem=()=>{throw Error('storage access')}")
    p.goto(base+lang,timeout=35000)
    p.wait_for_selector('[data-ready]')
    def check():
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(w,lang,p.evaluate("document.documentElement.scrollWidth"))
        if lang:assert not re.search('[一-鿿]',p.locator('body').inner_text().replace('简体中文','')),p.locator('body').inner_text()[:400]
        assert not errors,errors
    check()
    if online:p.screenshot(path=f'qa/pages-{w}.png')
    assert p.input_value('#ws')=='build'
    assert 'integration tests' in p.locator('body').inner_text().lower() or '集成测试' in p.locator('body').inner_text()
    p.goto(base+lang+'?case=simulation')
    p.wait_for_selector('[data-ready]')
    assert p.input_value('#ws')=='demo'
    p.select_option('#ws','build')
    assert p.url.endswith('?case=build')
    p.select_option('#ws','demo')
    assert p.url.endswith('?case=simulation')
    p.click('[data-act=advance]')
    def nav(v):
        if p.locator('#toggle').is_visible():p.click('#toggle')
        p.click('nav [data-view='+v+']')
        check()
    nav('flows')
    p.locator('.node[data-id="mesh-b"]').click()
    assert 'stress.csv' in p.inner_text('#output')
    p.click('[data-act=close]')
    for i in range(3):p.click('[data-act=advance]')
    assert p.locator('.node.completed').count()==5
    for v in ['issues','activity','stats','resources','summary','tasks','home']:nav(v)
    if p.locator('#toggle').is_visible():p.click('#toggle')
    p.click('#sideFoot [data-view=settings]')
    check()
    assert not p.locator('[data-act=support]').count()
    assert not any('/support.js' in s for s in requests)
    p.click('#demoBar [data-act=restart]');p.click('[data-act=play]');p.click('[data-act=play]')
    p.click('.locale')
    p.wait_for_selector('[data-ready]')
    assert p.input_value('#ws')=='demo'
    assert p.evaluate('document.documentElement.lang')==('zh-CN' if lang else 'en')
    assert not errors and all(s.startswith(base) and '/api/' not in s for s in requests),(errors,requests)
    print('PASS',w,lang or 'zh',len(requests),'static requests')
    p.close()
 b.close()
