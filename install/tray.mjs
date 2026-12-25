// The CLI tarball includes the small manifest, never the Windows binary.
// No download, execution, Run entry, registry write or Quest service operation.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const exe = process.env.QUEST_TRAY_EXE || path.resolve(import.meta.dirname,'../qa/QuestTray.exe');
const expected = fs.readFileSync(new URL('./tray.sha256',import.meta.url),'utf8').trim();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function source() {
  if(process.platform !== 'win32' || !/^[A-Za-z]:[\\/]/.test(exe) || !fs.existsSync(exe))return;
  const st=fs.lstatSync(exe);
  if(!st.isFile() || st.size>2*1024*1024)return;
  const data=fs.readFileSync(exe);
  if(sha(data)===expected)return data;
}
export function trayComponent(){
  let ready=false;
  try { ready=!!source(); } catch {}
  return {
    id:'quest-tray', name:'Quest Tray · 快捷工作台', lang:'Windows 11 x64', size:'可选',
    desc:'系统托盘、全局快捷键、任务状态与合并提醒。独立卸载，默认不随登录启动。',
    kind:ready?'tray':'manual',
    steps:ready?[]:['当前没有匹配的本机安装文件。<a href="https://github.com/Amano-Tooko/dsh-quest/releases/download/v0.13.0/QuestTray-0.13.0-win-x64.zip" target="_blank" rel="noopener noreferrer">下载 Windows x64 便携包</a>，在发行页核对 SHA-256，解压后运行 QuestTray.exe（未签名）。',
      '也可以将 QUEST_TRAY_EXE 指向配套 EXE 的完整路径，再打开此向导。不会自动下载。']
  };
}
export function installTray(root){
  const bytes=source();
  if(!bytes)throw new Error('未找到版本匹配的桌面组件');
  fs.mkdirSync(root,{recursive:true});
  const dest=path.join(root,'quest-tray');
  // Exclusive creation: never overwrite an older or user-created directory.
  try{fs.mkdirSync(dest);}
  catch(e){if(e.code==='EEXIST')throw new Error('已有桌面目录，请保留旧版或先独立卸载。');throw e;}
  fs.mkdirSync(path.join(dest,'bin'));
  const entry=path.join(dest,'bin','QuestTray.exe');
  fs.writeFileSync(entry,bytes,{flag:'wx'});
  const resources=['index.html','app.js','style.css','demo.js'];
  fs.mkdirSync(path.join(dest,'workbench'));
  for(const name of resources)
    fs.copyFileSync(path.join(import.meta.dirname,'..','workbench',name),path.join(dest,'workbench',name),fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(path.join(import.meta.dirname,'uninstall-tray.ps1'),path.join(dest,'uninstall-tray.ps1'),fs.constants.COPYFILE_EXCL);
  const files=['bin/QuestTray.exe',...resources.map(n=>'workbench/'+n)];
  fs.writeFileSync(path.join(dest,'files.json'),JSON.stringify(Object.fromEntries(files.map(n=>[n,sha(fs.readFileSync(path.join(dest,n)))]))),{flag:'wx'});
  return entry;
}
