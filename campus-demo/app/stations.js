/* Canteen stations. Gateway snapshots are read-only and stay in this tab. */
;(()=>{
'use strict';
const $id=id=>document.getElementById(id), q=(node,sel)=>node.querySelector(sel);
const text=x=>String(x??'').replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const stamp=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false}), today=()=>PlateAnalytics.dayOf(new Date());
const fmt=n=>n==null?'—':n.toLocaleString('zh-CN',{maximumFractionDigits:1});
const glyphs={
 hub:'M4 11h16v8H4zM7 11V4m10 7V4M7 15h.5m3 0h.5m4 0h2',
 gate:'M5 21V4h14v17M2 21h20M10 13h4m-2-3v6',
 proximity:'M10 4a8 8 0 0 1 0 16M10 8a4 4 0 0 1 0 8M5 12h1M20 4v16',
 rfid:'M3 7h12v12H3zM7 11h4m-4 4h2m9-6q3 3 0 6m2-9q6 6 0 12',
 recycle:'M5 21V4h14v17zM8 8h8m-9 4h10v5H7z',
 camera:'M3 8h4l2-3h6l2 3h4v12H3zM16 14a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 scale:'M4 5h16l1 15H3zM7 9q5-3 10 0l-2 5H9zM12 14l2-4',
 kitchen:'M3 17h18M5 17a7 7 0 1 1 14 0M10 6h4M12 6v3M4 20h16',
 map:'M9 3h6v5H9zM2 16h6v5H2zm14 0h6v5h-6zM12 8v4M5 16v-4h14v4',
 data:'M3 3h7v7H3zM14 3h7v4h-7zM3 14h7v7H3zm11-3h7v10h-7z',
 close:'M6 6l12 12M6 18 18 6', jump:'M5 19 19 5M6 5h13v13',chev:'M9 5l7 7-7 7',add:'M5 12h14M12 5v14',person:'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21v-2a8 7 0 0 1 16 0v2',
 plug:'M8 3v5m8-5v5M5 8h14m-12 0v5a5 5 0 0 0 10 0V8m-5 10v4',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2'
};
const svg=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${glyphs[k]}"/></svg>`;
const labels={hub:'食堂网关',gate:'迎宾终端',proximity:'距离传感器',rfid:'RFID 读卡器',recycle:'餐盘回收机',camera:'识别相机',scale:'称重传感器',kitchen:'后厨终端'};
const parentKey={gate:'hub',proximity:'gate',rfid:'gate',recycle:'hub',camera:'recycle',scale:'recycle',kitchen:'hub'};
const keys=Object.keys(labels), zoneTitle={welcome:'智能迎宾区',return:'餐盘回收区',kitchen:'后厨调度中心'};
const zones={gate:'welcome',proximity:'welcome',rfid:'welcome',recycle:'return',camera:'return',scale:'return',kitchen:'kitchen'};
const noData=()=>({devices:{},diners:null,dishes:[],tray:null,arrival:null,at:0});
let sensor=noData(),demo=false,active='network',picked='scale',frame=null,experience=null;
let tip='',setting=false,endpoint='',pollTimer,request,seq=0,expiry,queuedZone='';
let localPlate=null,trialPlate=null;
const virtual={devices:Object.fromEntries(keys.map(k=>[k,k!=='scale'])),diners:126,
 dishes:[['番茄炒蛋',16,80],['香菇滑鸡',9,90],['清炒西兰花',34,70],['红烧肉',26,60],['米饭',82,160]].map(([name,left,total])=>({name,left,total})),tray:null,arrival:null};
