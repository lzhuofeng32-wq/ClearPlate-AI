(()=>{
'use strict';
const $=id=>document.getElementById(id), video=$('movie'), intro=$('intro'), title=$('chapterTitle'), sub=$('caption'), facts=$('facts'), scrub=$('scrub'), speeds=$('speeds'), speed=$('rate');
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let phase='opening',started=false,playing=false,raf,last=-1,rate=3,noticeTimeout,leavingTimeout,movieFault=false;
const stages=[
 [0,'基座','tray','FOUNDATION','场地与基座','入口铺装与绿地沿基座展开，<br>勾勒出双层食堂的轮廓。',[[22.5,'米面宽'],[14,'米进深']]],
 [42,'一层','ground','FIRST FLOOR','一层自选厅','取餐后先识别建档，餐后重新称量。<br>取回餐盘，倒净残食再送入空盘带。',[[56,'个餐位'],[3,'台识别设备']]],
 [156,'二层','upper','SECOND FLOOR','二层风味厅','风味档口设有餐前识别台，<br>沿右侧通道可到达餐后识别与回收区。',[[64,'室内餐位'],[8,'露台餐位']]],
 [275,'封顶','cap','FACADE & ROOF','幕墙与屋顶','玻璃幕墙与木格栅围合两层餐厅，<br>屋面设有光伏板和空调机组。',[[2,'层'],[128,'个餐位']]],
 [404,'全貌','building','OVERVIEW','建筑全貌','从入口广场到二层露台，<br>沿着餐线，走进校园食堂。',[[2,'层'],[128,'个餐位']]],
 [528]
];
const items=stages.slice(0,5).map(([f,label,icon],i)=>{
 const btn=document.createElement('button');
 btn.className='segment';btn.setAttribute('aria-label','跳至'+label);
 btn.innerHTML='<span class="bar"><span class="ink"></span></span><span class="label"><svg><use href="#'+icon+'"/></svg>'+label+'</span>';
 btn.onclick=()=>seekFrame(f+.01);
 $('chapters').append(btn);return btn;
});
function note(s,ms=4200){clearTimeout(noticeTimeout);$('notice').textContent=s;noticeTimeout=setTimeout(()=>$('notice').textContent='',ms)}
function seekFrame(frame){if(!movieFault&&video.readyState>0){video.currentTime=Math.max(0,Math.min(527.8,frame))/72;update()}}
function current(f){let i=4;while(i>0&&f<stages[i][0]-.001)i--;return i}
function clock(n){return '00:'+String(Math.floor(n)).padStart(2,'0')}
function update(){
 const f=Math.min(528,video.currentTime*72),i=current(f);
 const [from,short,icon,en,name,description,nums]=stages[i];
 if(i!==last){
  $('no').textContent='0'+(i+1);$('chapterEn').textContent=en;
  title.textContent=name;sub.innerHTML=description;
  facts.innerHTML=nums.map(([n,l])=>'<span><b>'+n+'</b>'+l+'</span>').join('');
  if(last!==-1&&!reduce&&title.animate)document.querySelector('.chapCopy').animate([{opacity:.4,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:330,easing:'ease-out'});
  items.forEach((el,j)=>{el.setAttribute('aria-current',i===j?'true':'false');el.style.setProperty('--fill',j<i?'100%':'0%')});
  last=i;
 }
 const p=Math.max(0,(f-from)/(stages[i+1][0]-from));
 items[i].style.setProperty('--fill',(p*100)+'%');
 scrub.value=Math.round((i+p)*1000);
 const sec=video.currentTime*3/rate;
 $('now').textContent=clock(sec);$('endTime').textContent=clock(Math.ceil(22/rate));
 scrub.setAttribute('aria-valuetext',name+' '+sec.toFixed(1)+' 秒');
}
function frame(){update();if(!video.paused&&phase==='opening')raf=requestAnimationFrame(frame)}
function setButton(on){
 playing=on;if(on)started=true;
 const label=on?'暂停':'播放';
 $('toggle').querySelector('use').setAttribute('href',on?'#pause':'#play');
 $('toggle').title=label;$('toggle').setAttribute('aria-label',label);
 $('bigPlay').hidden=started||on||video.ended||phase!=='opening'||movieFault
}
function close(){speeds.hidden=true;speed.setAttribute('aria-expanded','false')}
const choices=[1,1.5,2,3].map(n=>{
 const b=document.createElement('button');
 b.textContent=n+'×';b.onclick=()=>{setSpeed(n);close();speed.focus({preventScroll:true})};speeds.appendChild(b);return [b,n]
});
function setSpeed(x){
 rate=x;video.defaultPlaybackRate=x/3;video.playbackRate=x/3;
 speed.querySelector('span').textContent=x+'×';
 choices.forEach(([b,n])=>b.setAttribute('aria-pressed',n===rate?'true':'false'));update()
}
speed.onclick=()=>{if(!speeds.hidden)return close();speed.setAttribute('aria-expanded','true');speeds.hidden=false};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.speed'))close()});
document.addEventListener('focusin',e=>{if(!e.target.closest('.speed'))close()});
function play(){
 if(phase!=='opening'||movieFault)return;
 video.muted=true;video.playbackRate=rate/3;
 const p=video.play();
 p?.catch(e=>{if(phase==='opening'&&e.name!=='AbortError'&&!movieFault){showTour()}});
}
function toggle(){if(video.paused)play();else video.pause()}
$('toggle').onclick=video.onclick=toggle;$('bigPlay').onclick=play;
video.addEventListener('playing',()=>{if(phase!=='opening')return video.pause();setButton(true);note('');cancelAnimationFrame(raf);frame()});
video.addEventListener('pause',()=>{cancelAnimationFrame(raf);update();setButton(false)});
video.addEventListener('seeked',update);
video.addEventListener('loadedmetadata',()=>{video.playbackRate=rate/3;update()});
scrub.oninput=()=>{const x=Math.min(+scrub.value/1000,4.9999),i=Math.floor(x);seekFrame(stages[i][0]+(x-i)*(stages[i+1][0]-stages[i][0]))};
function showTour(){
 if(phase!=='opening')return;
 phase='tour';close();video.pause();cancelAnimationFrame(raf);
 $('tour').hidden=false;$('tour').inert=false;intro.inert=true;
 $('enter').hidden=true;$('replay').hidden=movieFault;$('switcher').hidden=false;
 document.body.classList.remove('opening');intro.classList.add('leaving');
 window.dispatchEvent(new Event('tourstart'));
 leavingTimeout=setTimeout(()=>{if(phase==='tour')intro.hidden=true},reduce?0:490);
}
function replay(){
 clearTimeout(leavingTimeout);phase='opening';window.dispatchEvent(new Event('tourpause'));$('tour').inert=true;$('tour').hidden=true;
 $('switcher').hidden=true;$('enter').hidden=false;$('replay').hidden=true;
 document.body.classList.add('light','opening');intro.hidden=false;intro.inert=false;intro.classList.remove('leaving');
 video.currentTime=0;last=-1;update();play()
}
$('enter').onclick=showTour;$('replay').onclick=replay;
video.addEventListener('ended',showTour);video.addEventListener('error',()=>{movieFault=true;setButton(false);note('当前浏览器不支持开场视频，正进入漫游');setTimeout(showTour,1400)});
document.addEventListener('keydown',e=>{
 if(phase!=='opening'||e.ctrlKey||e.altKey||e.metaKey)return;
 if(e.key==='Escape'){if(!speeds.hidden)close();else if(!document.fullscreenElement)showTour();return}
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
 if(e.target.tagName!=='INPUT'&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){e.preventDefault();seekFrame(video.currentTime*72+(e.key==='ArrowLeft'?-36:36))}
});
const root=document.documentElement,expand=$('expand');
if(!document.fullscreenEnabled&&!document.webkitFullscreenEnabled)expand.hidden=true;
expand.onclick=async()=>{
 try{if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
 else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root)}
 catch{expand.hidden=true}
};
for(const ev of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(ev,()=>{
 const on=document.fullscreenElement||document.webkitFullscreenElement;
 expand.title=on?'退出全屏':'全屏';expand.setAttribute('aria-label',expand.title);
 expand.querySelector('use').setAttribute('href',on?'#min':'#max')
});
window.read64=(id)=>{
 const el=$(id),s=el.textContent.trim();el.remove();
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 const raw=atob(s),n=raw.length,out=new Uint8Array(n);
 for(let j=0;j<n;j++)out[j]=raw.charCodeAt(j);
 return out;
};
video.src=URL.createObjectURL(new Blob([read64('filmSrc')],{type:'video/mp4'}));
setSpeed(3);video.muted=true;
if(!reduce)play();else showTour();
})();
