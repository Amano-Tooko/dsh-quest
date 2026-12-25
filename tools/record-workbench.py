"""Capture a deterministic synthetic browser walkthrough offline, without a real service."""
import imageio_ffmpeg, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport={'width':1440,'height':1000})
 requests=[]; page.on('request',lambda r:requests.append(r.url))
 Path('qa').mkdir(exist_ok=True)
 page.goto(Path('workbench/index.html').resolve().as_uri()+'?case=build')
 page.wait_for_selector('[data-ready]')
 frames=[]
 def hold(selector=None,duration=1.35):
  if selector:
   button=page.locator(selector).first
   button.hover()
   page.wait_for_timeout(100)
   button.click()
   page.mouse.move(0,0)
  for i in range(3):
   frames.append((page.screenshot(),.08 if i<2 else duration-.16))
   page.wait_for_timeout(80)
 hold(duration=1.9)
 hold('[data-act=advance]',1.4)
 hold('nav [data-view=flows]',1.7)
 hold('nav [data-view=issues]')
 hold('[data-id="mesh-b"]',1.7)
 hold('[data-act=close]',.45)
 hold('[data-act=advance]',1.2)
 hold('nav [data-view=flows]',.8)
 hold('[data-act=advance]')
 hold('[data-act=advance]',1.5)
 hold('nav [data-view=stats]',1.5)
 hold('[data-view=settings]',.65)
 hold('[data-theme-pick=dark]',.7)
 hold('nav [data-view=resources]',1.5)
 hold('nav [data-view=home]',1.7)
 assert all(url.startswith('file:') for url in requests)
 browser.close()
 # Only duplicate frames to hold each UI state. No imported imagery or audio.
 video=subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-y','-f','image2pipe','-framerate','12','-c:v','png','-i','pipe:0','-an','-c:v','libx264','-threads','2','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','qa/workbench-tour.mp4'],stdin=subprocess.PIPE)
 for frame,seconds in frames:
  for _ in range(max(1,round(seconds*12))):video.stdin.write(frame)
 video.stdin.close()
 assert video.wait()==0
 print('PASS offline synthetic browser tour',imageio_ffmpeg.count_frames_and_secs('qa/workbench-tour.mp4'))