const get=()=>demo?virtual:sensor;
function online(k,source=get()){
 return !!source.devices[k]&&(!parentKey[k]||online(parentKey[k],source))
}
const green=k=>online(k)?' on':'';
const badge=k=>`<span class="stFlag${green(k)}"><i></i>${labels[k]}</span>`;
const num=(a,max=999999)=>Number.isFinite(a)&&a>=0&&a<=max;
function clean(x,max=48){return typeof x==='string'&&x.trim()&&x.length<=max&&!/[\u0000-\u001f<>]/.test(x)?x.trim():''}
function parse(x){
 const s=noData(),t=Date.parse(x?.updatedAt);
 if(x?.version!==1||!Number.isFinite(t)||!x.devices||typeof x.devices!=='object'||Array.isArray(x.devices))throw Error('请核对网关快照格式及时间戳');
 if(t>Date.now()+5000||Date.now()-t>=15000)throw Error('心跳已过期，请检查设备时间');
 s.at=t;
 for(const k of keys)s.devices[k]=x.devices[k]===true;
 if(online('kitchen',s)){
   if(Number.isInteger(x.diners)&&num(x.diners))s.diners=x.diners;
   if(Array.isArray(x.dishes))s.dishes=x.dishes.slice(0,32).filter(d=>clean(d?.name,24)&&num(d.left)&&num(d.total)&&d.total>0&&d.left<=d.total).map(({name,left,total})=>({name,left,total}))
 }
 const a=x.arrival,r=x.tray;
 if(online('proximity',s)&&clean(a?.id)&&num(a.distanceCm,999)&&a.distanceCm<=120&&Math.abs(t-Date.parse(a.time))<10000){
   s.arrival={id:a.id,time:Date.parse(a.time),distance:a.distanceCm,verified:online('rfid',s)&&a.verified===true}
 }
 if(!r?.phase&&online('recycle',s)&&clean(r?.id,128)&&num(r.netGrams,10000)&&Number.isFinite(Date.parse(r.time))&&Date.parse(r.time)<=t+5000){
   const photo=typeof r.photo==='string'&&r.photo.length<1800000&&/^data:image\/(png|jpeg|webp);base64,[\w+/]+=*$/i.test(r.photo)?r.photo:'';
   s.tray={id:r.id,time:Date.parse(r.time),weight:r.netGrams,photo,origin:'回收机记录'}
 }
 return s
}
// One tab can receive both phases from the same read-only gateway.
// Old gateways that only send tray {id, netGrams, photo} remain usable.
function scans(packet,s){
 const stream=Array.isArray(packet.scans)?packet.scans.slice(-12):packet.tray?.phase?[packet.tray]:[];
 if(!stream.length||!online('hub',s))return;
 for(const x of stream){
  try{
   if(!x||!['before','after'].includes(x.phase))throw Error('请检查采集阶段');
   if(x.phase==='after'&&(!online('recycle',s)||!online('camera',s)))throw Error('请核对回收机和识别相机的连接');
   if(x.phase==='before'&&packet.devices.intake===false)throw Error('请检查餐前识别台的连接');
   const at=Date.parse(x.time);
   if(!Number.isFinite(at)||at>s.at+5000||s.at-at>MealPair.maxAge)throw Error('本次采集时间无效或已超时');
   if(typeof x.photo!=='string'||x.photo.length>1800000||!/^data:image\/(jpeg|png|webp);base64,[\w+/]+=*$/i.test(x.photo))throw Error('餐盘照片缺失或过大');
   if(x.netGrams!=null&&!num(x.netGrams,10000))throw Error('请核实设备净重');
   if(x.phase==='after'&&x.netGrams!=null&&!online('scale',s))throw Error('称重传感器未连接，请核实读数');
   const row=window.PairDesk.gateway({origin:'gateway',phase:x.phase,tray:x.trayId||x.id,round:x.roundId,at,g:x.netGrams,photo:x.photo});
   if(row.after&&(!s.tray||s.tray.time<=row.after.at))s.tray={id:row.tray,time:row.after.at,weight:row.after.g,photo:row.after.photo,origin:'回收机记录',pair:row.key}
  }catch(err){s.scanError=err.message}
 }
}

