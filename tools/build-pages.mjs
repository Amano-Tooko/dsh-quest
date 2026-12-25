// Generate only the four static assets per locale. No service or user files.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../',import.meta.url));
const translations = JSON.parse(fs.readFileSync(path.join(root,'tools/pages-en.json'),'utf8'));
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
for(const en of [false,true]){
  const dir=path.join(root,'_site',en?'en':'');
  fs.mkdirSync(dir,{recursive:true});
  for(const file of ['index.html','style.css','app.js','demo.js']){
    let source=fs.readFileSync(path.join(root,'workbench',file),'utf8');
    if(file==='index.html'){
      source=source.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="'+csp+'"><link rel="icon" href="data:,">')
        .replace('lang="zh-CN"',en?'lang="en"':'lang="zh-CN"');
    }
    if(file==='app.js'){
      source=source.replace(/demo =\s*location\.protocol[\s\S]*?;/,'demo = true;')
        .replace("new URLSearchParams(location.search)", "new URLSearchParams({case: new URLSearchParams(location.search).get('case') === 'simulation' ? 'simulation' : 'build'})")
        .replace(/localStorage\.getItem\('[^']+'\)/g,'null')
        .replace(/localStorage\.setItem\([^;]+\);/g,'void 0;')
        .replace(/async function api\([\s\S]*?\n}/,'async function api(){throw Error("Offline demo");\n}')
        .replace('<b>演示模式</b>', '<b>演示模式</b>')
        .replace(' · 模拟数据</span>', ' · 模拟数据</span><a class="locale" href="'+(en?'../':'./en/')+'?case=${ws === "build" ? "build" : "simulation"}">'+(en?'&#31616;&#20307;&#20013;&#25991;':'English')+'</a>');
      if(!source.includes('demo = true;')||/localStorage|fetch\(|localhost|127\.0\.0\.1/.test(source))throw Error('Static isolation check failed');
    }
    if(en && file!=='style.css')source=source.replace(/[一-鿿]+/gu,word=>{
      if(!Object.hasOwn(translations,word))throw Error('Missing translation: '+word);
      return translations[word];
    }).replaceAll('，',', ').replaceAll('。','. ').replaceAll('：',': ').replaceAll('（',' (').replaceAll('）',')');
    if(file==='style.css')source+='\n.locale{color:inherit;font-weight:650;text-underline-offset:3px}#demoBar{flex-wrap:wrap}html[lang=en] .boxhead{flex-wrap:wrap;gap:6px} @media(max-width:680px){#demoBar{gap:7px}#demoBar button{padding:5px 6px}html[lang=en] .task .agent{display:none}}';
    fs.writeFileSync(path.join(dir,file),source);
  }
}
