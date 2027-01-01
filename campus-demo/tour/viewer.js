window.boot = function boot(T, OrbitControls, RoomEnvironment) {
if(window.launched)return;window.launched=true;
const $=s=>document.querySelector(s), byId=s=>document.getElementById(s), show=(s,v)=>byId(s).hidden=!v,
  icon=s=>'<svg aria-hidden="true"><use href="#'+s+'"/></svg>',clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rad=Math.PI/180;

const body=document.body,root=$('#tour'),stage=$('#stage'),rail=$('#rail'),pins=$('#pins'),strip=$('#strip'),curtain=$('#curtain'),status=$('#status');
const slow=matchMedia('(prefers-reduced-motion: reduce)').matches;
const sceneData=JSON.parse(byId('sceneData').textContent);byId('sceneData').remove();
const locations=sceneData.locations;
const recovery=window.trayRoute=window.createTrayRoute(sceneData);
const {epochs:timeline}=recovery;
const duration=78;
const tours=[
 ['校园鸟瞰','校园外景','campus',-22.2,-20,44,1],
 ['食堂入口','校园外景','entry',20.5,3,53,2],
 ['一层大厅','一层 · 自选餐厅','lobby',32,-3,65,8],
 ['自选菜区','一层 · 自选餐厅','food',49,-13,62,6],
 ['餐前识别台','一层 · 识别与结算','pay',22,-13,57,7],
 ['窗边用餐区','一层 · 自选餐厅','hall',-117,-6,63,9],
 ['餐后识别与回收','一层 · 自选餐厅','return',12,-6.4,66,4],
 ['备菜区','一层 · 后厨','prep',-77,-7,63,'prep'],
 ['楼梯厅','一层 · 交通空间','stairs',161,10,73,'stairs'],
 ['风味餐厅','二层 · 用餐区','upper',-126,-4,66,10],
 ['风味档口','二层 · 餐饮服务','tea',56,-5,67,'tea'],
 ['花园露台','二层 · 户外餐位','patio',-83,-6,66,11],
 ['风味厅餐前识别','二层 · 风味档口','upperPay',21,-6,64,20],
 ['风味厅餐后回收','二层 · 识别与回收','upperReturn',-4.9,-6,64,21]
];
const floors=[
 ['校园全貌','校园建筑','building'],['食堂建筑','整栋 · 两层共 128 席','cube'],['一层餐厅','自选餐厅 · 56 席','ground'],['二层餐厅','风味餐厅 · 室内 64 席 · 露台 8 席','upper'],['分层剖视','两层空间','slabs']
];
const photos=[
 ['智慧食堂鸟瞰','校园外景',0],['食堂入口','校园外景',1],['校园全貌','校园外景',0],['餐后识别与回收','一层 · 自选餐厅',6],['残食投放口','一层 · 识别后倾倒',6],['自选热菜','一层 · 自选餐厅',3],['餐前识别台','一层 · 识别与结算',4],['自选餐厅','一层 · 用餐区',2],['窗边用餐区','一层 · 用餐区',5],['风味餐厅','二层 · 用餐区',9],['花园露台','二层 · 户外餐位',11],['步道与楼梯厅','校园外景',8]
];
const sets={flow:[['就餐动线','一层餐厅']],pano:tours,model:floors,photo:photos},last={flow:0,pano:0,model:0,photo:0};
let mode='pano',index=0,marks=true,spin=false,roof=false,flat=false,gap=8,seq=0,failed=false,hideTimer,modelError=false;
let detail,cam,control,ac,oc,bc,room,renderer,sphere,building,task;
let yaw=0,pitch=0,crop=1,px=0,py=0,targets=[],textureKey='',request=0;
let viewportRatio=1,ready=false,dragging=false,ptime=0;
const btn=(id,f)=>byId(id).onclick=f;
const aria=(id,a,b)=>byId(id).setAttribute(a,String(b));
function tooltip(id,text){byId(id).title=text;aria(id,'aria-label',text)}
function message(s,time=1800){
 clearTimeout(hideTimer);status.textContent=s;if(time)hideTimer=setTimeout(()=>{status.textContent=''},time)
}
const ptr=new Map();
const steps=[
 ['入口取盘',0,6.75,-7.061,0],['自选菜品',9.5,13.9,-4.39,0],['识别结算',19.65,25.43,1.087,0],['入座用餐',30.2,36.6,4.584,-3.524],['识别回收',48.43,55.35,5.772,1.44]
];
photos.push(...[['一层人物鸟瞰','一层 · 就餐动线',2],['一层就餐动线图','一层 · 就餐动线',2]],...steps.map(([n],i)=>[n,'一层 · 环节 0'+(i+1),2]));
photos.push(['风味厅餐前识别','二层 · 风味档口',12],['风味厅餐后回收','二层 · 识别与回收',13]);
let live=null,liveTask=null,liveCam,clockLive=0,playing=!slow,rateLive=1,guide=slow?'plan':'follow',transition=null,currentStep=-1;
let timeStamp=0,frameNum=0,lastUpdate=-1,studentP,miniPins=[];
const clockText=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');
function liveButtons(){
 press('follow',guide==='follow');press('viewPlan',guide==='plan');
 $('#livePlay use').setAttribute('href',playing?'#pause':'#play');tooltip('livePlay',playing?'暂停演示':'播放演示')
}
function updateSteps(){
 let i=4;while(i>0&&clockLive<steps[i][1])i--;
 if(i!==currentStep){
  currentStep=i;
  [...$('#stepsLive').children].forEach((b,j)=>b.setAttribute('aria-current',j===i?'true':'false'));
  miniPins.forEach(b=>b.setAttribute('aria-current',b.step===i?'true':'false'));
  $('#liveLabel').textContent='0'+(i+1)+'  '+steps[i][0]
 }
 if(i===4){
  const state=clockLive<timeline.arrive?'前往识别台':recovery.frame(clockLive).label;
  const title='05  '+state;
  if($('#liveLabel').textContent!==title)$('#liveLabel').textContent=title
 }
 $('#liveTime').textContent=clockText(clockLive)+' / '+clockText(duration);
 const progress=$('#progressLive');progress.value=clockLive;progress.style.setProperty('--played',clockLive/duration*100+'%')
}
function flowWire(){
 steps.forEach(([name,t,goTime,x,y],i)=>{
  const b=document.createElement('button');b.innerHTML='<img alt=""><span><small>0'+(i+1)+'</small>'+name+'</span>';b.title='近看'+name;b.querySelector('img').src=sceneData.thumbs[15+i];b.onclick=()=>jump(i);$('#stepsLive').append(b);
  const pin=document.createElement('button');pin.textContent=i+1;pin.step=i;pin.title=name;pin.setAttribute('aria-label',name);pin.onclick=b.onclick;$('#trackPins').append(pin);miniPins.push(pin)
 });
 btn('livePlay',()=>{playing=!playing;liveButtons();timeStamp=0});
 btn('speedLive',()=>{const a=[.5,1,1.5,2];rateLive=a[(a.indexOf(rateLive)+1)%a.length];$('#speedLive').textContent=rateLive+'×'});
 btn('follow',()=>setGuide('follow'));btn('viewPlan',()=>setGuide('plan'));btn('seeMap',()=>go('photo',13));
 const seek=$('#progressLive');let resume=false;
 seek.onpointerdown=()=>{resume=playing;playing=false;liveButtons()};
 seek.oninput=()=>{clockLive=+seek.value;transition=null;liveFrame(true)};
 seek.onpointercancel=seek.onpointerup=()=>{playing=resume;liveButtons();timeStamp=0};
 liveButtons();updateSteps()
}
function jump(i){
 if(!ready||!live)return;
 clockLive=steps[(i+5)%5][2];timeStamp=0;setGuide('follow',true);liveFrame(true)
}
function setGuide(s,immediate=false){
 if(!ready||mode!=='flow')return;
 guide=s;liveButtons();transition=null;
 if(s!=='free'&&!immediate&&!slow)transition={p:cam.position.clone(),target:control.target.clone(),start:performance.now()};
 liveFrame(true)
}
function fBounds(){
 const h=innerHeight,full=body.classList.contains('clean'),top=full?0:Math.max(0,$('#zoneNav').getBoundingClientRect().bottom)+8;
 const bottom=full?h:$('#journey').getBoundingClientRect().top-7;
 return [top,Math.max(h*.30,bottom-top)]
}
let safeH=1,observerScale=1;
function flowProjection(){
 if(lesson?.active){setCameraBounds();return}
 const w=innerWidth,h=innerHeight,[top,H]=fBounds();
 safeH=H/h;observerScale=Math.max(1,Math.min(1.69,1.05*h/w));
 cam.aspect=w/h;cam.fov=36;cam.setViewOffset(w,h,0,h*.5-top-H*.5,w,h);cam.updateProjectionMatrix();
 if(live&&ready)liveFrame(false)
}
function updateCamera(){
 if(guide==='free'||!studentP)return;
 const t=clockLive,s=v=>(v=clamp(v,0,1),v*v*(3-2*v)),L=(a,b)=>s((t-a)/(b-a)),W=(a,b,c,d)=>L(a,b)*(1-L(c,d));
 const V=(...a)=>new T.Vector3(...a),overview=V(2.10,.81,.08);
 const range=Math.max(17.82/safeH,26.65/cam.aspect)/.65;
 const far=V(.083,.827,.556).normalize().multiplyScalar(range);
 const focus=V(studentP.x,1.025,-studentP.y),offset=V(2.98,4.32,4.49);
 const shots=[
  [W(3.8,6.73,8.72,10.98),[.137,1.095,-.395],[2.95,1.94,2.19]],
  [W(10.64,13.62,18.49,20.8),[-.137,1.032,-.388],[2.72,2.32,1.81]],
  [W(21.42,25.12,29.24,32.5),[.025,1.125,-.389],[2.05,1.64,2.41]],
  [W(32.61,36,47.19,50.39),[.118,1.052,.52],[-2.28,1.393,1.91]],
  [W(52.08,55.4,68.56,70.57),[.065,1.14,-.607],[1.71,1.19,2.25]]
 ];
 for(const [f,[x,h,z],o] of shots){
  focus.x+=x*f;focus.z+=z*f;focus.y+=(h-1.025)*f;
  offset.lerp(V(...o),f)
 }
 const seated=W(36.62,38.73,44.82,46.99);
 focus.lerp(V(studentP.x-.026,1.017,-studentP.y+.363),seated);
 offset.lerp(V(-1.38,.678,1.19),seated);
 const close=W(55.47,56.57,67.97,68.99);
 if(close){
  const belt=L(64,65.38),tip=W(59.5,60.79,63.78,65.18);
  focus.lerp(V(studentP.x,1.126,-studentP.y-.689-.29*L(66.25,68)),close);
  offset.lerp(V(1.28-.37*belt,.8+.12*belt,1.45+.24*belt),close);
  if(tip){
   const pour=W(61.43,62.24,62.97,63.78);
   offset.lerp(V(1.12-.27*pour,.97-.38*pour,.52-.75*pour),tip);
   focus.y-=.088*tip
  }
 }
 offset.multiplyScalar(observerScale*Math.max(1,.738/safeH));
 const f=guide==='plan'?0:W(1.6,5.34,71.6,76.8);
 const aim=overview.lerp(focus,f),pos=far.lerp(offset,f).add(aim);
 if(transition){
  const weight=s((performance.now()-transition.start)/640);
  aim.lerp(transition.target,1-weight);pos.lerp(transition.p,1-weight);if(weight>=1)transition=null
 }
 cam.position.copy(pos);control.target.copy(aim);cam.lookAt(aim);cam.updateMatrixWorld()
}
function livePins(){
 if(lesson?.active){live.ribbon.visible=false;byId('trackPins').hidden=true;return}
 const near=cam.position.distanceTo(control.target)<16,visible=marks&&!near&&mode==='flow';
 live.ribbon.visible=marks&&mode==='flow';
 $('#trackPins').hidden=!visible;
 if(!visible)return;
 const [top,H]=fBounds();
 for(const pin of miniPins){
  const [,,,x,y]=steps[pin.step],pt=new T.Vector3(x,.093,-y).project(cam);
  const u=(1+pt.x)*innerWidth*.5,v=(1-pt.y)*innerHeight*.5;
  pin.hidden=pt.z>1||pt.z<0||v<top||v>top+H||u<9||u>innerWidth-9;
  pin.style.transform='translate('+u+'px,'+v+'px) translate(-50%,-50%)'
 }
}
function liveFrame(render=true){
 if(lesson?.active)return;
 if(!live||!ready||mode!=='flow')return;
 studentP=live.update(clockLive,marks);hardware?.follow(clockLive);updateSteps();updateCamera();if(render)draw()
}
function liveLoop(stamp){
 frameNum=0;
 if(!ready||!live||!(mode==='flow'||mode==='model'&&index===2))return;
 if(mode==='flow'&&lesson?.active){
  if(!document.hidden&&!body.classList.contains('opening')&&stamp-frameAt>=(innerWidth<700?31:22)){
   frameAt=stamp;lessonStep(stamp)
  }
  frameNum=requestAnimationFrame(liveLoop);return
 }
 if(!hardware&&lesson)hardware=lesson.rig(T,building,live,recovery);
 if(hardware)hardware.idle(stamp);
 const delta=timeStamp?Math.min(.125,(stamp-timeStamp)/1000):0;timeStamp=stamp;
 if(!document.hidden&&!body.classList.contains('opening')&&((mode==='model'||playing)||transition)){
  if(mode==='flow'){
   if(playing)clockLive=(clockLive+delta*rateLive)%duration;
   liveFrame()
  }else{
   lastUpdate=(Math.max(0,lastUpdate)+delta)%duration;live.update(lastUpdate,false);hardware?.follow(lastUpdate);draw()
  }
 }
 frameNum=requestAnimationFrame(liveLoop)
}
function startLive(){
 if(frameNum)cancelAnimationFrame(frameNum);timeStamp=0;frameNum=requestAnimationFrame(liveLoop)
}
function bindLive(){
 building.display(2,8,false);
 cam=liveCam??=new T.PerspectiveCamera(36,1,.045,265);
 control=new OrbitControls(cam,renderer.domElement);
 control.maxPolarAngle=1.485;control.minPolarAngle=.007;control.minDistance=1.13;control.maxDistance=147;
 control.addEventListener('start',()=>{dragging=true;if(lesson?.active)handCamera=true;else setGuide('free')});
 control.addEventListener('end',()=>{dragging=false;schedule()});control.addEventListener('change',schedule);
 if(guide==='free')guide='plan';liveButtons();transition=null
}


const narrow=()=>innerWidth<801;

function press(id,yes){aria(id,'aria-pressed',!!yes)}
function railBuild(){
 rail.replaceChildren();
 sets[mode].forEach((a,i)=>{
   const b=document.createElement('button');b.setAttribute('aria-label','查看'+a[0]);
   if(mode==='model'){b.innerHTML=icon(a[2])+a[0]}
   else{
    const pic=document.createElement('img');pic.alt='';pic.draggable=false;
    pic.src=sceneData.thumbs[mode==='photo'?i+1:a[6]];b.append(pic);
    const s=document.createElement('span');s.textContent=a[0];b.append(s)
   }
   b.onclick=()=>go(mode,i);rail.append(b)
 });
 rail.scrollLeft=0
}
function centerRail(animate=true){
 const item=rail.children[index];
 if(!item||strip.hidden||mode==='model')return;
 const mid=item.getBoundingClientRect().left-rail.getBoundingClientRect().left+rail.scrollLeft+item.offsetWidth/2-rail.clientWidth/2;
 rail.scrollTo({left:mid,behavior:animate&&!slow?'smooth':'instant'})
}
function label(resetRail=false){
 const model=mode==='model',pano=mode==='pano',photo=mode==='photo',list=sets[mode];
 const pale=mode==='flow'||model&&index>0;
 body.classList.toggle('soft',pale);
 root.dataset.view=mode;root.dataset.paper=photo&&(index===12||index===13)?'true':'false';
 const [name,area]=list[index];
 $('h1').textContent=name;$('#area').textContent=area;$('#idx').textContent=String(index+1).padStart(2,'0');$('#cnt').textContent=String(list.length).padStart(2,'0');
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
 show('is360',pano);show('tools',!failed);show('mark',!photo);show('auto',!photo&&!flat);show('settings',model);
 show('flat',index!==4);show('lift',index<=1);show('gap',index===4);
 show('toPano',photo&&!failed);show('help',!narrow()&&(!photo||failed));
 $('#help').innerHTML=failed?'当前显示效果图':(icon('hand')+(pano?'拖动环视':flat?'拖动平移':'拖动旋转')+'<i></i>'+icon('mouse')+'滚轮缩放');
 press('lift',roof);press('flat',flat);press('mark',marks);
 tooltip('mark',marks?'隐藏热点':'显示热点');
 $('#flat span').textContent=flat?'返回斜视':'俯视平面';$('#lift span').textContent=roof?'显示屋顶':'隐藏屋顶';
 if(mode==='flow'){tooltip('mark',marks?'隐藏线路':'显示线路');markLesson();return}
 if(photo)$('#toPano').innerHTML=index>=12?icon('routepin')+'动态演示':icon('globe')+'进入全景';
 if(resetRail||!rail.childElementCount)railBuild();
 [...rail.children].forEach((b,i)=>b.setAttribute('aria-current',i===index?'true':'false'));
 requestAnimationFrame(()=>centerRail(!resetRail));
}
function clearAuto(){
 spin=false;press('auto',false);tooltip('auto','自动旋转');$('#auto use').setAttribute('href','#orbitauto')
}
function tick(ts){
 if(!spin||!ready||body.classList.contains('opening')||document.hidden){clearAuto();return}
 const delta=Math.min((ts-ptime)/1000,.14);ptime=ts;
 if(mode==='pano'){yaw+=delta*6;draw()}
 if(mode==='model'){
  const y=control.target;cam.position.sub(y).applyAxisAngle(new T.Vector3(0,1,0),delta*.145).add(y);control.update()
 }
 if(spin)requestAnimationFrame(tick)
}
function setSpin(){
 if(spin||!ready)return clearAuto();
 spin=true;press('auto',true);tooltip('auto','暂停旋转');$('#auto use').setAttribute('href','#pause');ptime=performance.now();requestAnimationFrame(tick)
}
function dim(showIt){
 curtain.style.transition=showIt?'opacity .15s':'opacity .33s';curtain.style.opacity=showIt?'.44':'0'
}
function clean(yes){
 if(lesson?.active&&yes)return;
 body.classList.toggle('clean',yes);show('bringBack',yes);
 if(ready)resize(false)
}
function fold(){
 const v=!strip.hidden;strip.hidden=v;body.classList.toggle('fold',v);
 aria('collapse','aria-expanded',!v);tooltip('collapse',v?'展开场景栏':'收起场景栏');
 if(!v)centerRail(false);
 resize(false)
}
const spots=[
 [0,1.9,-15.5,9.7],[1,-6.1,-7.39,1.4],[2,-4.5,-2.8,1.1],[3,-4.38,1.73,1.24],[4,1.096,1.79,1.37],
 [5,-1.95,-4.4,1.08],[6,5.772,2.39,1.54],[7,-2.3,5.32,1.83],[8,11.57,-3.26,2.7],[9,-2.1,-1.55,5.42],[10,.64,5.19,5.82],[11,4.59,-8.86,5.2],
 [12,-2.77,4.12,5.79],[13,6.795,5.33,5.71]
];
const links=[
 [1,11,8],[2,11,8],[3,4,6,5,8,1],[4,7,5,2],[6,3,7,5,8],[6,2,4,1,8],[8,4,5,7],[3,4,6],[9,6,2],[12,13,10,11,8],[12,13,9,11,8],[9,10,1,13],[13,9,10,8],[12,9,10,8]
],modelLinks=[[1,11,8],[2,9,8],[4,6,2,7,3,5,8],[12,13,9,10,11,8],[12,13,4,6,2,9,8]];
function makePins(){
 pins.replaceChildren();targets=[];
 if(!T||mode==='photo'||mode==='flow')return;
 const isPano=mode==='pano';
 const eye=isPano?locations[tours[index][2]]:null;
 if(isPano&&[3,4,6,9,12,13].includes(index)){
   const [label,which,x,y,z]={
    3:['菜品特写',5,-5.22,1.884,1.01],4:['餐前识别特写',6,2.89,1.91,1.16],
    6:['投放口特写',4,6.484,2.37,.68],9:['临窗餐位',9,-2.94,-4.9,5.18],
    12:['风味识别台特写',19,-2.18,4.35,5.23],13:['回收台特写',20,7.5,5.34,4.8]}[index];
   const el=document.createElement('button');
   el.innerHTML='<span>'+label+'</span>'+icon('pic')+'<i></i>';el.className='glass still';el.onclick=()=>go('photo',which);
   el.setAttribute('aria-label','查看'+label);pins.append(el);
   const point=new T.Vector3(x,z,-y).sub(new T.Vector3(eye[0],eye[2],-eye[1])).normalize().multiplyScalar(5);
   targets.push({el,point})
 }
 // A panorama and a floor marker open the same station on the same floor.
 const zone={4:'intake',6:'return',12:'intake2',13:'return2'}[index];
 if(isPano&&lesson&&zone){
  const [,x,y,z]=spots[index];
  const height=({4:1.42,6:1.476,12:5.48,13:5.981})[index];
  const point=new T.Vector3(x,height,-y).sub(new T.Vector3(eye[0],eye[2],-eye[1])).normalize().multiplyScalar(5);
  const el=document.createElement('button');
  const title=zone.startsWith('intake')?'体验餐前识别':'体验餐后识别';
  el.className='glass actionSpot';el.setAttribute('aria-label',title);
  el.innerHTML='<span>'+title+'</span>'+icon('bolt')+'<i></i>';
  el.onclick=()=>openLesson(zone);pins.append(el);targets.push({el,point})
 }
 for(const j of (isPano?links:modelLinks)[index]){
  let [,x,y,z]=spots[j],title=tours[j][0];
  if(isPano&&index===0&&j===8)continue;
  if(!isPano&&index===2&&j===2){x=-7.06;y=-5.6;z=1.28}

  if(j===1&&index===0){y=-10.35;x=-5.16;z=.24}
  if(isPano&&index===1&&j===11){x=4.3;y=-8.7;z=5.3}
  if(isPano&&index===4&&j===6){x=5.7;y=2.67;z=1.61}
  if(!isPano&&index===1&&j===2){x=-5.55;y=-8;z=.15}
  if(isPano&&index===1&&j===2){title='进入一层';x=-7.42;y=-7.15;z=1.38}
  if(isPano&&index===2&&j===8)continue;
  if(isPano&&j===8&&index!==1){x=9.4;y=.19;z=1.25}
  if(isPano&&index===8&&j===9){x=12.69;y=-5.21;z=2.74;title='上二层'}
  if(isPano&&index===7&&j===3){x=-3.17;y=2.58;z=1.54}
  if(isPano&&index===11&&j===1){x=-4.8;y=-14;z=.2}
  if(!isPano&&index===1&&j===9){x=-.57;y=-7.7;z=5.55}

  if(!isPano&&index===4&&[9,12,13].includes(j)){z+=gap;y+=gap*.36}
  const point=new T.Vector3(x,z,-y);
  if(eye)point.sub(new T.Vector3(eye[0],eye[2],-eye[1])).normalize().multiplyScalar(5);
  const el=document.createElement('button');
  el.innerHTML='<span>'+title+'</span>'+icon('bolt')+'<i></i>';el.className='glass';el.onclick=()=>go('pano',j);el.setAttribute('aria-label',title==='进入一层'||title==='上二层'?title:'前往'+title);
  const sensorPick={
    2:['gate','welcome','迎宾终端'],4:['intake','intake','餐前识别'],6:['recycle','return','餐后识别'],
    7:['kitchen','kitchen','后厨终端'],12:['intake','intake2','风味厅餐前识别'],13:['recycle','return2','风味厅餐后回收']
  }[j];
  if(sensorPick&&!isPano&&[1,2,3,4].includes(index)){
    const [node,area,name]=sensorPick;
    el.dataset.node=node;el.querySelector('span').textContent=name;
    el.setAttribute('aria-label','查看'+name);el.onclick=()=>window.focusZone(area)
  }
  pins.append(el);targets.push({el,point,targetId:j})
 }
}
let bounds={top:0,bot:0,right:0};
function safeBounds(){
 const h=innerHeight;bounds={
 top:Math.max($('#switcher').getBoundingClientRect().bottom,$('#zoneNav').getBoundingClientRect().bottom,mode==='model'?$('#settings').getBoundingClientRect().bottom:0)+5,
 bot:$('#row').getBoundingClientRect().top-6||h,
 right:body.classList.contains('soft')&&innerWidth<=780&&innerHeight>550?innerWidth-9:$('#tools').getBoundingClientRect().left-12
 }
}
function project(){
 if(mode==='flow'){pins.hidden=true;if(ready)livePins();return}
 pins.hidden=!marks||mode==='photo'||!ready;
 if(pins.hidden||body.classList.contains('clean'))return;
 const used=[],W=innerWidth,H=innerHeight;
 for(let {el,point,targetId} of targets){
  if(mode==='model'&&index<2&&!flat){
    const backward=cam.position.z-control.target.z;
    const side=cam.position.x-control.target.x;
    if((targetId===8 ? backward<0&&side<0 : backward<=0)){
     el.hidden=true;continue
    }
  }
  const v=point.clone().project(cam),x=.5*(v.x+1)*W,y=.5*(1-v.y)*H;
  const a=(el.querySelector('span').textContent.length*(W<=680?12:14)+(W<=680?36:52))/2;
  const b=innerWidth<740?52:66;
  const outside=v.z>1||v.z< -1||x<17||x>bounds.right||y<bounds.top+17||y>bounds.bot-9;
  const pair=mode==='model'&&[4,6,12,13].includes(targetId);
  const dock=pair?([4,12].includes(targetId)?-1:1):0;
  const center=x+dock*a*.62;
  el.style.setProperty('--station-shift',dock*31+'%');
  const close=used.some(p=>Math.abs(p.x-center)<p.a+a&&Math.abs(p.y-y)<b+5);
  const compact=close||center<a+4||center>bounds.right-a||y<bounds.top+b;
  const hasSpace=used.every(p=>Math.abs(p.x-x)>p.h+15||Math.abs(y-p.y)>(y>p.y?28:p.b+10));
  el.hidden=outside||(compact&&!hasSpace);
  el.classList.toggle('compact',compact);
  if(!el.hidden){el.style.left=x+'px';el.style.top=y+'px';used.push({x:compact?x:center,y,a:compact?19:a,h:compact?14:a,b:compact?12:b})}
 }
}
function orient(){
 const x=yaw*rad,y=pitch*rad;
 ac.lookAt(Math.sin(x)*Math.cos(y),Math.sin(y),-Math.cos(x)*Math.cos(y));
 ac.updateProjectionMatrix()
}
function ratio(){
 if(mode==='flow'||mode==='model'&&index===2)return Math.min(devicePixelRatio||1,1.55,Math.sqrt(2900000/(innerWidth*innerHeight)));
 return Math.min(devicePixelRatio||1,mode==='model'?(index===0?1.25:1.6):2.2,Math.sqrt((mode==='model'?3700000:6200000)/(innerWidth*innerHeight)))
}
function draw(){
 if(!ready||!renderer||mode==='photo')return;
 if(mode==='pano'){orient();renderer.render(room,ac)}
 else {
  if(live)live.exterior(mode==='flow'&&cam.position.distanceTo(control.target)<9.4&&cam.position.x>-8.94&&cam.position.x<8.91&&cam.position.z<7.4&&cam.position.z>-6.9);
  renderer.render(building.world,cam)
 }
 project()
}
function schedule(){if(request||!ready)return;request=requestAnimationFrame(()=>{request=0;draw()})}
function baseFov(){
 const natural=tours[index][5],aspect=innerWidth/innerHeight;
 return clamp(2*Math.atan(Math.tan(natural*rad/2)*Math.min(index<2?2.15:1.35,Math.max(1,1.53/aspect)))/rad,30,91)
}
function projection(){
 if(mode==='flow')return flowProjection();
 const w=innerWidth,h=innerHeight,a=w/h;
 if(mode==='pano'){ac.aspect=a;ac.updateProjectionMatrix();return}
 if(mode==='photo')return;
 if(cam===bc){
  bc.aspect=a;
  bc.fov=clamp(2*Math.atan(.343*Math.max(1,1.52/a))/rad,34,76);bc.updateProjectionMatrix();return
 }
 const H=body.classList.contains('clean')?h:Math.max(h*.34,bounds.bot-bounds.top);
 const padTop=body.classList.contains('clean')?0:bounds.top;
 const [high,wide]=index===4?[24+gap*.76,30.5]:index===1?[flat?24.6:21.2,38]:index===0?[43,60]:index===2?[flat?15.6:18.1,29.3]:[flat?18.8:21.4,29.4];
 const hh=.5*Math.max(high*h/H,wide/a),dy=clamp((padTop*2+H)/h-1,-.16,.16);
 oc.left=-hh*a;oc.right=hh*a;oc.top=hh*(1+dy);oc.bottom=-hh*(1-dy);oc.updateProjectionMatrix()
}
function resize(updateRail=true){
 if(!ready)return;
 if(updateRail){show('help',!narrow()&&(mode!=='photo'||failed));centerRail(false)}
 if(mode==='photo'){photoMove();return}
 safeBounds();const r=ratio();
 if(r!==viewportRatio){renderer.setPixelRatio(r);viewportRatio=r}
 if(renderer.domElement.width!==Math.floor(innerWidth*r)||renderer.domElement.height!==Math.floor(innerHeight*r))renderer.setSize(innerWidth,innerHeight);
 if(mode==='pano'&&updateRail)ac.fov=baseFov();
 projection();draw()
}
function home(){
 clearAuto();
 if(lesson?.active&&!failed){handCamera=false;lessonStep(performance.now());return}
 if(!ready)return;
 if(mode==='flow'){setGuide('plan');return}
 if(mode==='photo'){crop=1;px=py=0;photoMove();return}
 if(mode==='pano'){
  yaw=tours[index][3];pitch=tours[index][4];ac.fov=baseFov()
 }else{
  const [x,y,z,dx,dy,dz]=[
    [2.25,3.36,1.4,16.6,21.85,36.4],[2.25,3.49,1.6,-17.1,16.2,34.4],
    [2.25,1.15,.01,4.6,31,31.2],[2.25,5.14,1.23,4.2,31,32.5],
    [2.25,3.64+gap*.50,.8-gap*.18,10.3,23.5,44.7]
  ][index];
  const dest=control.target.set(x,y,z);
  const scale=cam===bc?Math.max(1,.55*innerHeight/innerWidth):1;
  cam.position.copy(dest).add(flat?new T.Vector3(0,60,.0001):new T.Vector3(dx,dy,dz).multiplyScalar(scale));
  cam.zoom=1;cam.updateProjectionMatrix();control.update()
 }
 draw()
}
function bindModel(){
 if(control)control.dispose();
 cam=index===0&&!flat?bc:oc;
 control=new OrbitControls(cam,renderer.domElement);
 control.enableRotate=!flat;
 control.maxPolarAngle=index===0?1.185:1.53;
 control.minPolarAngle=flat?0:.01;
 control.minZoom=index===0?.43:.59;control.maxZoom=12;
 control.minDistance=12;control.maxDistance=122;
 if(flat){control.mouseButtons.LEFT=T.MOUSE.PAN;control.touches.ONE=T.TOUCH.PAN}
 control.addEventListener('change',schedule);
 control.addEventListener('start',()=>{dragging=true;clearAuto()});
 control.addEventListener('end',()=>{dragging=false;schedule()});
 building.display(index,gap,roof)
}
function photoMove(){
 const image=$('#shot');
 const a=image.naturalWidth/image.naturalHeight||1.6,w=innerWidth,h=innerHeight;
 if(root.dataset.paper==='true'&&!body.classList.contains('clean')){
  const top=Math.max(0,$('#switcher').getBoundingClientRect().bottom)+15,bot=$('#row').getBoundingClientRect().top-10;
  const available=Math.max(.35*h,bot-top),k=Math.min(available/h,(w-28)/w);
  const wid=Math.min(w,h*a)*crop,hei=Math.min(w/a,h)*crop;
  const f=Math.min(1,available/Math.min(w/a,h),(w-28)/Math.min(w,h*a));
  const dx=Math.max(0,(wid*f-w+45)*.5),dy=Math.max(0,(hei*f-available)*.5);
  px=clamp(px,-dx,dx);py=clamp(py,-dy,dy);
  image.style.transform='translate('+px+'px,'+(py+top+available*.5-h*.5)+'px) scale('+crop*f+')';return
 }
 const limx=Math.max(0,(Math.min(w,h*a)*crop-w)/2),limy=Math.max(0,(Math.min(w/a,h)*crop-h)/2);
 px=clamp(px,-limx,limx);py=clamp(py,-limy,limy);
 image.style.transform='translate('+px+'px,'+py+'px) scale('+crop+')';
 $('#photos').style.cursor=crop>1?'grab':'zoom-in'
}
function zoom(fac){
 if(!ready)return;
 clearAuto();
 if(lesson?.active)handCamera=true;else if(mode==='flow')setGuide('free');
 if(mode==='photo'){crop=clamp(crop*fac,1,6);photoMove();return}
 if(mode==='pano')ac.fov=clamp(ac.fov/fac,17,104);
 else if(cam===oc){cam.zoom=clamp(cam.zoom*fac,control.minZoom,control.maxZoom);cam.updateProjectionMatrix()}
 else{
   const delta=cam.position.clone().sub(control.target);
   cam.position.copy(control.target).add(delta.setLength(clamp(delta.length()/fac,control.minDistance,control.maxDistance)));
   control.update()
 }
 schedule()
}
function panic(){
 if(lesson?.active){lesson.fallback(sceneData);leaveLesson()}
 if(failed)return;
 failed=true;clearAuto();
 for(const b of document.querySelectorAll('[data-mode]'))if(b.dataset.mode!=='photo')b.hidden=true;
 $('#switcher').hidden=true;
 if(control){control.dispose();control=null}
 go('photo',13);if(lesson)openLesson();setTimeout(()=>message('此浏览器未启用 WebGL，已切换为效果图集',5500),250)
}
async function go(next,i=last[next],resetState=true){
 if(lesson?.active&&!enteringLesson)leaveLesson();
 if(activeZone&&!enteringZone)setActiveZone('');
 if(failed&&next!=='photo')return;
 if(next==='model'&&modelError)return;
 if(ready&&next===mode&&i===index&&resetState){home();return}
 const before=mode,first=seq===0,id=++seq;
 const changed=next!==mode;
 clearAuto();ptr.clear();ready=false;
 if(control){control.dispose();control=null}
 if(resetState){flat=false;roof=false}
 mode=next;index=i;last[mode]=index;
 pins.hidden=true;message('');label(first||changed);if(!first)dim(true);
 const timer=setTimeout(()=>{if(!ready&&seq===id)message(mode==='model'?'正在准备三维模型…':'正在载入…',0)},230);
 try{
  if(mode==='photo'){
   const url=sceneData.photos[index],pic=$('#shot');pic.src=url;pic.alt=photos[index][0];$('#backdrop').style.backgroundImage='url("'+url+'")';
   await pic.decode().catch(()=>{});
  }else if(mode==='pano'){
   const key=tours[index][2];
   if(key!==textureKey){
     const loader=new T.TextureLoader();
     const [pic,patch]=await Promise.all([loader.loadAsync(sceneData.pano[key]),sceneData.extra[key]?loader.loadAsync(sceneData.extra[key]):null]);
     if(id!==seq){pic.dispose();patch?.dispose();return}
     pic.colorSpace=T.SRGBColorSpace;
     pic.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
     pic.generateMipmaps=false;pic.minFilter=T.LinearFilter;
     sphere.material.map?.dispose();sphere.material.map=pic;sphere.material.needsUpdate=true;textureKey=key;
     if(detail){room.remove(detail);detail.material.map.dispose();detail.material.dispose();detail.geometry.dispose();detail=null}
     if(patch){
       patch.colorSpace=T.SRGBColorSpace;
       const [a,b,fov]=sceneData.aims[key],vw=2*Math.tan(fov*.5*rad);
       const mat=new T.MeshBasicMaterial({map:patch,transparent:true,depthWrite:false});
       mat.onBeforeCompile=sh=>{
        sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n vec2 sides=min(vMapUv,vec2(1.)-vMapUv);diffuseColor.a*=smoothstep(.005,.075,min(sides.x,sides.y));')
       };
       detail=new T.Mesh(new T.PlaneGeometry(vw,vw*2/3),mat);
       detail.rotation.set(b*rad,-a*rad,0,'YXZ');
       detail.position.set(0,0,-1).applyQuaternion(detail.quaternion);
       room.add(detail)
     }
   }
   renderer.toneMapping=T.NoToneMapping;renderer.shadowMap.enabled=false;cam=ac;
  }else{
    building=await(task??=loadBuilding(renderer));if(id!==seq)return;
    if(mode==='flow'||index===2){live=await(liveTask??=animateCanteen(building));if(id!==seq)return}
    if(mode==='flow')bindLive();else {if(live)live.ribbon.visible=false;bindModel()}
  }
  if(id!==seq)return;
  show('photos',mode==='photo');show('stage',mode!=='photo');
  ready=true;makePins();safeBounds();projection();
  if(mode!=='flow')home();
  resize();message('');dim(false);if(mode==='flow'||mode==='model'&&index===2)startLive()
 }catch(e){
   if(id!==seq)return;
   console.warn('View initialization:',String(e).slice(0,100),e.stack?.slice(0,460));dim(false);
   if(mode==='flow'){if(lesson){panic();return}await go('photo',13);message('无法启动三维演示，已打开一层动线图',4200);return}
   if(mode==='model'){
     modelError=true;$('[data-mode=model]').hidden=true;await go('pano');
     message('此浏览器无法打开三维模型，已切换到全景漫游',4400)
   }else if(!failed)panic()
 }finally{clearTimeout(timer)}
}
function change(n){if(mode==='flow')return jump(currentStep+n);const len=sets[mode].length;go(mode,(index+n+len)%len)}
function wire(){
 flowWire();
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>go(b.dataset.mode));
 btn('plus',()=>zoom(1.24));btn('minus',()=>zoom(1/1.24));btn('auto',setSpin);
 btn('reset',home);btn('mark',()=>{marks=!marks;label();if(mode==='flow')draw();else project()});
 btn('flat',()=>{flat=!flat;go('model',index,false)});
 btn('lift',()=>{if(!ready)return;roof=!roof;label();building.display(index,gap,roof);draw()});
 btn('prev',()=>change(-1));btn('next',()=>change(1));
 btn('collapse',fold);btn('bringBack',()=>clean(false));
 btn('toPano',async()=>{if(index<12)return go('pano',photos[index][2]);const id=index;await go('flow',0);if(id>=14)jump(id-14);else setGuide('plan',true)});
 $('#gaprange').oninput=e=>{
  const dif=+e.target.value-gap;gap=+e.target.value;if(!ready||mode!=='model'||index!==4)return;
  control.target.y+=dif*.5;cam.position.y+=dif*.5;control.target.z-=dif*.18;cam.position.z-=dif*.18;
  building.display(4,gap,false);makePins();projection();schedule()
 };
 rail.addEventListener('wheel',e=>{
  if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){rail.scrollBy({left:e.deltaY});e.preventDefault()}
 },{passive:false});
 let clickPos=null,hadZoom=false;
 const cursor=e=>[e.clientX,e.clientY];
 for(const el of [stage,$('#photos')]){
  el.addEventListener('pointerdown',e=>{
   if(!ready||e.button!==0)return;
   if(mode==='model'||mode==='flow'){clickPos=cursor(e);return}
   clearAuto();el.setPointerCapture(e.pointerId);ptr.set(e.pointerId,cursor(e));
   if(ptr.size===1){clickPos=cursor(e);hadZoom=false}else hadZoom=true
  });
  el.addEventListener('pointermove',e=>{
   if(!ready||!ptr.has(e.pointerId))return;
   const [x,y]=ptr.get(e.pointerId),[a,b]=cursor(e),dx=a-x,dy=b-y;
   if(ptr.size===1){
    if(mode==='pano'){
      const s=2*Math.tan(ac.fov*.5*rad)/innerHeight/rad;
      yaw-=dx*s;pitch=clamp(pitch+dy*s,-85,85);schedule()
    }else if(mode==='photo'){px+=dx;py+=dy;photoMove()}
   }else{
    const [u,v]=[...ptr].find(([id])=>id!==e.pointerId)[1];zoom(Math.hypot(u-a,v-b)/Math.max(1,Math.hypot(u-x,v-y)))
   }
   ptr.set(e.pointerId,[a,b])
  });
  el.addEventListener('pointerup',e=>{
   if(clickPos&&!hadZoom&&e.button===0&&Math.hypot(clickPos[0]-e.clientX,clickPos[1]-e.clientY)<4){
    if(mode==='photo'&&!body.classList.contains('clean'))clean(true);
    else if(body.classList.contains('clean'))clean(false)
   }
   clickPos=null;ptr.delete(e.pointerId)
  });
  for(const ev of ['pointercancel','lostpointercapture'])el.addEventListener(ev,e=>ptr.delete(e.pointerId));
  el.addEventListener('dblclick',e=>{if(mode!=='photo')clean(!body.classList.contains('clean'))});
  el.addEventListener('wheel',e=>{
   if(mode==='model'||mode==='flow')return;
   e.preventDefault();zoom(Math.exp(-e.deltaY*(e.ctrlKey?.009:.0016)))
  },{passive:false})
 }
 addEventListener('resize',()=>resize());
 addEventListener('keydown',e=>{
   if(body.classList.contains('opening')||e.altKey||e.metaKey||e.ctrlKey||e.target.closest?.('input,select,textarea,dialog'))return;
   if(lesson?.active){
    if(e.key==='Home'||e.key.toLowerCase()==='r')home();
    if(e.key==='+'||e.key==='=')zoom(1.23);
    if(e.key==='-')zoom(1/1.23);
    return
   }
   if(mode==='flow'&&e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('#livePlay').click();return}
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();change(e.key==='ArrowLeft'?-1:1)}
   if(e.key==='Home'||e.key.toLowerCase()==='r')home();
   if(e.key==='+'||e.key==='=')zoom(1.23);
   if(e.key==='-')zoom(1/1.23);
   if(e.key==='Escape')clean(false);
   if(e.key.toLowerCase()==='h')clean(!body.classList.contains('clean'));
   if(e.key.toLowerCase()==='m'&&mode!=='photo')$('#mark').click()
 });
 addEventListener('tourstart',()=>{if(failed)$('#switcher').hidden=true;label();resize()});
 addEventListener('tourpause',()=>{clearAuto();if(lesson?.active){leaveLesson();addEventListener('tourstart',()=>openLesson(),{once:true})}})
}
function init(){
 wire();
 if(!T)return panic();
 try{
  renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0x000000,0);stage.append(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();panic()});
  ac=new T.PerspectiveCamera(60,1,.01,20);oc=new T.OrthographicCamera(-1,1,1,-1,.03,265);bc=new T.PerspectiveCamera(44,1,.15,580);
  room=new T.Scene();sphere=new T.Mesh(new T.SphereGeometry(10,144,88).scale(-1,1,1),new T.MeshBasicMaterial());
  sphere.rotation.y=-Math.PI/2;room.add(sphere)
 }catch(e){panic();return}
 go('flow',0)
}
async function loadBuilding(renderer){
 const input=read64('mesh64');
 const data=await new Response(new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const size=new DataView(data).getUint32(0,true),start=4+size;
 const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,size)));
 const tex={},mat={},layers={},world=new T.Scene();
 const build=new T.Group();world.add(build);
 await Promise.all(Object.entries(meta.tex).map(async([id,[p,len,jpeg]])=>{
   const url=URL.createObjectURL(new Blob([new Uint8Array(data,start+p,len)],{type:jpeg?'image/jpeg':'image/png'}));
   try{
    const m=await new T.TextureLoader().loadAsync(url);
    m.flipY=false;m.colorSpace=T.SRGBColorSpace;m.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    m.wrapS=m.wrapT=T.RepeatWrapping;tex[id]=m
   }finally{URL.revokeObjectURL(url)}
 }));
 const double=T.DoubleSide;
 for(const [id,[rgba,r,m,t,em,name]] of Object.entries(meta.mat)){
  const a=rgba[3],map=tex[t]||null;
  const surface=mat[id]=new T.MeshStandardMaterial({name,side:double,map,color:new T.Color().fromArray(rgba),metalness:m,roughness:r,transparent:a<1,depthWrite:a>.98,opacity:name.includes('幕墙')?.225:a});
  if(em){surface.emissive.fromArray(em);surface.emissiveIntensity=map?.5:.72;surface.emissiveMap=map}
  if(name.includes('草坪'))surface.color.setRGB(.47,.75,.35);
  surface.forceSinglePass=true
 }
 for(const [s,r,m] of [['steel',.34,.74],['wall',.72,0],['soft',.345,.09],['leaf',.9,0]]){
  mat[s]=s==='leaf'?new T.MeshLambertMaterial({vertexColors:true,side:double}):new T.MeshStandardMaterial({side:double,vertexColors:true,roughness:r,metalness:m})
 }
 const q=new T.Quaternion(),p=new T.Vector3(),v=new T.Vector3(),matrix=new T.Matrix4();
 let then=performance.now(),keyIndex=0;const objs={};
 for(const {nodes,t,runs} of meta.groups){const key=sceneData.keys[keyIndex++];
   if(!layers[t]){layers[t]=new T.Group();layers[t].name=t;build.add(layers[t])}
   const N=nodes.length;
   for(const [id,n,count,vo,no,fo,uo,co,min,step] of runs){
     const geom=new T.BufferGeometry(),pos=new Float32Array(n*3),raw=new Uint16Array(data,start+vo,n*3);
     for(let j=0;j<pos.length;j+=3){
       pos[j]=min[0]+raw[j]*step[0];pos[j+1]=min[1]+raw[j+1]*step[1];pos[j+2]=min[2]+raw[j+2]*step[2]
     }
     geom.setAttribute('position',new T.BufferAttribute(pos,3));
     geom.setAttribute('normal',new T.BufferAttribute(new Int8Array(data,start+no,n*3),3,true));
     geom.setIndex(new T.BufferAttribute(n>65535?new Uint32Array(data,start+fo,count):new Uint16Array(data,start+fo,count),1));
     if(uo>=0)geom.setAttribute('uv',new T.Float16BufferAttribute(new Uint16Array(data,start+uo,n*2),2));
     if(co>=0){
       const rgb=new Uint8Array(data,start+co,n*3),c=new Float32Array(n*3);
       for(let j=0;j<c.length;j++)c[j]=rgb[j]*rgb[j]/65025;
       geom.setAttribute('color',new T.BufferAttribute(c,3))
     }
     geom.computeBoundingSphere();
     const ob=N>1?new T.InstancedMesh(geom,mat[id],N):new T.Mesh(geom,mat[id]);
     if(N>1){
       nodes.forEach((a,i)=>ob.setMatrixAt(i,matrix.compose(p.fromArray(a),q.fromArray(a,3),v.fromArray(a,7))));
       ob.computeBoundingSphere()
     }else{
       const a=nodes[0];ob.position.fromArray(a);ob.quaternion.fromArray(a,3);ob.scale.fromArray(a,7)
     }
     ob.castShadow=ob.receiveShadow=!mat[id].transparent;
     (objs[key]??=[]).push(ob);ob.matrixAutoUpdate=false;ob.updateMatrix();layers[t].add(ob)
   }
   if(performance.now()-then>36){await new Promise(r=>setTimeout(r,0));then=performance.now()}
 }
 const env=new T.PMREMGenerator(renderer),studio=new RoomEnvironment();
 world.environment=env.fromScene(studio,.032).texture;world.environmentIntensity=.49;studio.dispose();env.dispose();
 const fill=new T.HemisphereLight(0xfffaff,0xffecd5,.89);world.add(fill);
 const sun=new T.DirectionalLight(0xffefd5,2.43);
 sun.position.set(28,51,31);sun.castShadow=true;
 const shadow=sun.shadow;shadow.mapSize.setScalar(innerWidth<800?1536:2048);
 shadow.bias=-.00015;shadow.normalBias=.014;shadow.radius=3;
 world.add(sun);world.add(sun.target);
 const ground=new T.Mesh(new T.PlaneGeometry(250,250),new T.ShadowMaterial({color:0x25342b,opacity:.123}));
 ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;world.add(ground);
 let active='';
 function display(mode,gap,roof){
   const campus=mode===0,full=mode<2,one=mode===2,two=mode===3,split=mode===4;
   Object.entries(layers).forEach(([s,l])=>{
    l.visible=full?(!['place','green'].includes(s)||campus)&&(s!=='roof'||!roof):s==='steps'||(s==='low'&&!two)||(s==='high'&&!one);
    l.position.set(0,0,0);
    if(split&&s==='high')l.position.set(0,gap,-gap*.36)
   });
   ground.visible=!campus&&!two&&!split;ground.position.y=-.31;
   const radius=campus?52:full?22:19;
   Object.assign(shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:.15,far:148});shadow.camera.updateProjectionMatrix();
   shadow.bias=campus?-.00019:-.00009;
   fill.intensity=campus?.87:.59;world.environmentIntensity=campus?.45:.61;
   sun.intensity=campus?2.85:2.05;sun.position.set(campus?32:15,48,campus?27:24);
   world.fog=campus?new T.Fog(0xd2e1e6,85,205):null;
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=one;renderer.shadowMap.needsUpdate=true;
   renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=campus?.85:.85;
   active=mode
 }
 return {world,display,layers,objs}
}
async function animateCanteen(building){
 const {layers,objs}=building,group=new T.Group();group.rotation.x=-Math.PI/2;layers.low.add(group);
 const data=await new Response(new Blob([read64('cast64')]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const size=new DataView(data).getUint32(0,true),start=size+4,meta=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,size)));
 const {sin,cos,sqrt,PI,abs,max,min,atan2}=Math,tau=2*PI,vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),V=a=>vec(...a),q=()=>new T.Quaternion(),sub=(a,b)=>a.clone().sub(b);
 const rotate=(x=0,y=0,z=0)=>q().setFromEuler(new T.Euler(x,y,z,'ZXY')),unit=(a,b)=>q().setFromUnitVectors(a.clone().normalize(),b.clone().normalize());
 const mix=(a,b,f)=>a+(b-a)*f,sat=v=>clamp(v,0,1),smooth=v=>(v=sat(v),v*v*(3-2*v)),ramp=(t,a,b)=>smooth((t-a)/(b-a)),windowed=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
 const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.71});
 function geometry(o){
  if(o.geo)return o.geo;
  const geo=new T.BufferGeometry(),n=o.n*3;
  const attr=(name,a,n,normalized=false)=>geo.setAttribute(name,new T.BufferAttribute(a,n,normalized));
  attr('position',Float32Array.from(new Int16Array(data,start+o.xyz,n),v=>v/10000),3);
  attr('normal',new Int8Array(data,start+o.norm,n),3,true);
  attr('color',Float32Array.from(new Uint8Array(data,start+o.rgb,n),v=>v*v/65025),3);
  geo.setIndex(new T.BufferAttribute(new Uint16Array(data,start+o.faces,o.m),1));
  if(o.names.length){
   const ids=new Uint8Array(data,start+o.skin,o.n),joints=new Uint8Array(o.n*4),weights=new Uint8Array(o.n*4);
   for(let i=0;i<o.n;i++){joints[i*4]=ids[i];weights[i*4]=255}
   attr('skinIndex',joints,4);attr('skinWeight',weights,4,true)
  }return o.geo=geo
 }
 function prop(name,parent=group){
  const ob=new T.Mesh(geometry(meta[name]),mat);ob.receiveShadow=true;parent.add(ob);return ob
 }
 const tx=document.createElement('canvas');tx.width=tx.height=96;
 const ctx=tx.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
 gradient.addColorStop(0,'rgba(31,17,6,.51)');gradient.addColorStop(.36,'rgba(31,17,6,.28)');gradient.addColorStop(1,'rgba(31,17,6,0)');
 ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
 const shadeMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(tx),transparent:true,depthWrite:false,toneMapped:false});
 const tile=new T.PlaneGeometry(1,1);
 function shadow(parent,w,d){
  const s=new T.Mesh(tile,shadeMat);s.scale.set(w,d,1);s.position.z=.016;parent.add(s);return s
 }
 function person(o){
  const root=new T.Group(),mesh=new T.SkinnedMesh(geometry(o),mat),bones={};
  const skel=new T.Skeleton(o.names.map(name=>{const b=new T.Bone();b.name=name;bones[name]=b;mesh.add(b);return b}));
  mesh.bind(skel);mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=true;
  root.name=o.name;root.position.set(o.x,o.y,0);root.rotation.z=o.yaw*rad;root.add(mesh);group.add(root);
  const j=o.j;for(const k in j)j[k]=Array.isArray(j[k][0])?j[k].map(V):V(j[k]);
  const feet=[shadow(root,.26,.41),shadow(root,.26,.41)];shadow(root,.87,.65);
  function move(key,old,dst,rot,scale=1){
   const b=bones[key];b.quaternion.copy(rot);b.scale.setScalar(scale);b.position.copy(dst).sub(old.clone().applyQuaternion(rot).multiplyScalar(scale))
  }
  // Two-link IK with an explicit bending plane and locked endpoints.
  function bend(rest,A,C,pole,name1,name2){
   const [a,b,c]=rest,v=sub(b,a),w=sub(c,b),L=v.length(),M=w.length(),dir=sub(C,A);
   const d=max(.0001,dir.length());dir.normalize();
   const ratio=max(1,d/(L+M-.001)),h=(d*d+(L*L-M*M)*ratio*ratio)/(2*d);
   const alt=sqrt(max(0,L*L*ratio*ratio-h*h));
   pole.addScaledVector(dir,-pole.dot(dir)).normalize();
   const mid=A.clone().addScaledVector(dir,h).addScaledVector(pole,alt);
   move(name1,a,A,unit(v,sub(mid,A)),ratio);move(name2,b,mid,unit(w,sub(C,mid)),ratio)
  }
  function pose(rootPos,rot,look,grip,legs){
   const through=p=>sub(p,j.root).applyQuaternion(rot).add(rootPos);
   move('body',j.root,rootPos,rot);move('head',j.head,through(j.head),rot.clone().multiply(look));
   for(const s of [-1,1]){
    const arm=j['arm'+s],[a,e,w,h]=arm,[goal,handRot]=grip(s,h);
    const W=sub(w,h).applyQuaternion(handRot).add(goal);
    bend(arm,through(a),W,vec(s*.56,-.34,-1.16),'upper'+s,'lower'+s);
    move('hand'+s,h,goal,handRot);
    const leg=j['leg'+s],[hip,knee,ankle]=leg,[An,tilt]=legs?legs(s):[ankle,q()];
    if(legs){
     bend(leg,sub(hip,j.root).add(rootPos),An,vec(s*.073,1,0),'thigh'+s,'shin'+s);
     move('shoe'+s,ankle,An,tilt)
    }
    const sh=feet[(s+1)/2];sh.position.set(An.x,An.y+.045,.019);sh.visible=An.z<.255;sh.scale.set(.24+max(0,An.z-.114)*.81,.43,1)
   }
  }return {root,j,o,pose,mesh}
 }
 const contact=[];
 for(const y of [-2.06,-5.15])for(const x of [-5.73,-3.31,-.89,2.17,4.59,7.01]){
  contact.push([x,y,2.22,1.78]);
  for(const s of [-1,1]){
   contact.push([x+s*.439,y,.79,1.098]);
   for(const k of [-1,1])contact.push([x+s*.355,y+.656*k,.744,.735])
  }
 }
 const shadows=new T.InstancedMesh(tile,shadeMat,contact.length);
 contact.forEach(([x,y,w,d],i)=>shadows.setMatrixAt(i,new T.Matrix4().compose(vec(x,y,.013),q(),vec(w,d,1))));
 group.add(shadows);
 const cast=meta.figures.map(person),hero=cast[0];
 // The seated hand is modelled around a pair of chopsticks. In its local
 // frame +Y points at the tips, +Z separates the two shafts. Distances in m.
 const wristLocal=vec(-.024,-.065,-.071);
 const stickLength=.238,tipY=.159,lowerZ=-.013,upperZ=.013;
 const gripShape=(()=>{
  const xyz=[],idx=[],weight=[];
  // Elliptical lofts along the wrist, metacarpals and each flexed finger.
  // The last column is the influence of the mobile (upper) chopstick.
  function sweep(sections,across,n=10){
   const axis=V(across).normalize(),points=sections.map(row=>vec(...row.slice(0,3)).multiplyScalar(.001));
   const curve=new T.CatmullRomCurve3(points),N=(points.length-1)*3;
   for(let i=0;i<=N;i++){
    const s=i/N,k=min(sections.length-2,Math.floor(i/3)),a=sections[k],b=sections[k+1];
    const lerp=(j,d=0)=>mix(a[j]??d,b[j]??d,i/3-k);
    const p=curve.getPoint(s),t=curve.getTangent(s),u=axis.addScaledVector(t,-axis.dot(t)).normalize(),v=vec().crossVectors(t,u);
    const base=xyz.length/3;
    for(let j=0;j<n;j++){
     const angle=j*tau/n;
     const point=p.clone().addScaledVector(u,.001*lerp(3)*cos(angle))
       .addScaledVector(v,.001*mix(a[4]??a[3],b[4]??b[3],i/3-k)*sin(angle));
     xyz.push(...point.toArray());weight.push(lerp(5));
     const x=base+j,y=base+(j+1)%n;
     if(i)idx.push(x-n,y-n,x,x,y-n,y);
     if(j>0&&j<n-1){
      if(!i)idx.push(base,y,x);
      if(i===N)idx.push(base,x,y)
     }
    }
   }
  }
  sweep([[-39,-77,-83,12,11],[-32,-71,-78,22,21],[-24,-65,-71,25,24],[-10,-58,-58,28,22],[10,-47,-48,31,18],
   [24,-36,-34,34,16],[30,-23,-19,37,15],[34,-9,-10,37,14],[35,2,-7,32,10],[33,10,-7,20,3]],[-.17,-.55,1],20);
  // Thumb pad presses the top stick against the curled index and middle finger.
  sweep([[-14,-52,-57,15],[-15,-43,-36,17],[-17.5,-31,-13,14],[-15.8,-18,6,13],[-14,-2,13,11],[-12,9,14,8.8],[-11,14,14,4.8],[-11,15.5,14,1.3]],[0,1,-.2],12);
  sweep([[27,-16,14,11],[34,-1,23,10.8],[32,14,29,10,10,.35],[21,27,30,9,9,.76],[7,32,26,8.7,8.7,1],[-1,31,22.7,7.8,7.8,1],[-6,28,22,5.6,5.6,1],[-8,26,21.5,1.8,1.8,1]],[0,0,1],12);
  sweep([[34,-9,2,10],[40,8,5,10],[34,24,7,9.6,9.6,.25],[22,30,5,9,9,.74],[10,24,4,8.4,8.4,.83],[5,15,3,7,7,.6],[5,11,2.8,4.5,4.5,.42],[5,9.5,2.8,1.4,1.4,.37]],[0,0,1]);
  // Ring finger supports the stationary stick. The little finger folds below it.
  sweep([[35,-6,-16,10],[40,10,-16,9.5],[34,24,-14,9],[22,29,-15,8.4],[9,25,-19,8],[4,19,-22.5,7.3],[3,15,-22.5,5],[3,13,-22.5,1.5]],[0,0,1]);
  sweep([[30,-8,-32,8.7],[34,8,-34,8.1],[28,20,-33,7.7],[18,23,-33,7.3],[8,18,-35,6.4],[6,12,-35,3]],[0,0,1]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(idx);g.computeVertexNormals();
  // The upper two fingertips rock with the mobile stick. A second shape
  // unfolds all the fingers during pickup and release at the holder.
  const open=xyz.slice(),unclasp=xyz.slice();
  for(let i=0;i<weight.length;i++)open[i*3+2]+=weight[i]*.0052;
  for(let i=0;i<weight.length;i++){
   const k=3*i,x=xyz[k],y=xyz[k+1],z=xyz[k+2];
   const fingers=ramp(y,.002,.025),thumb=(1-ramp(x,-.01,0))*ramp(z,-.025,.004)*(1-ramp(y,.014,.024));
   unclasp[k]+=fingers*(.032-x)*.74-.016*thumb;
   unclasp[k+1]+=fingers*.013;
   unclasp[k+2]+=.003*fingers;
  }
  g.morphAttributes.position=[open,unclasp].map(a=>new T.Float32BufferAttribute(a,3));
  return g
 })();
 const shaft=(()=>{
  const g=new T.CylinderGeometry(.00235,.00455,stickLength,12,24);
  g.translate(0,tipY-stickLength/2,0);
  const rgb=[],pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
   const f=(pos.getY(i)-tipY+stickLength)/stickLength;
   const c=new T.Color(f>.064&&f<.103?0xe0b370:f<.175?0x532d20:0x895030);
   c.lerp(new T.Color(0xc48851),smooth((f-.54)*2.3)*.63);
   rgb.push(...c.toArray())
  }
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));return g
 })();
 const wood=new T.MeshStandardMaterial({vertexColors:true,roughness:.42}),morselGeo=new T.DodecahedronGeometry(.0105,1);
 const morsels=[0xb95118,0x539330,0xf1dfae].map(color=>new T.MeshStandardMaterial({color,roughness:.49}));
 function solid(parent,geometry,material){
  const m=new T.Mesh(geometry,material);m.castShadow=m.receiveShadow=true;parent.add(m);return m
 }
 function pair(parent){
  const fixed=solid(parent,shaft,wood),moving=solid(parent,shaft,wood);
  fixed.position.z=lowerZ;moving.position.z=upperZ;
  fixed.rotation.x=.026;
  return moving
 }
 function withoutBone(g,id){
  const kept=[],indices=g.index.array,skin=g.attributes.skinIndex;
  for(let k=0;k<indices.length;k+=3){
   if(skin.getX(indices[k])!==id)kept.push(indices[k],indices[k+1],indices[k+2])
  }
  return new T.Uint16BufferAttribute(kept,1)
 }
 function makeGrip(actor){
  const {mesh,o,j}=actor,g=mesh.geometry,skin=g.attributes.skinIndex,col=g.attributes.color,pos=g.attributes.position;
  const handID=o.names.indexOf('hand1'),headID=o.names.indexOf('head');
  const original=g.index,holding=withoutBone(g,handID),lip=vec();
  let skinColor,n=0;
  // Resolve skin tone and lip centre from the baked figure, including its
  // individual head turn. Only the lip stroke uses this terracotta pigment.
  for(let i=0;i<pos.count;i++){
   const id=skin.getX(i);
   if(id===handID&&!skinColor)skinColor=new T.Color().fromBufferAttribute(col,i);
   if(id===headID&&abs(col.getX(i)-141**2/65025)<.0001&&abs(col.getY(i)-71**2/65025)<.0001){
    lip.add(vec().fromBufferAttribute(pos,i));n++
   }
  }
  if(n)lip.multiplyScalar(1/n).sub(j.head);else lip.set(0,.079,-.071);
  lip.add(vec(0,.008,-.0015));
  const frame=new T.Group();frame.name='右手 · 握筷';mesh.skeleton.bones[handID].add(frame);
  frame.position.copy(j.arm1[2]).sub(wristLocal);
  const hand=solid(frame,gripShape,new T.MeshStandardMaterial({color:skinColor,roughness:.70}));
  const sticks=new T.Group();frame.add(sticks);
  const mobile=pair(sticks),bite=solid(sticks,morselGeo,morsels[0]);
  const wrist=vec(),rotation=q();
  function visible(yes,holdingSticks=yes){
   sticks.visible=holdingSticks;
   frame.visible=yes;const next=yes?holding:original;
   if(g.index!==next)g.setIndex(next)
  }
  function aim(target,yaw,pitch,spread,taste,dish,unclasp){
   hand.morphTargetInfluences[1]=unclasp;
   // Opening is around the thumb web, with just the upper shaft mobile.
   const fixedTip=lowerZ+tipY*sin(.026);
   mobile.rotation.x=Math.asin((fixedTip+spread-upperZ)/tipY);
   hand.morphTargetInfluences[0]=clamp((spread-.018)/.026,-.44,.8);
   const centre=vec(0,tipY*(cos(mobile.rotation.x)+cos(.026))*.5,fixedTip+spread*.5);
   bite.position.copy(centre);bite.position.y+=.0015;
   bite.visible=taste>.01;bite.scale.set(1.14*taste,1.25*taste,.83*taste);bite.material=morsels[dish];
   rotation.copy(rotate(-pitch,0,yaw));
   wrist.copy(wristLocal).sub(centre).applyQuaternion(rotation).add(target)
  }
  return {visible,aim,wrist,rotation,lip}
 }
 const dining=new Map();
 for(const a of cast)if(a===hero||a.o.pose==='eat'||a.o.pose==='bar')dining.set(a,makeGrip(a));
 // A small personal chopstick holder sits beside the student's tray.
 const restPoint=vec(.277,.445,.775),restYaw=.32,restPitch=PI/2;
 const stand=new T.Group();stand.position.set(4.235,-4.45,0);stand.rotation.z=PI;group.add(stand);
 const cup=new T.Group();stand.add(cup);cup.position.set(restPoint.x,restPoint.y,.764);
 const profile=[[0,0],[.031,0],[.037,.006],[.041,.096],[.04,.1],[.036,.1],[.035,.096],[.03,.012],[0,.012]];
 const ceramic=new T.MeshStandardMaterial({color:0x699185,roughness:.33});
 const vessel=solid(cup,new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),28),ceramic);vessel.rotation.x=PI/2;
 const rim=solid(cup,new T.TorusGeometry(.039,.0024,6,28),new T.MeshStandardMaterial({color:0xe8d9bb}));rim.position.z=.097;
 const resting=new T.Group();stand.add(resting);pair(resting).rotation.x=-.026;
 resting.position.copy(restPoint);resting.position.z+=tipY;resting.quaternion.copy(rotate(-restPitch,0,restYaw));

 // Solve from the food and the moving face back through the wrist to the
 // elbow. The path is deterministic when the timeline is scrubbed.
 function dine(actor,base,body,look,phase,lift,course,t){
  const rig=dining.get(actor),main=actor===hero,bar=actor.o.pose==='bar';
  const {j}=actor;
  const lips=sub(j.head,j.root).add(rig.lip.clone().applyQuaternion(look)).applyQuaternion(body).add(base);
  const fromPlate=main?(course===0?vec(-.055,.537,.831):vec(.069,.563,.832)):
    (bar?vec(.088,.519,1.123):vec(-.070,.563,.829));
  // Pinch on the tray; keep the upper stick closed as the bite slides off.
  // The tips only part for the next bite once the hand clears the face.
  const take=ramp(phase,.34,.59),swallow=ramp(phase,1.87,2.08),open=ramp(phase,2.56,3.17);
  const held=take*(1-swallow),approach=1-ramp(phase,.04,.38);
  const depart=ramp(phase,2.52,3.58);
  const arc=sin(PI*lift);
  const target=fromPlate.clone();
  if(main&&course===0)target.lerp(vec(.069,.563,.832),depart);
  target.z+=.026*(approach+depart);
  target.lerp(lips,lift);
  target.y+=.035*arc;target.z+=.034*arc;
  target.y-=.004*lift*ramp(phase,1.84,2.04)*(1-ramp(phase,2.06,2.18));
  const cycle=phase*tau/3.82;
  let yaw=mix((bar?.68:.94)+.045*sin(cycle),2.2,lift);
  let pitch=mix(.875+.025*cos(cycle),-.03,lift);
  let spread=mix(mix(.034,.018,take),.0062,swallow);
  spread=mix(spread,.034,open);
  let portion=held;
  if(main){
   const liftOut=windowed(t,37.59,37.98,45.31,45.68);
   const toPlate=windowed(t,37.85,38.46,44.65,45.43);
   yaw=mix(restYaw,yaw,toPlate);pitch=mix(restPitch,pitch,toPlate);
   target.lerp(restPoint,1-toPlate);target.z+=.125*liftOut*(1-toPlate);
   spread=mix(.0177,spread,toPlate);portion*=toPlate;
  }
  rig.aim(target,yaw,pitch,spread,portion,course,main?1-windowed(t,37.39,37.59,45.68,45.88):0);
  return rig
 }
 function handGoal(rig,j){
  return [sub(j.arm1[3],j.arm1[2]).applyQuaternion(rig.rotation).add(rig.wrist),rig.rotation]
 }
 function meal(x,y,z,yaw){
  const parent=new T.Group();group.add(parent);parent.position.set(x,y,z);parent.rotation.z=yaw*rad;
  prop('china',parent);for(let i=0;i<3;i++)prop('dish'+i,parent);return parent
 }
 // Only strip the two horizontal sticks from copies for the seated diners.
 // The tea shares their pigment but sits higher, outside this tray edge.
 const dinerTrays=(objs[165]||[]).map(({geometry:g,material})=>{
  const {position:p,color:c}=g.attributes;
  if(!c||!g.index)return {geometry:g,material};
  const stick=i=>Math.abs(c.getX(i)-79**2/65025)<.0001&&
   Math.abs(c.getY(i)-40**2/65025)<.0001&&Math.abs(c.getZ(i)-25**2/65025)<.0001&&
   p.getY(i)>.010&&p.getY(i)<.020&&p.getZ(i)>.099&&p.getZ(i)<.121;
  const indices=g.index.array,keep=[];
  for(let k=0;k<indices.length;k+=3){
   const a=indices[k],b=indices[k+1],d=indices[k+2];
   if(!(stick(a)&&stick(b)&&stick(d)))keep.push(a,b,d)
  }
  if(indices.length-keep.length!==56*3)return {geometry:g,material};
  const geometry=g.clone();geometry.setIndex(keep);
  return {geometry,material}
 });
 for(const [x,y,z,yaw] of meta.meals){
  const g=new T.Group();g.rotation.y=yaw*rad;g.position.set(x,z,-y);layers.low.add(g);
  for(const src of dinerTrays){const ob=new T.Mesh(src.geometry,src.material);ob.receiveShadow=true;g.add(ob)}
 }
 const served=meal(-4.82,1.251,.83,0),green=meal(0,0,0,0);
 cast[2].root.add(green);green.position.set(0,.421,1.041);
 const chair=new T.Matrix4(),rotY=(a)=>q().setFromAxisAngle(vec(0,1,0),a),movingChair=[],upperChair=[];
 for(const key of [82,83,84])for(const ob of objs[key]||[]){
  for(let k=0;k<ob.count;k++){
   ob.getMatrixAt(k,chair);const p=vec().setFromMatrixPosition(chair);
   if(abs(p.y-recovery.stations.flavor.levelM)<.02&&Math.hypot(p.x-2.464,p.z+2.49)<.03){
    upperChair.push([ob,k]);continue
   }
   for(const a of [...cast.slice(8).map(a=>a.o),{x:4.235,y:-4.448,yaw:180,hero:true}]){
    if(Math.hypot(p.x-a.x,p.z+a.y)<.20){
     ob.setMatrixAt(k,chair.compose(vec(a.x,0,-a.y),rotY(a.yaw*rad),vec(1,1,1)));
     if(a.hero)movingChair.push([ob,k]);break
    }
   }
  }ob.instanceMatrix.needsUpdate=true
 }
 cast[5].root.position.set(8.382,1.934,0);
 // Free up the weighing platform. The second visitor collects utensils.
 cast[4].root.position.set(-.03,.985,0);
 const water=new T.Mesh(new T.CylinderGeometry(.008,.014,.19,9),new T.MeshStandardMaterial({color:0x97d9eb,transparent:true,opacity:.75,roughness:.19}));
 water.rotation.x=PI/2;water.position.set(8.377,2.753,1.024);group.add(water);
 const drops=new T.InstancedMesh(new T.SphereGeometry(.0047,5,4),water.material,24);group.add(drops);
 function diners(t){
  water.scale.x=water.scale.z=.92+.1*sin(t*31);
  for(let i=0;i<24;i++){
   const life=(i/24+t*2.86)%1,theta=i*1.459;
   drops.setMatrixAt(i,chair.makeTranslation(8.377+.141*life*sin(theta),2.753+.105*life*cos(theta),.944+.116*life-.326*life*life))
  }
  drops.instanceMatrix.needsUpdate=true;
  for(let i=1;i<cast.length;i++){
   const {o,j,pose}=cast[i],kind=o.pose,u=t*(.9+(i*17%9)*.032)+i*1.463,
    w=sin(u*1.53),b=sin(u*2.11),slow=sin(.84*u),look=sin(.62*u+.4),a=sin(1.81*u+.9);
   let near=0,tilt=.016*w,yaw=.035*slow,nod=.058*a,turn=.13*look,shift=.011*slow;
   const eat=kind==='bar'||kind==='eat',lap=u%5.8;
   if(eat){
    near=windowed(lap*3.82/5.8,.65,1.78,2.11,3.43);tilt-=near*.061;nod+=near*.056;turn*=.5
   }else if(kind==='chat'){tilt+=.052*slow;turn+=.16*w;nod+=.061*sin(4*u)}
   else if(['serve','wash','pay'].includes(kind)){
    near=windowed(lap,.55,2.14,3.1,4.96);tilt+=near*.11;turn+=.16*near;nod+=.105*near
   }else if(kind==='push'){tilt-=.139;nod-=.19;turn*=.42}
   else if(kind==='cook'){nod=.032*sin(4*u);tilt+=.028*w}
   const base=j.root.clone().add(vec(shift,.008*b,.006*w));
   if(kind==='carry'){green.position.set(shift,.416+.018*b,1.042+.012*a);green.rotation.z=yaw}
   const body=rotate(tilt,.019*w,yaw),head=rotate(nod,0,turn);
   const rig=eat&&dine(cast[i],base,body,head,lap*3.82/5.8,near,0,t);
   if(rig)rig.visible(true);
   pose(base,body,head,(s,h)=>{
    let x=.013*w,y=.014*b,z=.011*a,rx=0,rz=0,ry=0;
    if(s===1){
     if(rig)return handGoal(rig,j);
     else if(kind==='chat'){z=.05+.057*w;y=.037*b;rx=.16*w;rz=.22*b;x=.044*slow}
     else if(kind==='serve'){x=-.145*near;y=-.237*near;z=.076*sin(near*PI)+.028*near;rx=near*.14;rz=near*.64}
     else if(kind==='pay'){x=.052*near;y=.065*near;z=.018*b+.067*(1-near);rx=-.41*near;rz=.083*w}
     else if(kind==='cook'){x=.045*slow;z=.044+.054*sin(10*u);rx=.092*sin(10*u);ry=.18*cos(10*u)}
     else if(kind==='wash'){x=-.07*near;rx=-.78*near;z=.092*near;y=.082*near}
     else if(kind==='push'){x=-.183+.029*sin(6*u);y=.105+.017*a;z=.048+.015*w;rx=-.34}
    }else if(eat){
     const dir=vec(-.035,.124,-.032);
     return [vec(-.226,.462+.006*b,(kind==='bar'?1.125:.822)+.003*a),unit(sub(h,j['arm-1'][2]),dir)]
    }else if(kind==='push'){x=.181+.027*sin(6*u);y=.102-.033*a;z=.009-.012*w;rx=-.4}
    else if(kind==='wash'){x=.126-.047*near;z=.077+.027*near;y=.073}
    else if(kind==='chat'){x=.014*a;z=.029+.038*b;rx=.113*b}
    if(kind==='carry'){x=shift;z=.012*a;y=.018*b}
    return [h.clone().add(vec(x,y,z)),rotate(rx,ry,rz)]
   })
  }
 }
 const tray=new T.Group();group.add(tray);
 const empty=prop('empty',tray),china=prop('china',tray),food=[0,1,2].map(i=>prop('dish'+i,tray)),
  spoon=prop('spoon',hero.root),phone=prop('phone',hero.root);
 // This tray has a separate utensil holder. Remove its moulded spare pair,
 // leaving the identical trays at the serving counter unchanged.
 china.geometry=china.geometry.clone();
 const trayRGB=china.geometry.attributes.color;
 const utensils=china.geometry.index.array.findIndex(i=>trayRGB.getX(i)<.12&&trayRGB.getY(i)<.04);
 if(utensils>=0)china.geometry.setDrawRange(0,utensils);
 const scoop=solid(spoon,new T.SphereGeometry(.015,9,7),morsels[0]);
 scoop.position.set(.045,.229,-.061);scoop.scale.set(2,2.3,1.7);
 const paths=[
  [0,7.25,[[-7.074,-7.04],[-7.074,-2.47],[-7.19,-.28],[-7.55,.61],[-7.55,1.102]]],
  [9,13.83,[[-7.55,1.102],[-7.35,.28],[-6.82,-.018],[-5.0,-.018],[-4.05,.012],[-3.5,.33],[-3.462,.88]]],
  [18.64,25.25,[[-3.462,.88],[-3.13,.13],[-2.65,-.053],[1.9,-.038],[2.79,.32],[2.894,1.091]]],
  [29.58,35.47,[[2.894,1.091],[3.123,.20],[3.37,-.46],[3.37,-3.5],[3.71,-4.005],[3.868,-4.43],[4.235,-4.45]]],
  [48.68,timeline.arrive,[[4.235,-4.45],[3.84,-4.44],[3.79,-3.81],[4.21,-3.535],[5.48,-3.535],[5.793,-3.21],[5.793,-.17],[5.772,1.697]]],
  [timeline.sent,77.7,[[7.336,1.697],[7.061,.61],[6.061,.02],[5.80,-.407],[5.80,-5.94],[6.194,-6.5],[7.453,-6.885],[7.49,-7.33]]]
 ].map(([begin,end,pts])=>{
  const path=new T.CatmullRomCurve3(pts.map(p=>V(p)));path.arcLengthDivisions=450;return {begin,end,path,len:path.getLength()}
 });
 const angles=[[0,0],[6,11],[7.2,0],[8.68,0],[9.54,-131],[10.27,-90],[12.35,-90],[13.51,0],[18.33,0],[19.21,-135],[19.99,-90],[23.63,-90],[25,0],[29.32,0],[30.57,-170],[31.33,-180],[34,-180],[34.67,-136],[35.55,-180],[48.53,-180],[49.35,-326],[49.85,-397],[50.4,-450],[51.5,-450],[52.07,-360],[68.28,-360],[69.24,-220],[69.84,-233],[70.68,-180],[75.36,-180],[76.53,-109],[77.7,-180]];
 function travel(t){
  let p=vec(),speed=0,distance=0;
  for(const {path,len,begin,end} of paths){
   if(t<begin)break;
   const v=sat((t-begin)/(end-begin)),r=.42/(end-begin),d=v<r?v*v/(2*r):v>1-r?1-r-(1-v)**2/(2*r):v-r/2;
   const f=sat(d/(1-r));p=path.getPointAt(f);distance+=len*f;
   speed=sat(min(v,1-v)/r)*min(1,len/(end-begin)/1.02)
  }
  let angle=0,turn=0;
  for(let i=1;i<angles.length;i++){
   const [a,x]=angles[i-1],[b,y]=angles[i];if(t<a)break;
   const f=ramp(t,a,b);angle=mix(x,y,f);turn=sin(PI*f)*min(1,abs(y-x)/116)
  }return {p,angle:angle*rad,speed,distance,turn}
 }
 function flavorWalk(t){
  const S=(a,b)=>ramp(t,a,b);
  const [startX,startY]=recovery.point('intake',true);
  const finish=recovery.frame(timeline.arrive,true);
  const out=S(29.58,30.44),east=S(30.09,34.47),sit=S(34.44,35.58);
  const away=S(48.68,49.67),cross=S(49.39,54.25),north=S(53.95,timeline.arrive);
  const x=mix(mix(startX,2.464,east),finish.x,cross);
  const y=mix(mix(mix(mix(startY-.755,3.22,out),2.49,sit),3.28,away),finish.y,north);
  const angle=-PI/2*(S(29.35,30.54)+S(34.46,35.48)-S(48.58,49.79)-S(53.8,54.97));
  const distance=.39*out+5.234*east+.73*sit+.79*away+4.331*cross+1.373*north;
  const speed=windowed(t,29.58,30.63,34.42,35.53)+windowed(t,48.68,49.7,54.29,55.45);
  return {p:vec(x,y,finish.z),angle,speed,distance,turn:abs(sin(2*angle))}
 }
 const cursor=new T.Group();group.add(cursor);
 const halo=new T.Mesh(new T.RingGeometry(.34,.393,56),new T.MeshBasicMaterial({color:0xf9b63d,side:T.DoubleSide,toneMapped:false}));halo.position.z=.028;cursor.add(halo);
 const light=new T.Mesh(new T.PlaneGeometry(.565,.007),new T.MeshBasicMaterial({color:0x7affdc,toneMapped:false}));group.add(light);
 const blink=new T.PointLight(0x4afadb,.3,.57,1.8);group.add(blink);
 // The scale and confirmation panel are simulated locally.
 const panels=['识别完成','结算成功'].map((label,i)=>{
  const c=document.createElement('canvas');c.width=480;c.height=300;
  const ctx=c.getContext('2d');ctx.fillStyle='#f6faf3';ctx.fillRect(0,0,480,300);
  ctx.fillStyle='#0c5645';ctx.fillRect(0,0,480,50);ctx.fillStyle='#ffffff';
  ctx.font='600 23px sans-serif';ctx.fillText('禾里智慧食堂',23,33);ctx.fillText('02',418,33);
  ctx.fillStyle='#167760';ctx.beginPath();ctx.arc(240,129,49,0,2*PI);ctx.fill();
  ctx.strokeStyle='white';ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=9;
  ctx.beginPath();ctx.moveTo(216,127);ctx.lineTo(234,146);ctx.lineTo(266,110);ctx.stroke();
  ctx.font='bold 36px sans-serif';ctx.textAlign='center';ctx.fillText(label,240,223);
  ctx.font='23px sans-serif';ctx.fillText(i?'请取走餐盘':'请扫码支付',240,268);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.PlaneGeometry(.426,.267),new T.MeshBasicMaterial({map:tex,toneMapped:false}));
  panel.rotation.x=PI/2-.129;panel.position.set(3.434,1.866,1.396);group.add(panel);return panel
 });
 const belt=[4,5,6].map(id=>{for(const ob of objs[id])ob.matrixAutoUpdate=true;return objs[id]});
 function student(t,opt={}){
  const upper=!!opt.upper;
  let {p,angle,speed,distance,turn}=upper?flavorWalk(t):travel(t);
  const S=(a,b)=>ramp(t,a,b),W=(...a)=>windowed(t,...a);
  const cycle=recovery.frame(t,upper,opt.clear);
  const post=t>=timeline.arrive&&t<=timeline.sent;
  if(post){
   p.set(cycle.x,cycle.y,cycle.z);angle=0;speed=turn=0
  }
  if(upper)stand.position.set(2.464,2.49,recovery.stations.flavor.levelM);
  else stand.position.set(4.235,-4.45,0);
  const step=distance/1.10,phase=step*tau,sway=sin(phase)*speed,up=sin(phase)**2*speed,
   breath=sin(t*1.95),small=sin(t*1.57),hold=W(6.91,7.99,timeline.placedEmpty,timeline.drive),
   take=W(7.17,7.96,8.06,8.81),choose=W(13.83,14.52,17.76,18.48),pay=W(25.26,26.22,28.67,29.45),
   phoneOut=lesson?.active?0:W(26.15,26.85,28.28,28.85),useSpoon=W(14.44,14.96,17.31,17.88),
   sit=W(36.75,38.07,45.67,46.97),atTable=W(35.5,36.52,47.32,48.23),eat=W(36.91,37.59,45.68,46.35),
   handoff=cycle.atScale*(1-.74*cycle.release)+cycle.nearChute*.74+cycle.toBelt*(1-cycle.handover),leanForward=W(35.5,36.52,37.18,38.12)+W(45.68,46.49,47.38,48.42),
   course=t<41.88?0:1,biteTime=t-38.06-course*3.82,
   raised=windowed(biteTime,.65,1.78,2.11,3.43)*eat;
  hero.root.position.copy(p);hero.root.rotation.z=angle;hero.root.visible=t<77.86;
  cursor.position.copy(p);cursor.visible=hero.root.visible;halo.scale.setScalar(1+.046*small);
  const chairOut=W(33.36,34.66,36.96,38.07)+W(45.67,46.69,49.43,50.29);
  for(const [ob,i] of movingChair){
   ob.setMatrixAt(i,chair.compose(vec(4.235,0,4.448-.525*(upper?0:chairOut)),rotY(PI),vec(1,1,1)));ob.instanceMatrix.needsUpdate=true
  }
  for(const [ob,i] of upperChair){
   ob.setMatrixAt(i,chair.compose(vec(2.464,recovery.stations.flavor.levelM,-2.49-.391*(upper?chairOut:0)),rotY(PI),vec(1,1,1)));ob.instanceMatrix.needsUpdate=true
  }
  const pelvis=vec(-.025*sway+.006*breath,.006*small-.048*sit,.928-.038*speed+.031*up+.004*breath-.385*sit-.035*leanForward-.026*choose);
  const lean=.017*breath-.212*take-.26*choose-.259*pay-.13*sit-.48*leanForward-.29*handoff-.067*raised;
  const twist=.042*sway+.021*small-.068*phoneOut-.095*useSpoon;
  const rot=rotate(lean,.033*sway,twist);
  const head=rotate(-.042-.16*take-.19*choose+.057*pay-.18*sit-.09*handoff+.045*breath,.026*small,.103*sin(t*1.44)-.327*phoneOut+.147*raised);
  let tx=0,ty=.419,tz=1.061+.009*up+.005*breath;
  function trayAt(a,x,y,z){tx=mix(tx,x,a);ty=mix(ty,y,a);tz=mix(tz,z,a)}
  trayAt(1-S(8.08,8.81),-.045,.637,1.107);tz+=.063*W(8.04,8.26,8.39,8.83);
  trayAt(choose,-.125,.396,.831);trayAt(pay,0,.755,(upper?recovery.stations.flavor:recovery.stations.self).intake[2]+.002);
  trayAt(atTable,0,.515,.766);
  if(post)trayAt(1,0,cycle.reach,cycle.height);
  const dishPoint=vec(tx,ty,tz);
  tray.position.copy(dishPoint).applyAxisAngle(vec(0,0,1),angle).add(p);
  tray.rotation.set(post?cycle.angle:0,0,angle,'ZXY');
  if(t<=8.08)tray.position.set(-7.595,1.739,1.107);
  tray.visible=cycle.visible;china.visible=true;empty.visible=false;
  for(let i=0;i<3;i++){
   const f=[S(16.09,16.68),S(17.63,18.23),S(14.1,14.59)][i]*(1-[S(39.79,40.39),S(43.78,44.45),S(40.18,44.13)][i]);
   const ob=food[i];ob.visible=f>.005;ob.scale.z=.08+.92*f;ob.position.z=(1-ob.scale.z)*(i===2?.07:.035)
  }
  const serveMove=W(15.05,16.19,16.67,17.4);
  const spoonGoal=vec(.177-.202*serveMove,.668-.347*serveMove,1.069+.089*sin(serveMove*PI)-.108*serveMove);
  spoon.position.copy(spoonGoal);spoon.rotation.set(-.016*serveMove,.19*serveMove,1.18*serveMove);
  spoon.visible=useSpoon>.68;scoop.visible=t>15.13&&t<16.29;
  const gripping=t>=37.59&&t<=45.68,handReady=t>=37.39&&t<=45.88;
  const rig=dining.get(hero);rig.visible(handReady,gripping);resting.visible=!gripping;
  if(eat>0)dine(hero,pelvis,rot,head,biteTime,raised,course,t);
  phone.position.set(.39+.061*phoneOut,.478+.026*small,1.169+.018*breath);phone.rotation.x=.3*phoneOut;phone.visible=phoneOut>.64;
  panels[0].visible=t>26.78&&t<=27.71;panels[1].visible=t>27.71&&t<29.83;
  light.visible=pay>.96&&t<26.78;light.position.set(2.894,1.841+.175*sin(t*5.1),1.102);
  blink.intensity=light.visible?.29:0;blink.position.copy(light.position).add(vec(0,0,.07));
  for(let i=0;i<3;i++){
   const y=2.35+((t*.164+i*.93+.24)%2.79);
   for(const ob of belt[i]){ob.visible=y<4.94&&(t<53.3||t>70.12);ob.position.z=-y}
  }
  hero.pose(pelvis,rot,head,(s,h)=>{
   const off=cos(phase+.055)*s*speed;
   let target=vec(.247*s,.022+.228*off,.798+.054*abs(off)+.015*small),pitch=-1.15+.49*off;
   const rim=vec(.211*s,-.028,.023);
   if(post)rim.applyAxisAngle(vec(1,0,0),cycle.angle);
   // Carry by the rim. Neither hand follows the empty tray past the roller lip.
   target.lerp(dishPoint.clone().add(rim),hold);pitch=mix(pitch,cycle.angle*.78,hold);
   if(post){
    const loose=cycle.release;
    target.lerp(vec(.272*s,.32,1.026),loose);
    pitch=mix(pitch,-.44,loose)
   }
   if(lesson?.active){
    // Let go and take both hands clear of the weighing platform.
    const release=W(26.22,26.64,28.36,28.67);
    target.lerp(vec(.285*s,.385,1.079),release);
    pitch=mix(pitch,-.28,release)
   }
   if(s===1){
    target.lerp(spoonGoal,useSpoon);target.lerp(phone.position,phoneOut);
    if(handReady)return handGoal(rig,hero.j);
    if(eat>0){
     // Approach and leave the holder with the wrist in the same place as
     // the fully flexed hand, without dragging the chopsticks through the cup.
     const w=hero.j.arm1[2],reach=sub(h,w),pick=unit(reach,vec(.055,.098,.055).applyQuaternion(rig.rotation));
     const close=W(36.91,37.39,45.88,46.35);
     const turn=rotate(pitch,0,.056*small).slerp(pick,close);
     const end=rig.wrist.clone().add(reach.applyQuaternion(pick));
     target.lerp(end,close);target.z+=.052*sin(PI*close);
     return [target,turn]
    }
   }else if(eat>0){
    const palm=unit(sub(h,hero.j['arm-1'][2]),vec(.025,.12,-.022));
    return [target.lerp(vec(-.231,.468,.824+.003*small),eat),rotate(pitch,0,-.056*small).slerp(palm,eat)]
   }
   return [target,rotate(pitch,0,.056*s*small+(s>0?.65*eat:0))]
  },s=>{
   if(post){
    const stride=cycle.step*2,phase=stride-Math.floor(stride);
    const swing=s===1?Math.min(1,phase*2):Math.max(0,phase*2-1);
    const dx=(swing-phase)*.385,lift=.052*sin(PI*swing);
    return [vec(s*.106+dx,s*.051,.114+lift),rotate(-.12*sin(PI*swing))]
   }
   const f=(step+(s===1?.5:0))%1,flight=f>=.5,v=flight?(f-.5)*2:f*2;
   const lift=flight?sin(PI*v):0,reach=flight?-.275*cos(v*PI):.275-.55*v;
   const z=.114+speed*lift*.109+.04*turn*max(0,s*sin(t*11));
   const y=mix(s*.051*(1-speed)+reach*speed,.326+s*.071,sit);
   return [vec(s*(.106-.019*speed),y,z),rotate(flight?-.322*speed*sin(v*PI*1.46)*lift:0)]
  });
  return p
 }
 const garden=new T.Group();layers.low.add(garden);garden.visible=false;
 for(const id of [52,79,80,144,145,148,151,153,155,157,174,175,178,198,201,202,295,296]){
  for(const ob of objs[id]||[]){
   const matrices=[],m=new T.Matrix4();
   for(let i=0;i<ob.count;i++){
    ob.getMatrixAt(i,m);const p=vec().setFromMatrixPosition(m);
    if(p.x>-22&&p.x<-8&&abs(p.z)<14){m.elements[12]+=1.64;matrices.push(m.clone())}
   }
   if(!matrices.length)continue;
   const mesh=new T.InstancedMesh(ob.geometry,ob.material,matrices.length);matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.receiveShadow=mesh.castShadow=true;garden.add(mesh)
  }
 }
 for(const id of [81,125]){
  for(const ob of objs[id]||[]){
   const mesh=ob.clone();mesh.castShadow=false;garden.add(mesh)
  }
 }
 function exterior(visible){garden.visible=visible}


 const ribbon=new T.Group();group.add(ribbon);ribbon.add(cursor);
 const arrows=[];
 function pathLine(points,color,n){
  const path=new T.CurvePath(),w=.365;
  let point=V(points[0]);
  for(let i=1;i<points.length;i++){
   const a=V(points[i]),b=points[i+1];
   if(!b){path.add(new T.LineCurve3(point,a));break}
   const A=sub(point,a).setLength(w).add(a),B=sub(V(b),a).setLength(w).add(a);
   path.add(new T.LineCurve3(point,A));path.add(new T.QuadraticBezierCurve3(A,a,B));point=B
  }
  const col=c=>new T.MeshBasicMaterial({color:c,toneMapped:false,side:T.DoubleSide});
  for(const [width,tint,z]of [[.242,0xfffcf1,.012],[.18,color,.016]]){
   const pos=[],ix=[];
   for(let i=0;i<=370;i++){
    const u=i/370,P=path.getPoint(u),t=path.getTangent(u),v=width*.5;
    pos.push(P.x+t.y*v,P.y-t.x*v,z,P.x-t.y*v,P.y+t.x*v,z);
    const k=i*2;if(i)ix.push(k-2,k-1,k,k,k-1,k+1)
   }
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(ix);
   ribbon.add(new T.Mesh(geo,col(tint)))
  }
  const shape=new T.Shape();shape.moveTo(-.146,-.176);shape.lineTo(.21,0);shape.lineTo(-.146,.176);shape.lineTo(-.051,0);shape.closePath();
  const geo=new T.ShapeGeometry(shape);
  const dec=new T.Group();dec.add(new T.Mesh(geo,col(0xfffdf5)));
  const inner=new T.Mesh(geo,col(color));inner.scale.setScalar(.66);inner.position.set(.017,0,.003);dec.add(inner);
  for(let i=0;i<n;i++){const a=dec.clone();ribbon.add(a);arrows.push({a,path,u:i/n,n})}
 }
 pathLine([[-7.061,-7.025],[-7.061,0],[3.377,0],[3.377,-3.524],[4.584,-3.524]],0x006250,11);
 pathLine([[4.584,-3.524],[5.798,-3.524],[5.772,1.697],[6.484,1.697],[7.336,1.697]],0xca5625,4);
 function update(t,route,opt){
  ribbon.visible=route;
  const p=student(t,opt);diners(t);
  if(route)for(const {a,path,u,n} of arrows){
   const f=(u+t*.397/n)%1,dir=path.getTangent(f);
   a.position.copy(path.getPoint(f));a.position.z=.021;a.rotation.z=atan2(dir.y,dir.x);
   a.scale.setScalar(sat(min(f,1-f)*n*3))
  }
  return p
 }

 update(0,false);
 return {update,ribbon,cursor,cast,exterior,tray,hero,food,empty,china,belt,panels,light,blink,phone,resting}
}

