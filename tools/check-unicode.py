"""Run the CJK regression without changing the host console code page."""
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
(root / 'qa').mkdir(exist_ok=True)
with (root / 'qa/tray-unicode.txt').open('wb') as result:
    subprocess.run(['node', 'tools/check-plugins.mjs', '--cjk'], cwd=root, stdout=result, check=True)
