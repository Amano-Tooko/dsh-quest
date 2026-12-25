"""Create an unsigned, allowlisted, local portable artifact after desktop/build.ps1."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
import json, os, re

root = Path(__file__).resolve().parents[1]
version = json.loads((root/'package.json').read_text(encoding='utf-8'))['version']
out = root / f'qa/QuestTray-{version}-win-x64.zip'
files = {
    'QuestTray.exe': 'qa/QuestTray.exe',
    'README.md': 'desktop/README.md',
    'LICENSE': 'LICENSE',
    **{f'workbench/{f}':f'workbench/{f}' for f in ('app.js','demo.js','index.html','style.css')}
}
payload = {k:(root / src).read_bytes() for k,src in files.items()}
payload['Quest-Demo.cmd'] = b'@echo off\r\nstart "" "%~dp0QuestTray.exe" --demo\r\n'
if (version + '\0').encode('utf-16le') not in payload['QuestTray.exe']:
    raise ValueError('Executable version does not match package.json')
digest = sha256(payload['QuestTray.exe']).hexdigest()
if digest != (root / 'install/tray.sha256').read_text().strip():
    raise ValueError('Installer manifest mismatch')
for name, data in payload.items():
    for key in ('USERPROFILE','COMPUTERNAME'):
        value = os.environ.get(key)
        if value and any(value.encode(enc).lower() in data.lower() for enc in ('utf8','utf-16le')):
            raise ValueError('Host identity in ' + name)
    if re.search(rb'(?i)(?:[?&]token=[a-z0-9_-]{12,}|-----BEGIN .*PRIVATE KEY-----|[a-z]:[\\/]users[\\/])',data):
        raise ValueError('Review sensitive data in '+name)
payload['SHA256SUMS'] = ''.join(f'{sha256(v).hexdigest()}  {k}\n' for k,v in payload.items()).encode()
with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=9) as z:
    for k,v in payload.items():
        z.writestr(k,v)
with ZipFile(out) as z:
    if z.testzip() or z.namelist()!=list(payload) or any(z.read(k)!=v for k,v in payload.items()):
        raise ValueError('Invalid portable archive')
print('PASS',out.name,len(payload),'files',out.stat().st_size,'bytes')
print('EXE SHA256',digest)
print('ZIP SHA256',sha256(out.read_bytes()).hexdigest())