// The nav uses the same scene graph, rotation, zoom and history as the tour.
const zoneNav=byId('zoneNav');
const zoneTargets={welcome:'lobby',intake:'pay',return:'return',intake2:'upperPay',return2:'upperReturn',kitchen:'prep'};
const standardTour=tours.slice();
let activeZone='',enteringZone=false;
function zoneInsets(){
 if(!activeZone||body.classList.contains('opening'))return;
 const top=zoneNav.getBoundingClientRect().bottom;
 const bottom=innerHeight-byId('dock').getBoundingClientRect().top;
 body.style.setProperty('--zone-safe-top',Math.ceil(top+12)+'px');
 body.style.setProperty('--zone-safe-bottom',Math.ceil(bottom+10)+'px')
}
function setActiveZone(key){
 if(activeZone===key)return;
 if(activeZone){
  const prior=tours.findIndex(t=>t[2]===zoneTargets[activeZone]);
  tours[prior]=standardTour[prior]
 }
 activeZone=key;
 if(key)body.dataset.zone=key;else delete body.dataset.zone;
 for(const b of zoneNav.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.zoneKey===key));
 zoneInsets();
 window.dispatchEvent(new CustomEvent('zonechange',{detail:key}));
 if(ready&&mode==='pano')resize(false)
}
function galleryZone(scene){
 let idx=photos.findIndex(([,,spot])=>spot===scene);
 if(idx>=0)return idx;
 // WebGL-unavailable browsers can still use the original full-size kitchen view.
 idx=photos.length;
 photos.push([tours[scene][0],tours[scene][1],scene]);
 sceneData.photos[idx]=sceneData.extra[tours[scene][2]];
 sceneData.thumbs[idx+1]=sceneData.thumbs[tours[scene][6]];
 if(mode==='photo')railBuild();
 return idx
}
window.focusZone=function focusZone(key){
 if(key&&lesson)return openLesson(key);
 if(!key){setActiveZone('');return}
 const idx=tours.findIndex(t=>t[2]===zoneTargets[key]);
 if(idx<0)return;
 if(body.classList.contains('opening'))byId('enter').click();
 if(body.classList.contains('clean'))clean(false);
 // Face the entrance doors from the lobby. Keep the return belt clear of
 // the side panel. Reset uses this heading until the user leaves the area.
 if(!failed){
  const view=tours[idx]=standardTour[idx].slice();
  const wide=innerWidth>760;
  if(key==='welcome'){view[3]=wide?-160:-173;view[4]=3}
  if(key==='return'&&wide)view[3]+=9
 }
 enteringZone=true;
 let task;
 try{task=failed?go('photo',galleryZone(idx)):go('pano',idx)}
 finally{enteringZone=false}
 setActiveZone(key);
 return task
};
zoneNav.addEventListener('click',e=>{
 const key=e.target.closest('[data-zone-key]')?.dataset.zoneKey;
 if(key)window.focusZone(activeZone===key?'':key)
});
window.addEventListener('tourpause',()=>setActiveZone(''));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeZone)setActiveZone('')});
window.addEventListener('resize',zoneInsets);
if(typeof ResizeObserver!=='undefined'){
 const zoneResize=new ResizeObserver(zoneInsets);
 zoneResize.observe(byId('dock'));zoneResize.observe(zoneNav)
}
new MutationObserver(()=>{
 if(failed)root.classList.add('zoneFallback');
 if(body.classList.contains('clean'))setActiveZone('')
}).observe(body,{attributeFilter:['class']});
new MutationObserver(()=>{if(failed)root.classList.add('zoneFallback')}).observe(root,{attributeFilter:['data-view']});


