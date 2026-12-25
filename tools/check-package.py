"""Pack and smoke-test an offline installation without installing globally."""
import tempfile,subprocess,json,pathlib
with tempfile.TemporaryDirectory() as tmp:
 d=pathlib.Path(tmp)
 m=json.loads(subprocess.check_output(['npm.cmd','pack','--pack-destination',tmp,'--json'],encoding='utf8'))[0]
 files={x['path'] for x in m['files']}
 assert {'workbench/index.html','lib/workbench.mjs','lib/workbench-plugins.mjs','examples/01-background-task/run.mjs','mcp-server.mjs','bin/dsh-quest-mcp.mjs','dashboard.html','dashboard-v2.html'}<=files
 assert {'lib/tray-auth.mjs','install/tray.mjs','install/tray.sha256','install/uninstall-tray.ps1'}<=files
 pathlib.Path('qa/npm-files.txt').write_text('\n'.join(sorted(files))+'\n',encoding='utf8')
 assert not any(x.endswith(('.exe','.token','.log')) or x.startswith(('qa/','desktop/')) for x in files)
 print('npm',m['version'],len(files),'files',m['size'],'bytes packed',m['unpackedSize'],'unpacked')
 (d/'package.json').write_text('{"private":true}')
 subprocess.run(['npm.cmd','install','--offline','--no-audit','--no-fund','--ignore-scripts',m['filename']],cwd=tmp,check=True)
 pkg=d/'node_modules'/m['name']
 assert (d/'node_modules/.bin/dsh-quest-mcp.cmd').is_file()
 subprocess.run(['node','--check','mcp-server.mjs'],cwd=pkg,check=True)
 r=subprocess.run(['node','examples/01-background-task/run.mjs'],cwd=pkg,capture_output=True,timeout=45)
 assert r.returncode==0 and b'PASS' in r.stdout
 print('PASS offline npm install, CLI shim, MCP syntax, installed Quick task and judgement. No tray dependency.')
