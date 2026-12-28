"""Check the built static site at its repository subpath, entirely on loopback."""
import json
from pathlib import Path
import sys
import threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlsplit
import mimetypes

root = Path(__file__).resolve().parents[1]
site = root / '_site'
qa = root / 'qa'
prefix = '/dsh-quest/'
files = {prefix + lang + name: site / lang / (name or 'index.html')
         for lang in ('', 'en/') for name in ('', 'index.html', 'demo.js', 'app.js', 'style.css')}


class Site(BaseHTTPRequestHandler):
    def do_GET(self):
        target = files.get(urlsplit(self.path).path)
        if not target or not target.is_file():
            self.send_error(404)
            return
        data = target.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(target.name)[0] + '; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


def test(url):
    from playwright.sync_api import sync_playwright
    qa.mkdir(exist_ok=True)
    source = (site / 'demo.js').read_text(encoding='utf-8')
    cases = json.loads(source.split('const verifierReplay = ')[1].split(';')[0])
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='msedge', headless=True)
        print('Edge', b.version)
        for w, h in [(390, 844), (360, 800), (844, 390), (1366, 768), (1920, 1080)]:
            for lang in ['', 'en/']:
                touch = w <= 844
                p = b.new_page(viewport=dict(width=w, height=h), is_mobile=touch, has_touch=touch)
                p.set_default_timeout(4000)
                errors, requests = [], []
                p.on('pageerror', lambda e: errors.append(str(e)))
                p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
                p.on('request', lambda r: requests.append(r.url))
                p.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
                p.on('response', lambda r: errors.append(r.status) if r.status >= 400 else None)
                p.add_init_script("Storage.prototype.getItem=Storage.prototype.setItem=()=>{throw Error('storage access')}")
                p.route('**/*',lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
                def press(selector):
                    target = p.locator(selector)
                    if touch:
                        target.tap()
                    else:
                        target.click()
                def layout():
                    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,lang,p.evaluate('document.documentElement.scrollWidth'))
                    assert not errors, errors
                    if p.evaluate('document.documentElement.lang') == 'en':
                        body = p.locator('body').inner_text().replace('简体中文','')
                        assert not any('一' <= ch <= '鿿' for ch in body),body
                base = url+lang
                p.goto(base+'?case=verifier')
                p.wait_for_selector('[data-ready]')
                assert p.input_value('#ws') == 'verifier'
                p.reload()
                assert not errors, (w,h,lang,errors)
                p.wait_for_selector('.v-gate')
                tag = str(w) + ('-en' if lang else '-zh')
                for case, row in cases.items():
                    btn = '[data-scenario='+case+']'
                    press(btn)
                    assert p.locator('.v-review').get_attribute('data-status') == row['status']
                    assert p.locator('.v-review').get_attribute('data-ready-state') == str(row['ready']).lower()
                    assert p.inner_text('.v-numbers strong') == f"{row['passed']} / {row['total']}"
                    assert p.inner_text('.v-numbers code') == 'exit '+str(row['exit'])
                    assert p.locator('.v-grid i.miss').count()==3
                    assert p.locator('.v-grid i').count()==120
                    if case != 'original':
                        assert p.locator('.v-gate').evaluate("""el => {
                          const r=el.getBoundingClientRect();
                          return r.bottom <= innerHeight+1 && r.top>=0 &&
                            el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
                        }"""),(tag,case,'obscured decision')
                        assert p.locator(btn).get_attribute('aria-pressed')=='true'
                    assert p.locator('.v-decision dd').last.inner_text()==str(row['skipped'])
                    assert p.locator('.v-decision b').inner_text()=={
                        'passed':('Passed' if lang else '通过'), 'failed':('Failed' if lang else '失败'),
                        'unverified':('Unverified' if lang else '未核实')}[row['status']]
                    assert p.locator('.v-gate').inner_text().strip()=={
                        'passed':('Next task unlocked' if lang else '允许下游继续'),
                        'failed':('Next task blocked' if lang else '下游已冻结'),
                        'unverified':('Hold for human review' if lang else '暂停并人工复核')}[row['status']]
                    if touch:
                        assert p.locator(btn).bounding_box()['height']>=44
                    layout()
                    if case in ['replaced','empty','fixed'] and w in [390,1366] or (case=='empty' and w in [360,844,1920]):
                        p.evaluate('window.scrollTo(0,0)')
                        p.screenshot(path=qa/f'verifier-{tag}-{case}.png', full_page=True)
                press('[data-scenario=original]')
                assert p.locator('.v-choice[aria-pressed=true]').count()==0
                assert p.inner_text('.v-numbers strong')=='117 / 120'
                press('[data-scenario=empty]')
                press('#tools [data-theme-pick]')
                assert p.locator('.v-review').get_attribute('data-status')=='unverified'
                assert p.locator('html').get_attribute('data-theme')=='dark'
                press('[data-scenario=deleted]')
                if w in [390,1366]:
                    p.screenshot(path=qa/f'verifier-{tag}-dark.png', full_page=True)
                assert p.url.endswith('?case=verifier&choice=deleted')
                p.reload()
                p.wait_for_selector('.v-review')
                assert p.locator('[data-scenario=deleted]').get_attribute('aria-pressed')=='true'
                press('.locale')
                p.wait_for_selector('.v-gate')
                assert p.url == url+('' if lang else 'en/')+'?case=verifier&choice=deleted'
                assert p.locator('[data-scenario=deleted]').get_attribute('aria-pressed')=='true'
                layout()
                for case,value in [('simulation','demo'),('build','build')]:
                    p.select_option('#ws',value)
                    assert p.url.endswith('?case='+case)
                    assert p.input_value('#ws')==value
                    assert p.locator('.v-review').count()==0
                    press('[data-act=advance]')
                    layout()
                    press('.tryVerifier')
                    assert p.url.endswith('?case=verifier')
                    assert p.inner_text('.v-numbers strong')=='117 / 120'
                    layout()
                assert not errors and all(x.startswith(url) and '/api/' not in x for x in requests), (errors,requests)
                print('PASS', tag, len(cases), 'scenarios / reset / language / theme / 2 original cases / isolated')
                p.close()
        local = b.new_page()
        errors = []
        local.on('pageerror', lambda e: errors.append(str(e)))
        local.on('request', lambda r: errors.append(r.url) if not r.url.startswith(site.as_uri()+'/') else None)
        local.goto((site/'index.html').as_uri())
        local.click('.tryVerifier',timeout=4000)
        local.click('[data-scenario=empty]',timeout=4000)
        local.click('.locale',timeout=4000)
        local.wait_for_selector('[data-status=unverified]',timeout=4000)
        assert local.url.endswith('en/index.html?case=verifier&choice=empty')
        assert not errors, errors
        print('PASS local file preview, no server or network')
        b.close()


if __name__ == '__main__':
    serve = '--serve' in sys.argv
    with ThreadingHTTPServer(('127.0.0.1', 0), Site) as server:
        url = f'http://127.0.0.1:{server.server_port}{prefix}'
        if serve:
            print(url+'?case=verifier', url+'en/?case=verifier', sep='\n', flush=True)
            server.serve_forever()
        else:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                test(url)
            finally:
                server.shutdown()
