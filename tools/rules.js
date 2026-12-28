const params=new URLSearchParams(location.search), en=params.get('lang')==='en';
const tr=(zh,eng)=>en?eng:zh, el=id=>document.getElementById(id);
document.documentElement.lang=tr('zh-CN','en');
el('title').textContent=tr('改一个条件，验收结果会变吗？','What changes the verdict?');
el('back').textContent='← Quest';
el('back').href=tr('../index.html?case=verifier','../en/index.html?case=verifier');
el('lang').textContent=tr('English','中文');
el('guide').textContent=tr('编写第一条规则 ↗','Write your first rule ↗');
el('guide').href='https://github.com/Amano-Tooko/dsh-quest/blob/main/plugins/quest-verifier/'+tr('SDK.zh.md','SDK.md');
el('source').textContent=tr('查看示例源码 ↗','Example sources ↗');
el('rain').textContent=tr('降雨数据质量','Daily rainfall');
el('mesh').textContent=tr('网格收敛检查','Mesh convergence');
const rain={
 rain91:[tr('缺 91 天','91 missing'),'91 / 1,826 = 4.98% · mm',tr('缺失率在限值内，单位符合要求。','The gap rate is within the limit and the unit matches.')],
 rain92:[tr('缺 92 天','92 missing'),'92 / 1,826 = 5.04% · mm',tr('多缺一天，缺失率就超过了 5%。','One more missing day takes the gap rate above 5%.')],
 unit:[tr('单位未知','No unit'),'91 / 1,826 = 4.98% · ?',tr('天数达标，但缺少单位记录，不能确认数值含义。','Coverage passes, but the unit is missing.')]
};
const mesh={
 stable:[tr('变化 1%','1% change'),'94 → 99 → 100',tr('绝对变化从 5 降到 1，末次相对变化恰好达标。','Absolute change falls from 5 to 1. The last change meets the limit.')],
 changing:[tr('变化 2%','2% change'),'94 → 98 → 100',tr('变化幅度在缩小，但末次变化仍超过 1%。','Changes shrink, but the final change exceeds 1%.')],
 partial:[tr('缺中间级','Missing level'),'94 → ? → 100',tr('只有两级结果，无法判断变化幅度是否缩小。','Two results cannot show whether changes are shrinking.')]
};
function render(key){
 const isMesh=Object.hasOwn(mesh,key), options=isMesh?mesh:rain;
 const result=results[key], [,data,why]=options[key];
 const link=lang=>'?lang='+lang+'&choice='+key;
 if(location.protocol!=='file:') history.replaceState(null,'',link(en?'en':'zh'));
 el('lang').href=link(en?'zh':'en');
 el('mesh').setAttribute('aria-pressed',isMesh);
 el('rain').setAttribute('aria-pressed',!isMesh);
 el('criterion').textContent=isMesh?tr('同一测点的三级响应','Three responses at one probe'):tr('2021–2025 年逐日降雨量','Daily rainfall, 2021–2025');
 el('rule').textContent=isMesh?tr('网格尺寸依次为 4、2、1 mm。相邻响应的绝对变化须缩小，最后一次变化不超过末级响应绝对值的 1%。','Mesh sizes are 4, 2 and 1 mm. Absolute changes must shrink and the last change must be at most 1% of the absolute final response.'):tr('共 1,826 天，允许缺失最多 5%。日期不得重复，降雨量单位须为 mm。','At most 5% of 1,826 days may be missing. Dates must be unique and rainfall must be in mm.');
 const choices=document.querySelector('.choices');
 choices.replaceChildren();
 for(const [k,[name]] of Object.entries(options)){
   const button=document.createElement('button');
   button.textContent=name;
   button.dataset.key=k;
   button.setAttribute('aria-pressed',key===k);
   button.onclick=()=>{render(k); choices.querySelector('[aria-pressed=true]').focus({preventScroll:true})};
   choices.append(button);
 }
 el('report').dataset.status=result.status;
 document.querySelector('strong').textContent={passed:tr('通过','Passed'),failed:tr('失败','Failed'),unverified:tr('无法验证','Unverified')}[result.status];
 el('data').textContent=data;
 el('why').textContent=why;
 document.querySelector('code').textContent=result.codes.join(' · ')+' / SHA-256 '+result.hash.slice(0,12)+'…';
 el('scope').textContent=tr('SDK 合成案例回放。网页不上传数据。','Synthetic SDK replay. No data is uploaded. ')+(isMesh?tr('本例只检查响应变化，不能据此判定结构强度。','This checks response changes only. It cannot establish structural strength.'):tr('本例未核实数据来源、地域或许可。','Source, location and licensing are outside this check.'));
}
el('mesh').onclick=()=>render('stable');
el('rain').onclick=()=>render('rain91');
const choice=params.get('choice');
render(Object.hasOwn(results,choice)?choice:'rain91');