function accept(packet){
 const next=parse(packet);
 if(next.at<sensor.at)return;
 clearTimeout(expiry);
 sensor=next;tip='';expiry=setTimeout(()=>lost('超过 15 秒未收到心跳'),Math.max(0,next.at+15000-Date.now()));
 scans(packet,next);
 refresh()
}
function lost(msg){
 sensor=noData();tip=msg;clearTimeout(expiry);
 refresh()
}
async function poll(my){
 if(my!==seq||!endpoint)return;
 const controller=request=new AbortController(),timeout=setTimeout(()=>controller.abort(),5000);
 try{
  const r=await fetch(endpoint,{signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/json'}});
  if(!r.ok||!r.body)throw Error('网关未返回数据');
  const reader=r.body.getReader(),parts=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;
   if((size+=value.length)>4130000){reader.cancel();throw Error('快照过大，请压缩餐盘照片')}parts.push(value)
  }
  const data=JSON.parse(await new Blob(parts).text());
  if(my===seq)accept(data)
 }catch(e){if(my===seq)lost(e instanceof TypeError||e.name==='AbortError'?'网关未响应，请检查网络及跨域设置':e instanceof SyntaxError?'网关应返回 JSON 快照':e.message)}
 finally{clearTimeout(timeout);if(my===seq)pollTimer=setTimeout(()=>poll(my),2500)}
}
function connect(url){
 if(url){
  let u;try{u=new URL(url)}catch{}
  if(!u||!['https:','http:'].includes(u.protocol)||u.username||u.password||u.hash||u.search)throw Error('请填写无密钥、无参数的 HTTP(S) 快照地址');
  url=u.href
 }
 seq++;clearTimeout(pollTimer);request?.abort();endpoint=url;window.PairDesk.disconnect();
 lost(url?'正在连接网关…':'');if(url)poll(seq)
}
// A co-located adapter may use this function instead of HTTP polling. No cross-window messages are trusted.
window.ClearPlateStation=Object.freeze({ingest:accept});
window.addEventListener('stationplate',({detail:p})=>{
 if(p.sample)trialPlate=p;else localPlate=p;
 refresh()
});
function mode(next){
 if(demo===next)return;
 demo=next;setting=false;
 if(demo)virtual.arrival=null;
 refresh()
}
function latest(){
 const s=get();
 const p=demo?trialPlate:localPlate;
 return !s.tray||p&&p.time>s.tray.time?p:s.tray
}
function stationState(){
 const s=get();
 return {demo,diners:online('kitchen')?s.diners:null,dishes:online('kitchen')?s.dishes:[],tray:latest(),devices:s.devices}
}


const dock=document.createElement('div');dock.id='stDock';
dock.innerHTML=`<button type="button" data-open="network" aria-label="设备运维中心" aria-haspopup="dialog">${svg('map')}<span><b>设备运维中心</b><small id="stHubMini"></small></span>${svg('jump')}</button>
<button type="button" data-open="daily" aria-label="数据总览" aria-haspopup="dialog">${svg('data')}<span><b>数据总览</b><small id="stDayMini"></small></span>${svg('jump')}</button>`;
$id('home').append(dock);
function dockPosition(){
 dock.style.removeProperty('top');
 if(innerWidth>610||$id('home').hidden)return;
 const policy=$id('policyWidget').getBoundingClientRect(),link=q($id('home'),'.beacon span').getBoundingClientRect();
 const rect=dock.getBoundingClientRect();
 if(innerHeight<560&&innerWidth>455)return;
 let y=policy.bottom+10;
 if(innerHeight<560)y=Math.max($id('opLaunch').getBoundingClientRect().bottom+9,link.bottom+8);
 if(rect.left<link.right+6&&y<link.bottom+5&&y+rect.height>link.top-5)y=link.bottom+9;
 dock.style.top=Math.round(y)+'px'
}
const tracker=new ResizeObserver(dockPosition);
tracker.observe($id('policyWidget'));tracker.observe($id('home'));
window.addEventListener('resize',dockPosition);window.addEventListener('load',dockPosition);
dockPosition();
const dlg=document.createElement('dialog');dlg.id='stDlg';dlg.setAttribute('aria-labelledby','stTitle');
const tabs=()=>`<div class="stTabs" role="group" aria-label="运维与分区数据源"><button data-mode="live" aria-pressed="${!demo}">现场</button><button data-mode="demo" aria-pressed="${demo}">模拟</button></div>`;
dlg.innerHTML=`<div class="stTop"><div id="stMark"></div><h2 id="stTitle"></h2><small id="stToday"></small><div class="stSwitch"></div><button class="icon" aria-label="关闭弹窗" data-exit>${svg('close')}</button></div>
<div id="stBody"></div><div class="stFoot"><button data-swap></button><span id="stNote"></span><button data-link>${svg('plug')} 网关接入</button></div>
<form hidden id="stLink"><label for="stEndpoint">现场网关 · JSON 快照</label><div><input type="url" autocomplete="off" placeholder="https://…/stations" required id="stEndpoint" aria-label="现场网关地址"><button class="action">连接</button><button type="button" data-stop>断开</button></div><small id="stTip" role="status"></small></form>`;
document.body.appendChild(dlg);
const body=$id('stBody');
const coords={hub:[16,50],gate:[50,20],proximity:[84,10],rfid:[84,30],recycle:[50,60],camera:[84,50],scale:[84,70],kitchen:[50,90]};
const areas={hub:'核心网络',welcome:'01 · 迎宾',return:'02 · 回收',kitchen:'03 · 后厨'};
function network(){
 const count=keys.filter(k=>online(k)).length;
 const area=zones[picked]||'hub',isUp=online(picked),up=parentKey[picked],denied=up&&!online(up);
 const problem=isUp?'设备在线':denied?'上级节点未连接':demo||sensor.at?'设备未上线':'尚未接入';
 const work=denied?`先检查${labels[up]}与网关的连接。`:isUp?(demo?'可模拟断线，观察下游节点变化。':'最近一次心跳正常。'):!demo&&!sensor.at?'请通过「网关接入」连接现场设备。':`请${area==='return'?2:area==='welcome'?1:3}号巡检员检查${labels[picked]}的供电和连接。`;
 const lines=keys.slice(1).map(k=>{
  const [x,y]=coords[k],[a,b]=coords[parentKey[k]],m=(x+a)/2;
  return `<path class="${green(k)}" d="M${a} ${b} H${m} V${y} H${x}"/>`
 }).join('');
 const nodes=keys.map(k=>`<button class="stNode${green(k)}" data-device="${k}" aria-pressed="${picked===k}" style="left:${coords[k][0]}%;top:${coords[k][1]}%" title="${labels[k]} · ${online(k)?'在线':'未连接'}">${svg(k)}<span>${labels[k]}</span><i></i></button>`).join('');
 body.innerHTML=`<div class="stNetwork"><div class="stGraph">
 <div class="stGraphTop"><b>终端连接图</b><span class="stFlag on"><i></i>在线 ${count}</span><span class="stFlag"><i></i>未连接 ${keys.length-count}</span></div>
 <div class="stMap"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div></div>
 <aside class="stSide"><div class="stArea">${areas[area]}<span class="stFlag${green(picked)}"><i></i>${isUp?'在线':'未连接'}</span></div>
 <div class="stName">${svg(picked)}<b>${labels[picked]}</b></div>
 <div class="stLine"><span>上级节点</span><b>${up?labels[up]:'—'}</b></div>
 <div class="stLine"><span>${demo?'数据来源':'网关心跳'}</span><b>${demo?'模拟信号':sensor.at?stamp(sensor.at):'—'}</b></div>
 <div class="stWarn"><b>${problem}</b><div>${work}</div></div>
 ${demo?`<button class="stBtn" data-toggle ${denied?'disabled':''}>${isUp?'模拟断开':'模拟上线'}${svg('plug')}</button>`:''}
 ${area!=='hub'?`<button class="stBtn stPrimary" data-visit="${area}">查看${zoneTitle[area]}${svg('jump')}</button>`:''}</aside></div>`
}
function minis(){
 const n=keys.filter(k=>online(k)).length;
 $id('stHubMini').innerHTML=`<i class="${n?'on':''}"></i>${demo?'模拟 · ':''}${n} / 8 在线`;
 let records;try{records=window.dailySnapshot?.(demo)}catch{}
 const day=demo?records?.plates.at(-1)?.date:today();
 const rows=records?.plates.filter(p=>p.date===day&&p.status==='valid')||[];
 $id('stDayMini').textContent=demo?'模拟 · '+rows.length+' 盘':rows.length?'今日回收 '+rows.length+' 盘':'今日经营与餐余'
}
function paintDialog(){
 const focused=dlg.contains(document.activeElement)?document.activeElement:null;
 const networkMode=active==='network';
 $id('stTitle').textContent=networkMode?'设备运维中心':'数据总览';
 $id('stMark').innerHTML=svg(networkMode?'map':'data');
 $id('stToday').textContent=demo?'模拟演示':today().replaceAll('-','.');
 q(dlg,'.stSwitch').innerHTML=tabs();
 if(networkMode)network();else window.renderDaily(body,stationState());
 q(dlg,'[data-swap]').innerHTML=svg(networkMode?'data':'map')+(networkMode?' 数据总览':' 设备运维中心');
 $id('stNote').textContent=demo?'模拟数据 · 与现场记录隔离':tip||(sensor.at?'网关已接入 · '+stamp(sensor.at):'未连接现场网关');
 $id('stLink').hidden=!setting;
 q(dlg,'[data-link]').setAttribute('aria-expanded',setting);
 q(dlg,'[data-stop]').disabled=!endpoint;
 $id('stTip').textContent=tip||'每 2.5 秒读取一次，仅本页有效。请使用允许跨域访问的只读地址。';
 if(focused&&!focused.isConnected){
  for(const k of ['device','dailyMode','mode','toggle','visit'])if(k in focused.dataset){
   const replacement=[...dlg.querySelectorAll('button')].find(b=>b.dataset[k]===focused.dataset[k]);
   replacement?.focus({preventScroll:true});break
  }
 }
}
function refresh(){
 minis();if(dlg.open)paintDialog();experience?.refresh();
 if(frame)paintDots()
}
function openView(name){
 window.suiChat?.close();active=name;setting=false;
 if(!dlg.open)dlg.showModal();paintDialog();dlg.scrollTop=0
}
dock.addEventListener('click',e=>{const b=e.target.closest('button');if(b)openView(b.dataset.open)});
function handleMode(b){if('mode' in b.dataset){mode(b.dataset.mode==='demo');return true}}
dlg.addEventListener('click',e=>{
 if(e.target===dlg){const box=dlg.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dlg.close()}
 const b=e.target.closest('button');if(!b||b.disabled||handleMode(b))return;
 const d=b.dataset;
 if('exit' in d)dlg.close();
 if('swap' in d)openView(active==='network'?'daily':'network');
 if(d.device){picked=d.device;paintDialog()}
 if('toggle' in d&&demo){virtual.devices[picked]=!virtual.devices[picked];refresh()}
 if('link' in d){setting=!setting;paintDialog();if(setting){$id('stEndpoint').value=endpoint;$id('stEndpoint').focus()}}
 if('stop' in d){connect('');$id('stEndpoint').value=''}
 if(d.visit){queuedZone=d.visit;dlg.close();location.hash='tour'}
});
$id('stLink').onsubmit=e=>{
 e.preventDefault();try{connect($id('stEndpoint').value.trim());mode(false);setting=true;paintDialog()}catch(err){$id('stTip').textContent=err.message}
};
window.addEventListener('dailyrefresh',refresh);


const zoneDevice={welcome:'gate',return:'recycle',kitchen:'kitchen'};
function paintDots(){
 frame.document.body.classList.toggle('station-intake',['hub','camera','scale'].every(k=>online(k)));
 for(const key of Object.values(zoneDevice))frame.document.body.classList.toggle('station-'+key,online(key));
 for(const a of frame.document.querySelectorAll('[data-zone-key]')){
  const k=zoneDevice[a.dataset.zoneKey];
  let dot=q(a,'.stDot');
  if(!dot){dot=frame.document.createElement('i');a.append(dot)}
  dot.className='stDot'+green(k);
  a.title=(demo?'模拟 · ':'')+labels[k]+(online(k)?'在线':'未连接')
 }
}
const station={
 get,online,latest,mode,demo:()=>demo,labels,svg,
 resetDevices(part){
  if(!demo)return;
  for(const k of part)virtual.devices[k]=true;
  refresh()
 },
 arrive(verified){
  if(!demo||!online('proximity')||verified&&!online('rfid'))return;
  const at=Date.now();
  virtual.arrival={id:'visit-'+at,time:at,distance:verified?39:74,verified};
  refresh()
 },
 clear(){
  if(!demo)return;
  virtual.arrival=virtual.tray=null;
  refresh()
 },
 publish(row){
  if(!demo||row.origin!=='sample')return;
  const a=row.after;
  virtual.tray={id:row.tray,time:a.at,weight:a.g,photo:a.photo,origin:'模拟双拍',pair:row.key};
  refresh()
 },
 serve(){
  if(!demo||!online('kitchen'))return;
  const dish=virtual.dishes.find(d=>d.left>0);
  if(dish){dish.left--;virtual.diners++}
  refresh()
 },
 openNetwork(){
  location.hash='home';navigate();openView('network')
 }
};
let previousDemo=false,doorSnapshot;
window.stationTour=win=>{
 if(!win){
  experience?.dispose();experience=null;frame=null;
  if(doorSnapshot){virtual.devices=doorSnapshot;doorSnapshot=null}
  if(previousDemo!==demo)mode(previousDemo);
  else refresh();
  return
 }
 if(!win.connectService||!win.document.getElementById('zoneNav')||frame===win)return;
 frame=win;
 previousDemo=demo;
 const key=queuedZone||'welcome';
 if(window.nextSimulatedTour||!queuedZone&&!sensor.at&&!endpoint&&!demo){
  window.nextSimulatedTour=false;
  doorSnapshot={...virtual.devices};mode(true);
  for(const k of keys)virtual.devices[k]=true
 }
 queuedZone='';
 paintDots();
 experience=window.startExperience(win,station,key)
};
minis()
})();
