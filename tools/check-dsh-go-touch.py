"""Offline layout/gesture smoke for the stock-bridge fixture output.
A simplified HTML rendering, not the dsh-Go Flutter renderer or a device run.
Requires Python Playwright and local Chromium/Chrome.
"""
import json
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

base = Path(__file__).resolve().parents[1] / "qa" / "go-q3"
views = base / "host-views"
out = base / "preview"
out.mkdir(exist_ok=True)


def sample(name):
    return json.loads((views / (name + ".json")).read_text(encoding="utf-8"))


panel = sample("view")
data = sample("data")
hints = sample("hints")
shell = """<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}html{font:15px/1.5 'Segoe UI','Microsoft YaHei',sans-serif;--bg:#eef2f8;--paper:#fff;
--ink:#17243a;--hint:#536681;--row:#f4f7fb;--good:#09735d;--warn:#975a10;--bad:#b53547;--info:#18549b}
@media(prefers-color-scheme:dark){html{--bg:#101622;--paper:#1b2435;--ink:#f5f8ff;--hint:#a8b7cb;--row:#242f43;
--good:#67d5ba;--warn:#f5bd64;--bad:#ff949c;--info:#97bffc}}
body{margin:0 auto;max-width:530px;padding:16px;background:var(--bg);color:var(--ink);overflow-wrap:anywhere}
main{padding:18px;background:var(--paper);border-radius:22px;box-shadow:0 6px 24px #10304508}
header,footer{color:var(--hint);font-size:12px;padding:12px 4px;letter-spacing:.04em}
h1{margin:0 0 12px;font-size:19px}p{margin:10px 0 0}section{border-radius:14px;margin-top:12px;background:var(--row);padding:0 13px}
article{display:grid;grid-template-columns:1fr auto;gap:3px 6px;padding:12px 0;align-items:center}
article+article{border-top:1px solid #899aba36}
b{font-weight:600}small,.muted{color:var(--hint);font-size:13px}small{grid-column:1/-1}
aside{border-radius:12px;padding:11px;background:var(--row);margin:12px 0}
nav{display:flex;gap:7px;flex-wrap:wrap}button{flex:1 0 58px;font:inherit;border:none;background:var(--row);
color:var(--ink);padding:10px 4px;min-height:46px;border-radius:12px;margin-top:8px}
button[aria-pressed=true]{background:#09735d;color:white}
</style><body><header>QUEST　/　浏览器触控回放</header><main></main><footer>合成样例 · 非手机实机截图</footer></body></html>"""

render = """({view,data,hints})=>{
  const main=document.querySelector('main');
  const node=(parent,tag,text,cls)=>{const el=document.createElement(tag);
    if(text!=null)el.textContent=text;if(cls)el.className=cls;parent.append(el);return el};
  const read=v=>v?.$?data[v.$.slice(5)]:v;
  node(main,'h1',view.title);
  for(const block of view.children){
    if(block.type==='list'){
      const list=node(main,'section');
      for(const row of read(block.items)){
        const item=node(list,'article');node(item,'b',row.title);
        node(item,'b',row.trailing).style.color='var(--'+row.tone+')';node(item,'small',row.subtitle);
      }
    }else if(block.type==='actions'){
      const nav=node(main,'nav');
      for(const item of block.items){
        const btn=node(nav,'button',item.label);
        btn.onclick=()=>{for(const b of nav.children)b.setAttribute('aria-pressed',String(b===btn));
          document.querySelector('#hint').textContent=hints[item.action]};
      }
    }else if(block.type==='text'||block.type==='callout'){
      const line=node(main,block.type==='text'?'p':'aside',read(block.text),block.tone);
      if(block.text?.$==='data.hint')line.id='hint';
      if(block.tone&&block.tone!=='muted')line.style.color='var(--'+block.tone+')';
    }else throw Error('Unexpected view type')
  }
}"""

with sync_playwright() as pw:
    exe = os.environ.get("QUEST_TEST_CHROME") or "C:/Program Files/Google/Chrome/Application/chrome.exe"
    browser = pw.chromium.launch(executable_path=exe if Path(exe).exists() else None, headless=True)
    print("Chromium", browser.version, "HTML replay, no mobile device")
    for width, height, theme in [(320, 690, "light"), (360, 800, "light"), (390, 844, "dark"), (800, 360, "dark")]:
        page = browser.new_page(viewport={"width": width, "height": height}, is_mobile=True, has_touch=True,
                                device_scale_factor=2, color_scheme=theme, offline=True)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        for key in ("failed", "unverified", "passed", "panel"):
            view = panel if key == "panel" else sample(key)["dsh-go/view"]
            page.set_content(shell)
            page.evaluate(render, dict(view=view, data=data, hints=hints))
            if key == "panel":
                for action in next(b for b in panel["children"] if b["type"] == "actions")["items"]:
                    button = page.get_by_role("button", name=action["label"])
                    assert button.bounding_box()["height"] >= 44
                    button.tap()
                    assert page.locator("#hint").inner_text() == hints[action["action"]]
                page.evaluate("scrollTo(0,0)")
            else:
                assert {"failed":"失败", "unverified":"无法验证", "passed":"通过"}[key] in page.locator("aside").inner_text()
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert not errors, errors
            if width in (360,390):
                page.screenshot(path=str(out / f"{width}-{key}.png"), full_page=True)
        page.close()
        print("PASS",width,height,theme,"3 cards, 3 touch controls, no horizontal overflow")
    browser.close()
