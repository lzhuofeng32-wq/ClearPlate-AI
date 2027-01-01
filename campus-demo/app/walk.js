/* Guided service. A visitor, a tray and a serving are separate identities.
   The session advances only on explicit actions or a new gateway event. */
;(()=>{
'use strict';
const R=window.TrayReport,M=window.MealPair,desk=()=>window.PairDesk;
const glyph={
 next:'M4 12h16m-6-6 6 6-6 6',repeat:'M4 11a8 8 0 1 1 3 7M4 4v7h7',
 focus:'M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5M8 12h8m-4-4v8',
 tap:'M9 12V6a2 2 0 1 1 4 0v6-3c1-1 3-1 3 1v2-1c2-1 3 0 3 2v2c0 3-2 6-5 6h-2c-2 0-3-1-5-3l-3-4q-1-2 2-2l3 2z',
 welcome:'M6 20V4h12v16m-15 0h18M10 12h4m-2-3v6',intake:'M3 8h5l2-3h4l2 3h5v12H3zM15.5 14a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 dine:'M4 11h16c-1 5-4 8-8 8s-7-3-8-8zm5 9h6M9 8 19 3m-4 5 6-1',
 return:'M4 13h16a3 3 0 1 1 0 6H4a3 3 0 1 1 0-6zM4 16h.2m4 0h.2m4 0h.2m4 0h.2M20 16h.2M6 7h12m-3-3 3 3-3 3',
 result:'M3 5h7v14H3zM14 5h7v14h-7z',kitchen:'M3 17h18M5 17a7 7 0 1 1 14 0M10 6h4M12 6v3M4 20h16',
 check:'M4 13l5 5L20 6',drop:'m6 10 6 6 6-6',jump:'M6 18 18 6M7 6h11v11',
 skip:'M5 5l10 7-10 7zM19 5v14',card:'M3 5h18v14H3zM3 9h18M6 13h4m3 0h2',
 person:'M8 8a4 4 0 1 1 8 0 4 4 0 1 1-8 0M4 21v-2C4 12 20 12 20 19v2'
};
const svg=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${glyph[k]}"/></svg>`;
const route=[['welcome','智能迎宾'],['intake','餐前识别'],['dine','入座用餐'],['return','餐盘回收'],['result','前后对比']];
const clamp=x=>Math.max(0,Math.min(x,1));
const mix=(a,b,f)=>a+(b-a)*clamp(f);
const seg=(p,a,b)=>clamp((p-a)/(b-a));
const speed={near:1050,card:1250,serve:7480,intake:3590,seat:4020,eat:5450,leave:4270,scan:3480,redo:1740,pickup:2790,empty:2230,belt:4060,liveScan:2140};
const {escaped:esc,fmt,clock}=R;
window.startExperience=(win,site,start)=>{
 const routeModel=win.trayRoute;
 const doc=win.document,el=key=>doc.getElementById(key),now=()=>win.performance.now();
 const wrap=doc.createElement('div');wrap.id='rtWalk';wrap.hidden=true;
 wrap.innerHTML=`<div id="rtStill" hidden><div id="rtStillScene"></div><div id="rtStandIn"></div></div>
 <button type="button" id="rtPin" hidden data-rt="act"><i></i><b></b></button>
 <aside id="rtPanel" aria-label="互动分区">
 <div class="rtTop">
 <span id="rtPosition"></span>
 <div class="rtSource" role="group" aria-label="漫游数据源"><button data-rt="sim">模拟</button><button data-rt="live">现场</button></div>
 <button type="button" id="rtFold" data-rt="fold" title="收起操作面板" aria-expanded="true" aria-label="收起操作面板">${svg('drop')}</button>
 </div>
 <div id="rtPage" role="region" aria-label="当前操作">
 <div id="rtFloor" role="group" aria-label="选择模拟餐厅" hidden>
  <button type="button" data-rt="self">一层自选厅</button>
  <button type="button" data-rt="flavor">二层风味厅</button>
 </div>
 <div id="rtStory" aria-live="polite"></div>
 <div id="rtReturnSteps" aria-label="餐后回收进度" hidden>
  ${['识别','取回','倒净','还盘'].map((v,i)=>`<span><i>${i+1}</i>${v}</span>`).join('')}
 </div>
 <div id="rtDetail"></div>
 </div>
 <div id="rtFoot">
 <div id="rtProgress" hidden><i></i></div>
 <button id="rtAction" type="button" data-rt="act"></button>
 <div id="rtAux"></div>
 </div>
 </aside>
 <div id="rtTools"><button type="button" data-rt="focus" title="视角复位 (R)" aria-label="视角复位">${svg('focus')}</button><button type="button" data-rt="restart" title="重新体验" aria-label="重新体验">${svg('repeat')}</button></div>
 <nav id="rtSteps" aria-label="互动就餐流程">
 ${route.map(([k,title],i)=>`<button type="button" data-place="${k}"><span>0${i+1}</span><b>${title}</b></button>`).join('')}
 <button type="button" data-place="kitchen" aria-label="后厨调度中心">${svg('kitchen')}<b>后厨调度</b></button></nav>`;
 doc.body.append(wrap);
 const panel=el('rtPanel'),pin=el('rtPin'),main=el('rtAction'),detail=el('rtDetail'),story=el('rtStory'),aux=el('rtAux');
 const progress=el('rtProgress'),nav=el('rtSteps'),stageMap={welcome:'lobby',intake:'pay',dine:'hall',return:'return',result:'return',kitchen:'prep'};
 const reduced=win.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let here='welcome',ctrl=null,closed=false,soft=null,raf=0,op=null,stepLabel='',action='',box={},layoutTick=0,position='',prevMode=site.demo();
 let near=false,verified=false,wave=-1e6,eventKey='',eventAt=0,arrivalDistance=0,nearTimeout=0;
 let sample=desk().beginSample(),eaten=false,clear=false,completed=false;
 // Until the plate leaves the scale it is safe to rescan. Do not advance on
 // a nav click, cancelled animation, reconnect or mode change.
 let upper=false,returnStep=0;
 const resumeAt=()=>returnStep===4?'result':returnStep?'return':eaten?'return':sample.before?'dine':'intake';
 const isAfter=()=>here==='return'||here==='result';
 let latestLive='',liveProgress=0,holdEvent=null,simPresence=null;
 const demo=()=>site.demo();
 function returnRow(){
  if(demo())return sample;
  const latest=site.latest();
  const record=latest?.pair&&desk().lookup(latest.pair);
  const camera=desk().latest('return');
  return record&&record.after.at>(camera?.after?.at||0)?record:camera
 }
 const getActiveRow=()=>demo()?sample:here==='intake'?desk().latest('intake'):returnRow();
 const required=stage=>stage==='welcome'?['hub','gate','proximity','rfid']:stage==='intake'?['hub','camera','scale']:stage==='return'||stage==='result'?['hub','recycle','camera','scale']:stage==='kitchen'?['hub','kitchen']:[];
 const missing=()=>required(here).filter(k=>!site.online(k));
 const idOrBlank=x=>esc(x||'—');
 function line(a,b,ok=false){return `<div class="rtLine"><span>${a}</span><b class="${ok?'rtGreen':''}">${b}</b></div>`}
 function choice(k,label,i=''){return `<button type="button" data-rt="${k}">${i?svg(i):''}${label}</button>`}
 function badges(list){return `<div class="rtBadges">${list.map(k=>`<span class="${site.online(k)?'isUp':''}"><i></i>${site.labels[k]}</span>`).join('')}</div>`}
 function note(s){return `<div class="rtHint">${s}</div>`}
 function preview(x,label,showId=true){
  const file=x.photo?`<img src="${esc(x.photo)}" draggable="false" alt="${label}">`:`<div>${svg('intake')}</div>`;
  return `<div class="rtSnap">${file}<span>${label}<b>${fmt(x.g)}</b><small>${showId?idOrBlank(x.tray):''}</small></span></div>`
 }
 function markSteps(){
  const done=[verified,!!sample.before,eaten,returnStep===4,completed];
  for(const [i,b] of Array.from(nav.querySelectorAll('button')).entries()){
   const k=b.dataset.place;
   b.setAttribute('aria-current',String(here===k));
   b.classList.toggle('rtDone',demo()&&!!done[i]&&here!==k)
  }
 }
 function fold(yes){
  wrap.classList.toggle('rtCollapsed',yes);
  el('rtFold').setAttribute('aria-label',el('rtFold').title=yes?'展开操作面板':'收起操作面板');
  el('rtFold').setAttribute('aria-expanded',String(!yes));schedule()
 }
 function space(w,h){
  const top=Math.max(0,el('switcher').getBoundingClientRect().bottom,el('backHome').getBoundingClientRect().bottom)+7;
  const bottom=nav.getBoundingClientRect().top-6;
  const drawer=win.matchMedia('(max-width:760px) and (orientation:portrait), (max-width:570px) and (min-height:570px)').matches;
  const r=panel.getBoundingClientRect();
  const collapsed=wrap.classList.contains('rtCollapsed');
  const right=drawer||collapsed?w:r.left-8;
  const base=drawer?Math.min(bottom,r.top-3):bottom;
  const visible=Math.max(110,base-top),cx=right/2,cy=(top+base)/2;
  const available=Math.min(visible*(here==='welcome'?.855:.92),right*(here==='welcome'?.99:.84));
  box={cx,cy,available,right,top,bottom:base,drawer,w,h};
  wrap.style.setProperty('--rtMiddle',cy+'px');
  wrap.style.setProperty('--rtCenter',cx+'px');
  return box
 }
 function schedule(){
  if(!api.active||closed||layoutTick)return;
  layoutTick=win.requestAnimationFrame(()=>{layoutTick=0;if(!api.active||closed)return;space(win.innerWidth,win.innerHeight);ctrl?.refit()})
 }
 function renderPin(v,s){
  if(!api.active||op||!action||!demo()||!pin.textContent||v.z<0||v.z>1){pin.hidden=true;return}
  const {right,top,bottom,w,h}=box;
  const x=(v.x+1)*.5*w,y=(1-v.y)*.5*h;
  const head=here==='welcome',above=head?6:here==='return'?(returnStep===0?45:70):here==='intake'&&sample.before?Math.max(65,box.available*.24):52;
  if(!right||x<32||x>right-20||y<top-18||y>bottom+15){pin.hidden=true;return}
  pin.hidden=false;
  const offset=here==='return'&&returnStep===0?Math.min(box.available*.108,58):0;
  const xpos=Math.min(right-75,Math.max(75,x+offset)),ypos=Math.min(bottom-4,Math.max(top+42,y-above));
  const value='translate3d('+Math.round(xpos)+'px,'+Math.round(ypos)+'px,0) translate(-50%,-100%)';
  if(position!==value){position=value;pin.style.transform=value}
 }
 function updateStill(){
  if(!soft)return;
  const place=upper&&demo()?({intake:'upperPay',return:'upperReturn',result:'upperReturn',dine:'upper'}[here]||stageMap[here]):stageMap[here];
  el('rtStill').hidden=false;el('rtStillScene').style.backgroundImage='url("'+soft.extra[place]+'")';
  const host=el('rtStandIn');
  const flag=verified?'wave':near?'listen':'still';
  const item=getActiveRow();
  const phase=here==='intake'?item?.before:item?.after||item?.before;
  if(here==='welcome'){
   const src=window.suiAvatar.poster(flag);
   if(host.dataset.drawn!==flag){host.innerHTML=`<button data-rt="act" aria-label="小穗迎宾"><img src="${esc(src)}" alt="小穗"></button>`;host.dataset.drawn=flag}
  }else{
   host.dataset.drawn='';
   if(isAfter()){
    const action=op?.kind;
    const clean=demo()&&(returnStep>=3||clear);
    const pos=action==='belt'||returnStep===4?2:action==='empty'||[2,3].includes(returnStep)?1:0;
    const pic=demo()?(clean?null:(item?.after||samples[0].querySelector('img').src)):item?.after;
    const image=typeof pic==='string'?pic:pic?.photo;
    host.innerHTML=`<div class="rtStationStrip">
     ${['识别台','残食口','空盘带'].map((title,i)=>`<span class="${i===pos?'active':''}">${i===pos&&image?`<img src="${esc(image)}" alt="餐后照">`:`<i>0${i+1}</i>`}${title}</span>`).join('')}
    </div>`
   }else host.innerHTML=phase?.photo?`<img src="${esc(phase.photo)}" alt="餐盘图像">`:''
  }
  wrap.classList.add('rtSoft')
 }
 function updateControls(){
  const floor=el('rtFloor'),steps=el('rtReturnSteps');
  const supported=['intake','return','dine'].includes(here);
  floor.hidden=!(demo()&&supported&&!op&&!returnStep);
  for(const b of floor.children)b.setAttribute('aria-pressed',String((b.dataset.rt==='flavor')===upper));
  steps.hidden=!(demo()&&here==='return'&&returnStep<4);
  for(const [i,b] of Array.from(steps.children).entries()){
   const skipped=clear&&i===2;
   b.classList.toggle('skip',skipped);
   b.classList.toggle('done',i<returnStep&&!skipped);
   b.setAttribute('aria-current',i===returnStep?'step':'false');
   b.firstChild.textContent=skipped?'–':i<returnStep?'✓':i+1
  }
  wrap.dataset.level=demo()&&supported?(upper?'2':'1'):'';
  wrap.dataset.recovery=demo()&&isAfter()?String(returnStep):''
 }
 function status(title,copy,html,kind,label,short='',aside='',ico='next'){
  action=kind;updateControls();
  const content=`<h2>${title}</h2><p>${copy}</p>`;
  if(story.innerHTML!==content)story.innerHTML=content;
  if(detail.innerHTML!==html)detail.innerHTML=html;
  if(aux.innerHTML!==aside)aux.innerHTML=aside;
  aux.hidden=!aside;
  main.hidden=!label;main.disabled=!kind;
  const face=`<span>${label}</span>${kind?svg(ico):'<i></i>'}`;
  if(main.innerHTML!==face)main.innerHTML=face;
  if(!short||op||!demo()||soft)pin.hidden=true;
  pin.querySelector('b').textContent=short;
  progress.hidden=!op;
  if(!op)progress.firstChild.style.transform='scaleX(0)';
  main.dataset.kind=kind;
  if(soft)updateStill();
  schedule()
 }
 function render(){
  if(!api.active||closed)return;
  const idx=route.findIndex(([k])=>k===here);
  const title=idx>=0?route[idx][1]:'后厨调度';
  const code=idx>=0?'0'+(idx+1):'';
  wrap.dataset.rtStage=here;
  el('rtPosition').innerHTML=`<span>${code||svg('kitchen')}</span>${title}`;
  for(const b of wrap.querySelectorAll('.rtSource button'))b.setAttribute('aria-pressed',String(b.dataset.rt===(demo()?'sim':'live')));
  wrap.classList.toggle('rtIsLive',!demo());
  el('rtTools').querySelector('[data-rt=restart]').hidden=!demo();
  markSteps();
  if(op){progress.hidden=false;phaseView(true);return}
  if(here==='kitchen')return kitchen();
  if(!demo())return live();
  const gone=missing();
  if(gone.length&&!(here==='result'&&sample.after)){
   return status('模拟设备未上线','请先恢复'+site.labels[gone[0]]+'，再继续体验。',badges(required(here)),'devices','恢复模拟连接')
  }
  if(here==='welcome'){
   const cards=badges(['proximity','rfid']);
   if(verified)return status('欢迎来禾里用餐！','我是小穗。请按需取餐，打好菜后记得先拍一张餐盘照。',line('校园卡','已核验',true)+line('迎宾成功',clock(eventAt,true))+cards,'serve','去自选菜区','去打菜',choice('voice',greetingLabel(),'tap')+choice('flavorStart','去二层风味厅','next'));
   if(near)return status('小穗发现你了',soft?'点击下方校园卡，模拟读卡核验。':'点击画面中的读卡器，或将下方校园卡拖到读卡器上。',line('人员接近',arrivalDistance+' cm',true)+`<button class="rtID" type="button" data-rt="card" aria-label="校园卡，点击或拖到感应区">${svg('card')}<span><b>校园卡</b><small>HELI · CAMPUS</small></span>${svg('tap')}</button>`,'card','刷校园卡','感应区','', 'card');
   return status('小穗在门口等你','点击场景里的小穗，走近迎宾台，触发距离感应。',line('距离传感器','等待人员接近')+line('校园卡','暂未读取')+cards,'near','走近小穗','点击小穗','', 'tap')
  }
  if(returnStep&&['intake','dine'].includes(here)){
   return status(returnStep===4?'已归还这一盘':'餐后照片已记录','同一餐盘的餐前记录已锁定。请完成本次回收，或重新开始下一盘。',preview(sample.after,'餐后净重'),returnStep===4?'compare':'return',returnStep===4?'查看前后对比':'继续回收','',choice('restart','开启新一盘','repeat'))
  }
  if(here==='intake'){
   if(sample.before)return status('餐前建档完成','已经记录这只餐盘的取餐照片和净重。回收时将再次读取盘号。',preview(sample.before,'餐前净重')+line('识别菜品','米饭 · 蔬菜 · 肉类 · 鸡蛋'),eaten?'return':'seat',eaten?'前往回收区':'端餐到座位',eaten?'去回收':'去用餐');
   return status('打好菜，先拍一张','把打好菜的餐盘平放在识别台，松开双手。读数稳定后，相机会拍下餐前照。',line('本盘编号',sample.tray)+line('餐前净重','等待放盘')+note('只用盘号与本次用餐流水配对。校园卡只用于迎宾。'),'intake','放盘，拍照称重','点击餐盘','', 'intake')
  }
  if(here==='dine'){
   if(!sample.before)return status('先记录取餐量','要知道最后吃了多少，需要先拍照并称量打好菜的餐盘。',line('餐前记录','等待建档'),'toIntake','去餐前识别');
   if(eaten)return status(clear?'这一盘吃完啦':'用餐结束',clear?'请先收好筷勺。光盘也要识别，随后可以直接归还。':'筷勺单独回收，食物先留在盘里。请带着原餐盘前往餐后识别台。',line('餐盘编号',sample.tray)+line('下一站','餐盘回收区',true),'leave','去餐盘回收区','去回收');
   return status('这盘准备吃多少？','选择一个模拟情景，观察餐盘里的食物如何变化。',line('取餐净重',fmt(sample.before.g))+`<div class="rtChoice"><button data-rt="some" aria-pressed="${!clear}">有剩余</button><button data-rt="clear" aria-pressed="${clear}">全部吃完</button></div>`,'eat','开始用餐','点击用餐','','dine')
  }
  if(returnStep===4)return summary(sample);
  if(here==='result')return status('尚未完成回收','完成餐后识别并归还空盘后，可以查看两次采集结果。',line('餐前',sample.before?fmt(sample.before.g):'未采集')+line('餐后','未采集'),sample.before?'return':'toIntake',sample.before?'去回收区':'去餐前识别');
  if(returnStep===1)return status('识别完成，请取回餐盘',clear?'光盘已确认。请从秤台取回餐盘，直接送往右侧的空盘带。':'请核对重量，双手拿起餐盘，移到相邻的橙色残食投放口。',preview(sample.after,'餐后净重')+line('前后配对',sample.before?'同盘 · 已匹配':'缺少餐前记录',!!sample.before),'pickup','取回餐盘','取回餐盘',choice('redo','重新检测','repeat'),'tap');
  if(returnStep===2)return status('倒净残食','对准圆形投放口，倾斜餐盘，让剩余食物落入收集桶。',line('餐后净重已锁定',fmt(sample.after.g),true)+line('投放位置','02 · 残食口'),'empty','倾斜餐盘，倒净残食','倒净残食','','drop');
  if(returnStep===3)return status(clear?'光盘，直接归还':'已倒净，归还空盘','将空盘平放在右侧传送带，松开双手，由传送带送往洗消区。',line('餐盘编号',sample.tray)+line('餐后识别净重',fmt(sample.after.g),true),'belt','送回空盘','归还空盘','','return');
  if(!sample.before)return status('先识别，再倒净','将用过的餐盘放在左侧识别台。演示可载入同一盘的餐前记录。',line('餐盘编号',sample.tray)+line('样例餐前净重',fmt(M.total('before'))),'shortcut','载入样例并识别','放上识别台',choice('alone','仅检测餐后，不配对'));
  if(!eaten)return status('这盘还没用餐','请先用餐，保留盘内的剩余食物再来识别。',preview(sample.before,'餐前净重'),'seat','去用餐');
  return status('餐后识别',clear?'将空盘平放到左侧识别台，确认本次光盘。':'餐具和纸巾先分开。把保留剩食的餐盘放到识别台，松手后拍照称重。',line('餐盘编号',sample.tray)+line('识别台','等待放盘',true)+badges(['camera','scale']),'scan','放盘，开始识别','放上识别台','','intake')
 }
 function summary(row){
  const out=M.result(row),complete=row.before&&row.after;
  const metrics=out.error||out.imagesOnly?note(esc(out.error||out.notice)):line('估计吃掉',fmt(out.eaten),true);
  status(complete?'两次照片已匹配':'本次仅有餐后照',complete?'查看同一盘食物的变化，也可以拖动照片分界线对比。':'可以记录剩余重量，无法推算食用量。',preview(row.after,'餐后净重')+metrics,'compare',complete?'查看前后对比':'查看检测结果',demo()?'查看结果':'',demo()?choice('replay','重播回收','repeat')+choice('restart','下一盘','next'):'','result')
 }
 function kitchen(){
  const {diners,dishes}=site.get(),ready=site.online('kitchen');
  const stock=`<div class="rtStock">${dishes.slice(0,8).map(d=>`<div>${line(esc(d.name),d.left+' / '+d.total)}<i><em style="width:${100*d.left/d.total}%"></em></i></div>`).join('')}</div>`;
  status('后厨调度中心',ready?'根据在餐人数和各菜余量，提前安排补餐。':'后厨终端尚未连接。',line('当前就餐人数',ready&&diners!=null?diners+' 人':'—',true)+(ready&&dishes.length?note('菜品余量 / 备餐量 · 份')+stock:badges(['kitchen'])),demo()?ready?'serveOne':'devices':'network',demo()?ready?'模拟出餐 1 份':'恢复模拟连接':'设备运维中心','',choice('back','返回就餐流程','next'),'kitchen')
 }

 function live(){
  const g=site.get(),row=getActiveRow(),online=site.online('hub');
  const manual=choice('manual','进入双拍采集','jump');
  if(here==='welcome'){
   const a=g.arrival;
   const intro=verified?'欢迎来禾里用餐！':near?'已检测到人员接近':'小穗 · 待机中';
   const text=online?verified?'校园卡已核验，祝你用餐愉快。':near?'请在现场刷卡，等待读卡器的核验结果。':'等待现场距离传感器上报人员接近事件。':'尚未接入现场网关。可以连接设备，也可以切换到模拟体验。';
   const history=a||eventAt;
   return status(intro,text,line('人员接近',history?clock(a?.time||eventAt,true)+' · '+(a?.distance||arrivalDistance)+' cm':'暂无事件')+line('RFID',verified?'核验通过':near?'读取中':'待机',verified)+badges(['proximity','rfid']),online?'toIntake':'network',online?'查看餐前识别台':'连接现场设备','',online?verified?choice('voice',greetingLabel(),'tap'):'':choice('sim','切换模拟体验','tap'))
  }
  if(here==='dine')return status('用餐区','现场模式只显示设备采集的记录。用餐结束后，在旁边的回收机检测餐盘。',badges(['kitchen']),'return','查看回收机');
  if(here!=='intake'&&row?.origin==='manual'&&row.after)return summary(row);
  if(!online&&here!=='intake'&&site.latest()&&!site.latest().pair){
   const saved=site.latest();
   return status('本页录重记录','回收机尚未连接，这里显示最近一次手动确认的结果。',preview({photo:saved.photo,g:saved.weight,tray:saved.id},'餐后净重')+line('采集时间',clock(saved.time,true)),'inspect','查看餐盘检测','',manual)
  }
  if(!online){
   const old=here==='intake'?row?.before:row?.after;
   return status('等待现场设备','尚未连接或心跳已中断。连接设备后才会更新实时读数。',
    badges(['hub',...(here==='intake'?[]:['recycle'])])+(old?preview(old,'历史记录 · '+clock(old.at,true)):''),'network','连接现场设备','',old&&here!=='intake'?choice('compare','查看历史记录','result'):manual)
  }
  if(g.scanError)return status('请复核设备数据',esc(g.scanError),badges(['camera','scale']),'network','查看设备运维','',manual);
  if(here==='intake'){
   const x=row?.before;
   return status('餐前识别台',x?'最近一次取餐照片。回收时需读取同一盘号和用餐流水。':'等待网关上报餐前照片、盘号和食物净重。',x?preview(x,'餐前净重')+line('拍摄时间',clock(x.at,true)):badges(['hub']),'return','查看回收站','',manual)
  }
  const last=site.latest();
  if(last&&(!row?.after||last.time>row.after.at)&&!last.pair){
   return status('餐盘检测面板','这条记录只有餐后数据，无法估计食用量。',preview({photo:last.photo,g:last.weight,tray:last.id},'餐后净重')+line('采集时间',clock(last.time,true))+badges(['camera','scale']),'inspect','查看餐盘检测','',manual)
  }
  if(row?.after)return summary(row);
  return status('餐盘检测面板',online?'请先将餐盘放到识别台，读数完成后取盘，倒净残食再还盘。':'回收机尚未接入。等待网关上报两次照片和同一用餐流水。',badges(['recycle','camera','scale'])+line('现场记录','等待回收'),'network','查看设备运维','',manual)
 }
 function phaseName(op,f){
  const intro=['靠近迎宾台','刷卡核验中','取盘中','选择自选菜','前往识别台'];
  const journey=(i,title,desc)=>[i,title,desc];
  switch(op.kind){
   case 'near':return journey(0,intro[0],'小穗正在等待距离感应信号。');
   case 'card':return journey(1,intro[1],'校园卡靠近读卡器，等待 RFID 核验。');
   case 'serve':return f<.42?journey(2,intro[2],'从取盘柜拿一只干净的分格餐盘。'):f<.67?journey(3,intro[3],'按需盛取主食、蔬菜、肉类和鸡蛋。'):journey(4,intro[4],'先去识别台拍照，记录初始份量。');
   case 'seat':return journey(5,'前往用餐区','端好餐盘，找到空位后坐下。');
   case 'leave':return journey(6,'前往回收区','把筷子放回收纳处，带上餐盘和剩余食物。');
   case 'eat':return f<.5?journey(7,'正在用餐','观察学生夹菜和餐盘里食物的变化。'):journey(8,'继续用餐',clear?'这次情景会把盘里的食物吃完。':'保留少量食物，用于演示餐余识别。');
   case 'intake':return f<.32?journey(9,'放上识别台','等待双手离开秤台，读取盘号。'):f<.75?journey(10,'采集餐前照片','保持餐盘静止，识别各分格中的食物。'):journey(11,'秤台读数已稳定','扣除空盘重，关联本次用餐流水。');
   case 'liveScan':return journey(17,'收到餐后识别事件','正在回放采集过程，设备动作以现场为准。');
   case 'redo':return journey(18,'重新检测','餐盘保持在秤台上，重新读取餐余净重。');
   case 'pickup':return f<.45?journey(19,'双手取回餐盘','称量已完成，双手握住餐盘边缘再抬起。'):clear?journey(20,'光盘免倾倒','这一盘没有剩食，可以直接送回空盘。'):journey(21,'移至残食口','请将餐盘对准橙色标牌下方的圆形投放口。');
   case 'empty':return f<.63?journey(22,'正在倒净残食','缓慢倾斜餐盘，将剩余食物倒入收集桶。'):journey(23,'扶平空盘','残食已倒净，准备把空盘送上右侧传送带。');
   case 'belt':return f<.61?journey(24,'放上空盘带','将空盘放平，双手离开滚筒。'):journey(25,'空盘传送中','传送带将空盘送往洗消区。');
   case 'scan':return f<.366?journey(12,'平放餐盘','把盘子放在左侧绿色识别台中央，保留剩余食物。'):f<.53?journey(13,'双手离盘','等待秤台读数稳定。'):f<.85?journey(14,'称重并拍照','读取盘号，拍摄餐后照，扣除空盘重。'):journey(15,'核对餐余重量','本次识别已完成，餐盘仍在秤台上。')
  }
 }
 function phaseView(force=false){
  if(!op)return;
  const [label,title,description]=phaseName(op,op.f);
  if(stepLabel!==label||force){
   stepLabel=label;
   const walking=['seat','leave','serve'].includes(op.kind);
   let html=walking?'':op.kind==='near'?line('距离','逐渐靠近'):op.kind==='card'?line('RFID','正在读取…'):line('本盘编号',idOrBlank(getActiveRow()?.tray));
   if(label===11)html+=line('餐前净重',fmt(M.total('before')),true);
   if(label===15)html+=line('餐后净重',fmt(M.total('after',clear)),true);
   status(title,description,html,walking?'skip':'',walking?'跳过行走':'进行中','','',walking?'skip':'next')
  }
  progress.firstChild.style.transform='scaleX('+op.f+')';
 }
 function cancel(){
  if(raf)win.cancelAnimationFrame(raf);raf=0;op=null;
  stepLabel='';progress.hidden=true
 }
 function animate(kind,then){
  if(op||closed||!api.active)return;
  const duration=(kind==='pickup'&&clear?3050:speed[kind])*(reduced?.24:1);
  op={kind,start:now(),duration,then,f:0};stepLabel='';pin.hidden=true;
  function step(ts){
   if(!op||closed||!api.active)return;
   op.f=clamp((ts-op.start)/op.duration);
   phaseView();
   if(op.f>=1){finish();return}
   raf=win.requestAnimationFrame(step)
  }
  phaseView(true);ctrl?.resetView();raf=win.requestAnimationFrame(step)
 }
 function finish(){
  if(!op)return;
  const done=op.then;cancel();done();
  if(!closed&&api.active){render();ctrl?.resetView()}
 }
 function returnClock(kind,frac){
  const {epochs:a,time}=routeModel;
  if(!demo())return kind==='liveScan'?time(kind,frac):liveProgress?a.read:a.arrive;
  if(['scan','redo','pickup','empty','belt'].includes(kind))return time(kind,frac,clear);
  return [a.arrive,a.read,a.atChute,a.empty,a.sent][returnStep]
 }
 function pose(ts){
  const simulated=demo(),row=getActiveRow();
  let stage=here==='result'?'return':here,t=1,f=0;
  const kind=op?.kind,frac=op?.f||0;
  const moving=['serve','seat','leave'].includes(kind);
  const actor=simulated,plate=simulated;
  const body={approach:kind==='near'?frac:near?1:0,near,welcomed:verified,wave,tapProgress:kind==='card'?frac:0,
   stage,t,progress:f,actor,plate,moving,upper:simulated&&upper&&!['welcome','kitchen'].includes(stage),returnStep,kind,id:row?.tray||'—',grams:simulated?M.total('after',clear):row?.after?.g,clear,
   simulated,speaking,served:simulated?M.total('before'):row?.before?.g,
   online:here==='welcome'?site.online('gate'):stage==='return'?site.online('recycle'):site.online('hub')};
  if(moving){
   const [begin,end]=kind==='serve'?[4.76,25.15]:kind==='seat'?[28.17,38.16]:[45.54,routeModel.epochs.arrive];
   return {...body,stage:'transit',t:mix(begin,end,frac)}
  }
  if(stage==='intake'){
   f=kind==='intake'?frac:body.online&&row?.before?1:0;
   t=mix(25.15,26.68,seg(f,0,.31))+1.49*seg(f,.31,1)
  }
  if(stage==='dine')t=kind==='eat'?mix(38.16,45.54,frac):eaten?45.54:38.16;
  if(stage==='return'){
   t=returnClock(kind,frac);
   f=seg(t,routeModel.epochs.arrive,routeModel.epochs.sent);
   if(!simulated){
    body.plate=kind==='liveScan';body.clear=row?.after?.g===0;
    body.grams=site.latest()?.weight??row?.after?.g
   }else if(returnStep===4){body.plate=false;body.actor=false}
  }
  return {...body,t,progress:f}
 }
 function visit(k){
  if(demo()&&returnStep>0&&returnStep<4&&k==='result')k='return';
  if(k==='result'&&returnRow()?.after&&(!demo()||returnStep===4)){cancel();compare();return}
  stopVoice();cancel();
  if(here!=='kitchen')holdEvent=here;
  here=k;fold(false);pin.hidden=true;el('rtPage').scrollTop=0;
  render();ctrl?.resetView()
 }
 function fresh(){
  stopVoice();cancel();
  sample=desk().beginSample();eaten=false;clear=false;
  upper=false;returnStep=0;completed=near=verified=false;wave=-1e6;
  eventAt=0;eventKey='';site.clear();visit('welcome')
 }
 function compare(row=returnRow()){
  if(!row?.after||el('prReport')?.open||demo()&&returnStep!==4)return;
  const simulated=demo();
  if(simulated)completed=true;
  here='result';render();markSteps();
  const target=simulated?row:desk().withWeights(row);
  R.show(doc,target,{next:simulated?fresh:undefined,adjust:!simulated&&M.result(target).imagesOnly?()=>desk().reviewInDesk(row):null,exit:()=>{if(api.active&&!closed)render()}})
 }
 function receive(retry=false){
  if(!demo()||returnStep!==(retry?1:0)||!eaten)return;
  animate(retry?'redo':'scan',()=>{
   if(!sample.after)sample=desk().sample(sample,'after',clear);
   returnStep=1;
   desk().infer(sample.after);
   site.publish(sample)
  })
 }
 function act(key){
  if(closed||!api.active||el('prReport')?.open)return;
  if(key==='focus'){ctrl?.resetView();return}
  if(key==='fold'){fold(!wrap.classList.contains('rtCollapsed'));return}
  if(key==='restart'&&demo()){fresh();return}
  if(key==='live'||key==='sim'){
   if((key==='sim')!==demo()){
    if(demo())simPresence={near,verified,eventAt,arrivalDistance};
    stopVoice();cancel();site.mode(key==='sim');render();ctrl?.resetView()
   }
   return
  }
  if(op){if(key==='skip'&&['serve','seat','leave'].includes(op.kind))finish();return}
  if(key==='voice'){greet();return}
  if(key==='network'){site.openNetwork();return}
  if(key==='manual'){location.hash='tray';navigate();desk().openCapture();return}
  if(key==='inspect'){
   const last=site.latest();if(!last)return;
   const row={origin:'gateway',tray:last.id,round:'legacy',after:{at:last.time,photo:last.photo,tray:last.id,g:last.weight}};
   R.show(doc,row);return
  }
  if(key==='compare'){compare();return}
  if(key==='toIntake'){visit('intake');return}
  if(key==='return'){visit('return');return}
  if(key==='back'){visit(holdEvent||'welcome');return}
  if(!demo())return;
  switch(key){
   case 'devices':site.resetDevices(required(here));break;
   case 'serveOne':site.serve();break;
   case 'wave':wave=now();break;
   case 'near':animate('near',()=>site.arrive(false));break;
   case 'card':animate('card',()=>site.arrive(true));break;
   case 'self':case 'flavor':
    if(returnStep)break;
    upper=key==='flavor';render();ctrl?.resetView();break;
   case 'flavorStart':stopVoice();upper=true;visit(resumeAt());break;
   case 'serve':stopVoice();upper=false;
    if(sample.before||returnStep){visit(resumeAt());break}
    animate('serve',()=>visit('intake'));break;
   case 'intake':animate('intake',()=>{
    sample=desk().sample(sample,'before');desk().infer(sample.before)
   });break;
   case 'seat':animate('seat',()=>visit('dine'));break;
   case 'some':case 'clear':clear=key==='clear';render();break;
   case 'eat':animate('eat',()=>{eaten=true});break;
   case 'leave':animate('leave',()=>visit('return'));break;
   case 'shortcut':
    sample=desk().sample(sample,'before');desk().infer(sample.before);
    eaten=true;receive();break;
   case 'alone':eaten=true;receive();break;
   case 'scan':receive();break;
   case 'redo':receive(true);break;
   case 'pickup':if(returnStep===1)animate('pickup',()=>{returnStep=clear?3:2});break;
   case 'empty':if(returnStep===2&&!clear)animate('empty',()=>{returnStep=3});break;
   case 'belt':if(returnStep===3)animate('belt',()=>{returnStep=4;compare()});break;
   case 'replay':here='return';returnStep=0;completed=false;receive();break
  }
 }

 function refresh(){
  if(closed||!api.active)return;
  const modeChanged=prevMode!==demo();
  if(modeChanged){
   prevMode=demo();cancel();eventAt=0;eventKey='';verified=near=false;wave=-1e6;
   if(demo()&&simPresence)({verified,near,eventAt,arrivalDistance}=simPresence);
   else{liveProgress=0}
  }
  const datos=site.get(),event=datos.arrival;
  const activeEvent=event&&(demo()||Date.now()-event.time<5500);
  if(activeEvent){
   const eventId=event.id+'-'+event.time+'-'+event.verified;
   if(eventId!==eventKey){
    eventKey=eventId;near=true;verified=event.verified;eventAt=event.time;arrivalDistance=event.distance;
    if(verified)wave=now();
    win.clearTimeout(nearTimeout);
    if(!demo())nearTimeout=win.setTimeout(refresh,Math.max(50,eventAt+5520-Date.now()))
   }
  }else if(!demo()){
   verified=false;near=false;wave=-1e6;if(!event)eventKey=''
  }
  if(!demo()){
   if(!datos.at||datos.scanError){
    if(op?.kind==='liveScan')cancel();
    liveProgress=0
   }else{
    const row=returnRow(),last=site.latest();
    const newest=last&&last.time>(row?.after?.at||0)?last:null;
    const key=newest?newest.id+'-'+newest.time:row?.after&&row.key;
    if(key&&key!==latestLive&&['return','result'].includes(here)){
     latestLive=key;
     if(op?.kind==='liveScan')cancel();
     if(!el('prReport')?.open&&Date.now()-(newest?.time||row?.after?.at)<15000){
      if(here==='result')here='return';
      animate('liveScan',()=>{liveProgress=1})
     }else liveProgress=1
    }
   }
  }
  render();schedule()
 }
 let audioAbort=null,speaking=false,voiceFailed=false;
 function greetingLabel(){return audioAbort?'停止播放':voiceFailed?'语音不可用 · 重试':'听小穗问候'}
 function stopVoice(){
  audioAbort?.abort();audioAbort=null;speaking=false;voiceFailed=false
 }
 async function greet(){
  if(audioAbort){stopVoice();render();return}
  const audio=window.suiAudio,abort=audioAbort=new AbortController();
  const signal=abort.signal;
  voiceFailed=false;wave=now();render();
  try{
   audio.unlock();
   await audio.speak('你好呀，我是小穗！想了解食堂，还是聊聊今天吃什么？','hello',signal,()=>{
    if(!signal.aborted){speaking=true;wave=now()}
   })
  }catch{
   if(!signal.aborted)voiceFailed=true
  }finally{
   if(audioAbort===abort){speaking=false;audioAbort=null;render()}
  }
 }
 let drag=null,ignoreUntil=0;
 function ungrab(){
  if(!drag)return;
  drag.copy.remove();drag=null;wrap.classList.remove('rtOver','rtGrabbing')
 }
 wrap.addEventListener('pointerdown',e=>{
  const card=e.target.closest('.rtID');if(!card||op||e.button!==0||soft||drag)return;
  const copy=card.cloneNode(true);copy.className='rtID rtGhost';copy.hidden=true;
  copy.setAttribute('aria-hidden','true');copy.tabIndex=-1;copy.removeAttribute('data-rt');
  wrap.append(copy);card.setPointerCapture(e.pointerId);
  drag={copy,x:e.clientX,y:e.clientY,id:e.pointerId,started:false,inside:false}
 });
 wrap.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const x=e.clientX,y=e.clientY;
  if(!drag.started&&Math.hypot(x-drag.x,y-drag.y)<5)return;
  drag.started=true;drag.copy.hidden=false;wrap.classList.add('rtGrabbing');
  drag.copy.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) rotate(-9deg)';
  const r=pin.getBoundingClientRect();
  drag.inside=x>r.left-42&&x<r.right+48&&y>r.top-12&&y<Math.min(box.bottom,r.bottom+box.available*.42);
  wrap.classList.toggle('rtOver',drag.inside)
 });
 wrap.addEventListener('pointerup',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const {started,inside}=drag;ungrab();
  if(started){
   ignoreUntil=now()+280;
   if(inside)act('card');
   else if(!reduced)pin.animate([{scale:1},{scale:1.12},{scale:1}],{duration:420})
  }
 });
 wrap.addEventListener('pointercancel',ungrab);
 wrap.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled||now()<ignoreUntil&&b.classList.contains('rtID'))return;
  const {rt,place}=b.dataset;
  if(place){visit(place);refresh();return}
  act(rt==='act'?action:rt)
 });
 wrap.addEventListener('wheel',e=>e.stopPropagation(),{passive:true});
 const api={
  active:false,rig:window.createServiceRig,pose,space,pin:renderPin,tap(){if(demo()&&!op&&action)act(action)},
  show(key,failed){
   if(closed)return;
   wrap.hidden=false;this.active=true;
   if(['intake2','return2','intake','return'].includes(key)){
    upper=key.endsWith('2');key=key.replace(/2$/,'')
   }
   if(key&&stageMap[key]){cancel();here=key}
   fold(false);refresh();schedule()
  },
  hide(){
   this.active=false;stopVoice();cancel();ungrab();el('prReport')?.close();wrap.hidden=true;
   win.clearTimeout(nearTimeout)
  },
  fallback(scene){soft=scene;doc.body.classList.add('rtCompat');updateStill();schedule()}
 };
 const ro=new win.ResizeObserver(schedule);
 for(const node of [panel,nav,el('switcher')])ro.observe(node);
 win.addEventListener('resize',schedule);
 ctrl=win.connectService(api,start);
 return {refresh,dispose(){
  closed=true;ro.disconnect();api.hide();win.removeEventListener('resize',schedule);
  win.cancelAnimationFrame(layoutTick);wrap.remove()
 }}
};
})();
