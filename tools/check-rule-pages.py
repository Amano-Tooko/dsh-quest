from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
live='--live' in sys.argv
with sync_playwright() as p:
 b=p.chromium.launch(channel='msedge',headless=True)
 for w,lang in [(360,'zh'),(390,'en'),(1366,'zh'),(1280,'en')]:
  page=b.new_page(viewport=dict(width=w,height=824),has_touch=w<500)
  page.set_default_timeout(6500)
  errors=[]
  page.on('pageerror',lambda error:errors.append(str(error)))
  if live:
   page.goto('https://amano-tooko.github.io/dsh-quest/'+('en/' if lang=='en' else '')+'?case=verifier')
   page.locator('#demoBar a').click()
  else:page.goto(Path('_site/rules/index.html').resolve().as_uri()+'?lang='+lang)
  page.wait_for_selector('[data-key]')
  assert page.locator('html').get_attribute('lang').startswith(lang)
  for k,v in zip(['rain91','rain92','unit','stable','changing','partial'],['passed','failed','unverified']*2):
   if k=='stable':page.locator('#mesh').click()
   btn=page.locator('[data-key='+k+']')
   btn.tap() if w<500 else btn.click()
   assert page.locator('#report').get_attribute('data-status')==v
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   if live and k=='changing':
    page.reload()
    page.wait_for_selector('[data-key]')
    assert page.locator('#report').get_attribute('data-status')==v
  page.locator('#lang').click()
  assert page.locator('[data-key=partial]').get_attribute('aria-pressed')=='true'
  assert not errors,errors
  print(w,lang,'six checks passed')
  page.close()
 b.close()
