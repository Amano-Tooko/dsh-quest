"""Called by check-agent-hub.mjs with temporary sandbox parameters over stdin."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

cfg = json.load(sys.stdin)
out = Path(cfg['out'])
origin = cfg['origin']
base = origin + '/workbench/hub.html'
errors, calls = [], []


def snap(name):
    assert page.evaluate("""() => document.documentElement.scrollWidth<=innerWidth &&
      [...document.querySelectorAll('#hub section,.rowHub')].every(e=>e.scrollWidth<=e.clientWidth+1)"""), name
    page.screenshot(path=out / (name + '.png'), animations='disabled')


def space(which):
    return '[data-space="' + cfg[which] + '"]'


def pick(which):
    page.locator(space(which)).click()
    expect(page.locator('.crumbs')).to_contain_text(cfg[which][:4].upper())
    expect(page.locator('.mainHead')).to_be_visible()


def unlock():
    page.locator('#access').click()
    page.locator('dialog input').fill(cfg['secret'])
    page.locator('#keyForm [type=submit]').click()
    expect(page.locator('.groupTitle').filter(has_text='建模组')).to_be_visible()
    assert cfg['secret'] not in page.content()
    assert cfg['secret'] not in page.evaluate('JSON.stringify(localStorage)+JSON.stringify(sessionStorage)')


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--disable-background-networking'])
    ctx = browser.new_context(viewport={'width': 1440, 'height': 940})
    ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else r.abort())
    page = ctx.new_page()
    page.set_default_timeout(4500)
    page.on('pageerror', lambda e: errors.append(e.name))
    page.on('request', lambda r: calls.append((r.method,r.url)))
    page.goto(base)
    expect(page.locator('#health')).to_have_class('error')
    expect(page.locator('[data-space]')).to_have_count(0)
    page.evaluate("t=>localStorage.setItem('questTok',t)",cfg['token'])
    page.reload()
    pick('alpha')
    expect(page.get_by_text('建模组')).to_have_count(0)
    unlock()
    snap('desktop')
    group=page.locator('.groupTitle').filter(has_text='建模组')
    group.click()
    expect(group).to_have_attribute('aria-expanded','false')
    group.click()
    page.locator('[data-filter=attention]').click()
    failed=page.locator('.rowHub').filter(has_text='输入检查')
    failed.click()
    expect(page.locator('.inspector')).to_contain_text('退出 0')
    expect(page.locator('.inspector')).to_contain_text('未满足验收条件')
    page.locator('#theme').click()
    snap('desktop-failure')
    page.locator('#statusList').select_option('failed')
    expect(page.locator('.collection .rowHub')).to_have_count(1)
    expect(failed).to_be_visible()
    page.set_viewport_size({'width':1366,'height':768})
    page.locator('[data-filter=all]').click()
    page.locator('#access').click()
    expect(page.locator('#access')).to_have_text('查看分组')
    snap('desktop-dark')
    page.locator('#theme').click()
    pick('roster')
    expect(page.locator('#title')).to_contain_text('尚未建立计划')
    expect(page.locator('.owner')).to_contain_text('主对话')
    expect(page.locator('.owner')).to_contain_text('暂无关联任务')
    unlock()
    expect(page.locator('.groupTitle').filter(has_text='独立审核')).to_be_visible()
    snap('desktop-no-plan')
    pick('beta')
    expect(page.locator('#body')).to_contain_text('未登记主对话')
    expect(page.locator('#body')).not_to_contain_text('频响计算')
    page.locator('[data-env=dsh]').click()
    pick('dsh')
    expect(page.locator('#body')).to_contain_text('DSH结果')
    expect(page.locator('#body')).not_to_contain_text('频响计算')
    page.locator('[data-env=codex]').click()
    pick('alpha')
    # Delay the response body beyond a workspace switch even if abort is ignored.
    page.evaluate("""id=>{
        const get=window.fetch;window.fetch=async(...args)=>{
          const res=await get(...args);
          if(String(args[0]).includes(id)){
            const read=res.json.bind(res);
            res.json=async()=>{const value=await read();document.body.dataset.late="ready";
              await new Promise(resolve=>setTimeout(resolve,650));return value};
          }
          return res;
        }
    }""",cfg['beta'])
    page.locator(space('beta')).click()
    expect(page.locator("body")).to_have_attribute('data-late','ready')
    pick('alpha')
    page.wait_for_timeout(750)
    expect(page.locator('#body')).not_to_contain_text('网格复核')
    expect(page.locator('#body')).to_contain_text('频响计算')
    ctx.set_offline(True)
    page.locator('#refresh').click()
    expect(page.locator('#health')).to_have_class('error')
    expect(page.locator('.rowHub')).to_have_count(0)
    ctx.set_offline(False)
    page.locator('#refresh').click()
    expect(page.locator('.mainHead')).to_be_visible()
    assert all(v=='GET' for v,u in calls)
    assert all(cfg['secret'] not in u and cfg['token'] not in u for v,u in calls)
    assert not errors, errors
    page.set_viewport_size({'width':390,'height':844})
    page.goto(base)
    expect(page.locator('[data-env=codex]')).to_be_visible()
    page.locator('[data-env=codex]').click()
    pick('alpha')
    unlock()
    snap('mobile')
    page.locator('[data-filter=attention]').click()
    failed.click()
    snap('mobile-failure')
    page.locator('[data-up="1"]').click()
    expect(page.locator(space('alpha'))).to_have_attribute('aria-pressed','true')
    pick('roster')
    expect(page.locator('#title')).to_contain_text('尚未建立计划')
    expect(page.locator('.owner')).to_contain_text('暂无关联任务')
    snap('mobile-no-plan')
    page.locator('[data-up="1"]').click()
    expect(page.locator(space('roster'))).to_have_attribute('aria-pressed','true')
    page.locator('[data-up="0"]').click()
    expect(page.locator('[data-env=codex]')).to_have_attribute('aria-pressed','true')
    page.locator('[data-env=dsh]').click()
    pick('dsh')
    page.set_viewport_size({'width':360,'height':740})
    snap('mobile-dsh')
    page.set_viewport_size({'width':1280,'height':800})
    page.goto(origin+'/workbench/')
    page.locator('[data-act=hub]').click()
    expect(page).to_have_url(base)
    assert not errors,errors
    browser.close()
    print('PASS Chrome authenticated 3-column, key, collapse, status, side effect checks, late switch, offline, 390/360 px back & legacy entry')
