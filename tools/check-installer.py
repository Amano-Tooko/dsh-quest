"""Exercise the actual offline wizard with a disposable user profile."""
import os, socket, tempfile, subprocess, time, urllib.request, hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as td, socket.socket() as sock, sync_playwright() as pw:
 sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
 base=f'http://127.0.0.1:{port}'
 home=Path(td);eco=home/'quest-eco';dest=eco/'quest-tray';core=home/'.dsh/quests'
 core.mkdir(parents=True)
 stamp=core/'safety.txt';stamp.write_text('untouched')
 env={**os.environ,'QUEST_INSTALL_PORT':str(port),'QUEST_INSTALL_NO_OPEN':'1','USERPROFILE':td,'HOME':td}
 assert Path(subprocess.check_output(['node','-p',"require('os').homedir()"],env=env,encoding='utf-8').strip())==home
 proc=subprocess.Popen(['node','install/server.mjs'],env=env,stdout=subprocess.DEVNULL)
 try:
  b=pw.chromium.launch(channel='msedge',headless=True)
  p=b.new_page(viewport={'width':1120,'height':880})
  p.goto(base)
  checkbox=p.locator('input[data-id=quest-tray]')
  checkbox.wait_for()
  assert not checkbox.is_checked()
  checkbox.check()
  p.screenshot(path='qa/tray-installer.png')
  p.click('#goBtn');p.locator('#doneBox').wait_for(timeout=8000)
  assert (dest/'bin/QuestTray.exe').read_bytes()==Path('qa/QuestTray.exe').read_bytes()
  assert (dest/'workbench/index.html').is_file()
  print('PASS desktop opt-in, executable verified and copied without auto-launch')
  b.close()
  script=dest/'uninstall-tray.ps1'
  def uninstall():
   r=subprocess.run(['powershell.exe','-NoProfile','-File',str(script)],cwd=home,capture_output=True,timeout=12)
   if r.returncode:assert b'Modified file retained' in r.stderr
   return r.returncode
  file=dest/'workbench/demo.js';old=file.read_bytes();file.write_bytes(old+b' ')
  assert uninstall()!=0 and file.read_bytes()==old+b' '
  file.write_bytes(old)
  assert uninstall()==0 and not dest.exists()
  assert stamp.read_text()=='untouched'
  print('PASS modified files retained, independent uninstall, core untouched')
 finally:proc.terminate();proc.wait()
