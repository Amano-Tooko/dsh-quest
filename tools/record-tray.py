"""Record only the synthetic WinForms panel. No desktop or microphone capture."""
import os,subprocess,tempfile,pathlib,imageio_ffmpeg
with tempfile.TemporaryDirectory() as scratch:
 subprocess.run(['qa/QuestTray.exe','--tour'],env={**os.environ,'QUEST_TOUR_FRAMES':'1'},timeout=25,check=True)
 name=pathlib.Path('qa/frames.txt').read_text().strip()
 import re
 assert re.fullmatch(r'frames-[0-9a-f-]{36}',name)
 tmp=str(pathlib.Path('qa',name).resolve())
 frames=sorted(pathlib.Path(tmp).glob('*.png'))
 print(len(frames))
 assert len(frames)>10
 # Pad the actual window to a fixed frame before encoding.
 ff=imageio_ffmpeg.get_ffmpeg_exe()
 w,h=[max(int.from_bytes(p.read_bytes()[i:i+4],'big') for p in frames) for i in [16,20]]
 args=[ff,'-v','error','-y','-reinit_filter','0','-framerate',str(len(frames)/8.8),'-i',tmp+'/%04d.png','-vf',f'pad={w}:{h}:0:0:color=0x213349,scale=544:-2','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-movflags','+faststart','qa/tray-tour.mp4']
 subprocess.run(args,check=True)
 print('Captured',len(frames),'local application frames')
 for frame in frames:frame.unlink()
 pathlib.Path(tmp).rmdir()
 pathlib.Path('qa/frames.txt').unlink()