// Interactive service stations share the food hall, actor rig and camera with the tour.
let lesson=null,enteringLesson=false,hardware,handCamera=false,frameAt=0;
function markLesson(){
 const active=!!lesson?.active;
 body.classList.toggle('inService',active);
 byId('interactive').setAttribute('aria-pressed',String(active));
 if(active)for(const b of document.querySelectorAll('#switcher [data-mode]'))b.setAttribute('aria-pressed','false')
}
function setCameraBounds(){
 if(!lesson?.active||cam!==liveCam||!cam)return;
 const w=innerWidth,h=innerHeight,{cx,cy,available}=lesson.space(w,h);
 const goal=Math.min(.99,Math.max(.19,available/h));
 cam.aspect=w/h;
 cam.fov=2*Math.atan(Math.tan(18*rad)/goal)/rad;
 cam.setViewOffset(w,h,w/2-cx,h/2-cy,w,h);
 cam.updateProjectionMatrix()
}
function lessonStep(ts){
 if(!lesson||!live||cam!==liveCam||mode!=='flow'||!ready||failed)return;
 const state=lesson.pose(ts);
 if(!state)return;
 if(!hardware)hardware=lesson.rig(T,building,live,recovery);
 const shot=hardware.move(state,ts,lesson.active);
 if(!handCamera||state.moving){
   handCamera=false;
   const c=shot.camera,p=shot.at;
   cam.position.copy(c);control.target.copy(p);cam.lookAt(p);cam.updateMatrixWorld()
 }
 lesson.pin(shot.target.clone().project(cam),state);
 draw()
}
function leaveLesson(){
 if(!lesson?.active)return;
 lesson.hide();markLesson();handCamera=false;frameAt=0;
 hardware?.exit();clearAuto();
 if(ready&&mode==='flow'){
  timeStamp=0;guide='follow';transition=null;liveButtons();label();resize()
 }
}
function openLesson(key){
 if(!lesson)return;
 if(body.classList.contains('opening'))byId('enter').click();
 if(body.classList.contains('clean'))clean(false);
 if(activeZone)setActiveZone('');
 clearAuto();handCamera=false;frameAt=0;
 lesson.show(key,failed);markLesson();
 if(failed){lesson.fallback(sceneData);return}
 if(mode!=='flow'){
  enteringLesson=true;
  try{go('flow',0)}finally{enteringLesson=false}
 }else if(ready){
  label();resize(false);lessonStep(performance.now())
 }
}
const screenTap=new TappedPoint();
function TappedPoint(){
 let start=null;
 stage.addEventListener('pointerdown',e=>{
  if(!lesson?.active||e.button!==0)return;
  start=[e.clientX,e.clientY]
 },true);
 stage.addEventListener('pointerup',e=>{
  if(!start||!lesson?.active||!hardware||!ready)return;
  const dist=Math.hypot(e.clientX-start[0],e.clientY-start[1]);start=null;
  if(dist>5)return;
  const ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),cam);
  if(hardware.hit(ray))lesson.tap()
 },true)
}
window.connectService=(api,start)=>{
 lesson=api;
 byId('interactive').hidden=false;
 byId('interactive').onclick=()=>openLesson();
 if(!body.classList.contains('opening'))openLesson(start);
 else {
  // Default to the guided, hands-on mode as soon as the 3× intro ends.
  addEventListener('tourstart',()=>openLesson(start),{once:true})
 }
 return {
   visit:openLesson,
   resetView(){handCamera=false;if(ready&&lesson.active&&!failed){setCameraBounds();lessonStep(performance.now())}},
   refit(){if(ready&&lesson.active&&!failed)setCameraBounds()},
   end:leaveLesson
 }
};


init()
};

addEventListener('DOMContentLoaded',()=>{if(!window.launched)window.boot(null)})
