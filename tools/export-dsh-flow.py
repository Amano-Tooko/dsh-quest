"""Offline evidence from check-dsh-flow.mjs only. Requires Python playwright & Chrome."""
import base64
import html
import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

mobile = '--mobile' in sys.argv
base = Path(__file__).resolve().parents[1] / 'qa' / ('go-q3' if mobile else 'go-q2')
version = sys.argv[1] if len(sys.argv) > 1 else '0.14.3'
if not re.fullmatch(r'\d+\.\d+\.\d+', version):
    raise ValueError('Use a tested release version')

def load(name):
    return json.loads((base / version / (name + '.json')).read_text(encoding='utf-8'))

bad, good = load('snapshot')['flow'], load('recovered')['flow']
before, after = bad['rows'], good['rows']
if ([r['trailing'] for r in before] != ['验收通过', '未满足验收条件', '已冻结']
        or bad['frozen'] != 1 or bad['passed'] != 1 or good['passed'] != 3
        or [r['trailing'] for r in after] != ['验收通过'] * 3
        or not before[1]['subtitle'].startswith('退出 0')
        or before[2]['subtitle'] != '依赖 #02 失败'):
    raise ValueError('Unexpected sample. Check the real run before exporting.')
if mobile and ('未找到约定产物' not in before[1]['subtitle'] or not load('checks')['artifactAfterRetry']
               or load('checks')['report']['dispatched']):
    raise ValueError('Missing file / freeze evidence required')
reason = '缺少约定产物' if mobile else '缺少 RESULT_OK'
brief = (f"Quest {version} · 隔离样例。求解脚本退出 0，{reason}，"
         f"验收 {bad['passed']}/{bad['total']}，下游报告冻结。"
         f"修正并重跑后验收 {good['passed']}/{good['total']}。")
rows = ''
for i, (a, b) in enumerate(zip(before, after)):
    title, sub, why, ok = map(html.escape, (a['title'], a['subtitle'], a['trailing'], b['trailing']))
    rows += f"""<section><div><b>{title}</b><small>{sub}</small></div>
    <strong class="{['pass','fail','lock'][i]}">{why}</strong>
    <strong class="pass">{ok}</strong></section>"""
page = """<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;background:#f3f6f9;font:17px "Segoe UI","Microsoft YaHei",sans-serif;color:#172b46}
main{padding:30px 36px 27px}
header,footer{display:flex;justify-content:space-between;align-items:center}
header{font:600 15px "Segoe UI";letter-spacing:1px;color:#186f6d}
header span{font:14px "Microsoft YaHei";color:#4e6076}
h1{font-size:30px;line-height:1.25;margin:15px 0 24px}
article{background:white;border-radius:14px;border:1px solid #d9e2ec;overflow:hidden}
section{display:grid;grid-template-columns:42% 33% 25%;height:84px;padding:0 22px;align-items:center;border-top:1px solid #e6edf3}
section:first-child{border:none;background:#e5edf4;color:#40546e;height:48px;font-size:16px}
b{font-size:20px}
strong{font-size:17px}
strong:before{display:inline-block;content:'';width:9px;height:9px;background:currentColor;border-radius:50%;margin-right:8px}
small{display:block;font-size:16px;margin-top:4px;color:#526581}
.lock{color:#965910}
.fail{color:#b23436}
.pass{color:#007062}
footer{margin-top:18px;color:#516582;font-size:15px}
</style><main><header>QUEST &nbsp;/&nbsp; DSH-GO<span>隔离样例 · 数据图，非手机截图</span></header>
<h1>求解进程退出 0，为什么报告没有生成？</h1>
<article><section><div>计划节点与依赖</div><div>初次执行</div><div>修正后</div></section>""" + rows + f"""</article>
<footer><span>脚本未输出预设标记 RESULT_OK，报告节点未启动</span><span>Quest {version}</span></footer></main>"""

if mobile:
    page = page.replace('42% 33% 25%', '47% 30% 23%')
    page = page.replace('脚本未输出预设标记 RESULT_OK', '脚本输出成功标记，但未生成约定文件')
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--disable-background-networking'])
    def render(scale):
        ctx = browser.new_context(offline=True, device_scale_factor=scale, viewport={'width': 800, 'height': 540})
        tab = ctx.new_page()
        tab.set_content(page)
        area = tab.locator('main')
        size = area.bounding_box()
        data = area.screenshot()
        ctx.close()
        return data, size
    png, size = render(1.5)
    for scale in (0.75, 0.60, 0.54, 0.50, 0.45):
        thumb, _ = render(scale)
        if len(thumb) < 23800:
            break
    browser.close()
uri = 'data:image/png;base64,' + base64.b64encode(thumb).decode('ascii')
if len(uri) > 65536:
    raise ValueError(f'Preview too large for the native panel: {len(uri)}')
view = {'type': 'stack', 'title': 'Quest · 离线样例', 'children': [
    {'type': 'image', 'src': uri, 'aspect': round(size['width']/size['height'], 3),
     'alt': '验收失败、冻结及修复后执行结果'},
    {'type': 'text', 'text': brief},
]}
if len(json.dumps(view, ensure_ascii=False).encode()) > 32768:
    raise ValueError(f'Native view exceeds 32 KiB: {len(uri)}')
(base / 'preview.png').write_bytes(png)
(base / 'report.md').write_text('# Quest × dsh-Go 离线验收样例\n\n' + brief +
                                '\n\n![隔离样例数据图](preview.png)\n', encoding='utf-8')
(base / 'preview-view.json').write_text(json.dumps(view, ensure_ascii=False), encoding='utf-8')
print('Offline PNG', len(png), 'bytes, URI', len(uri), 'bytes')
