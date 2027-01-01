/* The same comparison is used by the simulated belt and the capture desk. */
;(()=>{
'use strict';
const M=window.MealPair;
const fmt=x=>x==null?'待补录':x.toLocaleString('zh-CN',{maximumFractionDigits:2})+' g';
const pct=value=>(value*100).toFixed(1)+'%';
const escaped=s=>String(s??'').replace(/[<>&"']/g,x=>'&#'+x.charCodeAt(0)+';');
const symbols={
 close:'M6 6l12 12M6 18 18 6', pair:'M3 5h7v14H3zM14 5h7v14h-7z',
 swipe:'M3 5h18v14H3zM12 2v20M8 10l-2 2 2 2m8-4 2 2-2 2',
 marks:'M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5M9 9h6v6H9z',
 next:'M4 12h16m-6-6 6 6-6 6',check:'M5 12l4 4L19 6',back:'M20 12H4l6-6m-6 6 6 6',
 scale:'M4 5h16l1 15H3zM7 9q5-3 10 0l-2 5H9zM12 14l2-4',
 picture:'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M13 9h1',video:'M3 6h12v12H3zM15 10l6-3v10l-6-3',
 plus:'M5 12h14M12 5v14',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2'
};
const svg=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[k]}"/></svg>`;
const clock=(v,seconds=false)=>new Date(v).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:seconds?'2-digit':undefined,hour12:false});
const name=x=>x==='sample'?'模拟样例':x==='manual'?'手动采集':'网关采集';
function btn(doWhat,label,ico,css=''){
 return `<button type="button" class="prButton ${css}" data-pr="${doWhat}">${ico?svg(ico):''}${label}</button>`
}
function modal(doc,id,heading){
 const d=doc.createElement('dialog');d.className='prDialog';d.id=id;
 d.setAttribute('aria-labelledby',heading);
 d.addEventListener('click',e=>{
  if(e.target!==d)return;
  const r=d.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()
 });
 d.addEventListener('keydown',e=>e.stopPropagation());
 d.addEventListener('wheel',e=>e.stopPropagation(),{passive:true});
 doc.body.append(d);
 return d
}
function shot(row,first){
 const x=first?row.before:row.after;
 const label=first?'餐前':'餐后',stage=row.origin!=='sample'&&x?.at?clock(x.at,true):first?'取餐完成':'回收前';
 return `<figure class="prFrame" data-phase="${first?'before':'after'}">
 <div class="prFrameMedia">${x?.photo?`<img alt="${label}餐盘" draggable="false" src="${escaped(x.photo)}">`:'<div class="prAbsent">暂无'+label+'图像</div>'}</div>
 <figcaption><b>${label}</b><span>${stage}</span><strong>${x?fmt(x.g):'—'}</strong></figcaption>
 </figure>`
}
function dishLegend(out,expand){
 return `<details class="prRecipe"${expand?' open':''}><summary>四格餐盘明细 <span>演示分称 · 克</span></summary>
 <div class="prTable"><div class="prRow"><span>菜品</span><span>餐前</span><span>估计吃掉</span><span>剩余</span></div>
 ${M.dishes.map(d=>{const rest=out.clear?0:d.after;return `<div class="prRow"><b>${d.dish}</b><span>${d.before}</span><span>${d.before-rest}</span><strong>${rest}</strong></div>`}).join('')}</div></details>`
}
function metrics(out){
 if(out.error||out.imagesOnly)return `<p class="prMessage">${escaped(out.error||out.notice)}</p>`;
 return `<section class="prSummary" aria-label="餐前与餐后称重结果">
 <div class="prMetrics">
 <div><span>取餐净重</span><strong>${out.served}<small> g</small></strong></div>
 <div><span>估计吃掉 <i>${pct(out.ratio)}</i></span><strong>${out.eaten}<small> g</small></strong></div>
 <div><span>餐后剩余 <i>${out.clear?'光盘':pct(1-out.ratio)}</i></span><strong>${out.remaining}<small> g</small></strong></div>
 </div>
 <div class="prMeter" aria-hidden="true"><i style="width:${100*out.ratio}%"></i></div></section>`
}
function maskLayer(doc,frame,prediction){
 const mask=prediction.mask,boxes=prediction.detections;
 const canvas=doc.createElement('canvas');
 canvas.width=224;canvas.height=224;canvas.className='prMask';
 const c=canvas.getContext('2d'),buf=c.createImageData(224,224);
 for(let i=0;i<mask.length;i++){
  if(!mask[i])continue;
  const border=!mask[i-1]||!mask[i+1]||!mask[i+224]||!mask[i-224];
  buf.data.set([border?224:106,255,138,border?250:72],i*4)
 }
 c.putImageData(buf,0,0);
 frame.append(canvas);
 for(const box of boxes){
  const mark=doc.createElement('span');mark.className='prBox';
  const label=doc.createElement('b');label.textContent=box.label;mark.append(label);
  Object.assign(mark.style,{left:100*box.x+'%',top:100*box.y+'%',width:100*box.w+'%',height:100*box.h+'%',color:tint(box)});
  frame.append(mark)
 }
}
function show(doc,row,opt={}){
 const out=M.result(row),sample=row.origin==='sample',valid=!out.error&&!out.imagesOnly;
 const d=modal(doc,'prReport','prHeading');
 const both=!!(row.before?.photo&&row.after?.photo);
 const q=sel=>d.querySelector(sel);
 d.innerHTML=`<div class="prShell">
 <header class="prHead">
 <div><div class="prEyebrow"><b class="${sample?'prDemo':''}">${name(row.origin)}${row.supplemented?' · 补录':''}</b>${escaped(row.tray)}</div><h2 id="prHeading">餐前餐后对比</h2></div>
 <div class="prTools" role="group" aria-label="照片查看方式">
 ${both?btn('pair','并排','pair')+btn('swipe','滑动对比','swipe'):''}${row.before?.photo||row.after?.photo?btn('marks','识别标注','marks'):''}
 </div>
 <button type="button" class="prCross" data-pr="close" aria-label="关闭对比">${svg('close')}</button>
 </header>
 <div class="prContent">
 <div class="prImages">${shot(row,true)}${shot(row,false)}
 <div class="prSplit" hidden><span>‹ ›</span></div>
 <input class="prSwipe" type="range" min="0" max="100" value="50" aria-label="滑动对比餐前与餐后图像" hidden></div>
 <div class="prCaption" hidden></div>
 ${metrics(out)}
 ${sample&&valid?dishLegend(out,doc.documentElement.clientHeight>=925):''}
 <div class="prExplain">${sample?'照片和克数为模拟示例。':'照片仅供核对。'}${valid?'估计食用量＝餐前净重 − 餐后净重。添餐、分食或混入杂物会影响结果。':''}</div>
 <p role="status" class="prNote" hidden></p>
 </div>
 <footer class="prFoot">${opt.adjust&&both?btn('adjust','核对净重','scale'):''}${opt.next?btn('next',opt.nextLabel||'下一盘','plus'):''}<div class="prFlex"></div>
 ${valid?btn('save',sample?'同步到演示数据':'核对分称并同步','check','prSolid'):btn('close','返回','back','prSolid')}
 </footer></div>`;
 const images=q('.prImages'),split=q('.prSplit'),range=q('.prSwipe'),caption=q('.prCaption');
 const note=(txt='')=>{q('.prNote').textContent=txt;q('.prNote').hidden=!txt};
 const save=q('[data-pr=save]');
 let marked=false,drawn=false,current='',working=false;
 function saved(){
  if(!save)return;
  save.innerHTML=svg('next')+'查看数据分析';
  save.dataset.pr='analysis';
  note(sample?'这盘餐余已计入演示盘，未写入现场统计。':'这盘餐余已同步到现场记录。')
 }
 if(valid&&window.pairedTools?.existing(row))saved();
 function slide(){
  images.style.setProperty('--split',range.value+'%');
  range.setAttribute('aria-valuetext','左侧餐前 '+range.value+'%，右侧餐后 '+(100-Number(range.value))+'%')
 }
 range.addEventListener('input',slide);slide();
 function annotateBox(){
  for(const img of d.querySelectorAll('.prFrameMedia img')){
   if(!img.naturalWidth)continue;
   const p=img.parentNode;
   const scale=Math.min(p.clientWidth/img.naturalWidth,p.clientHeight/img.naturalHeight);
   const w=scale*img.naturalWidth,h=scale*img.naturalHeight;
   const marks=p.querySelector('.prOverlay');
   if(marks)Object.assign(marks.style,{width:w+'px',height:h+'px'})
  }
 }
 const ro=new ResizeObserver(annotateBox);
 for(const img of d.querySelectorAll('.prFrameMedia img')){
  ro.observe(img);img.addEventListener('load',annotateBox);
  img.addEventListener('error',()=>note('照片读取失败，请核对图像或重新采集。'))
 }
 async function select(key){
  current=key;
  const swipe=key==='swipe';marked=key==='marks';
  for(const b of d.querySelectorAll('.prTools button'))b.setAttribute('aria-pressed',String(b.dataset.pr===key));
  images.classList.toggle('prSlide',swipe);images.classList.toggle('prMarked',marked);
  range.hidden=split.hidden=!swipe;
  caption.hidden=key==='pair';
  caption.textContent=swipe?'左右拖动分界线，左侧为餐前，右侧为餐后。':drawn?'U-Net 分割与 YOLO 识别结果仅作参考，请核对类别。':'正在本机识别餐盘…';
  if(!marked||drawn||working)return;
  working=true;
  try{
   const results=[];
   for(const phase of ['before','after']){
    if(!row[phase]?.photo)continue;
    const model=await window.PairDesk.infer(row[phase]);
    if(!d.isConnected)return;
    if(model.unavailable)throw Error('识别模型未加载完成，请稍后重试。');
    results.push({phase,model})
   }
   for(const {phase,model} of results){
    const layer=doc.createElement('div');layer.className='prOverlay';
    maskLayer(doc,layer,model);
    q('[data-phase='+phase+'] .prFrameMedia').append(layer)
   }
   drawn=true;annotateBox();
   if(current==='marks')caption.textContent='U-Net 分割与 YOLO 识别结果仅作参考，请核对类别。'
  }catch(err){if(current==='marks')caption.textContent=err.message}
  finally{working=false}
 }
 d.addEventListener('click',async e=>{
  const key=e.target.closest('button')?.dataset.pr;
  if(!key)return;
  if(['pair','swipe','marks'].includes(key))return select(key);
  if(key==='close')d.close();
  if(key==='adjust'||key==='next'){d.returnValue=key;d.close();opt[key]()}
  if(key==='analysis'){d.returnValue=key;d.close();window.pairedTools.show(row)}
  if(key==='save'&&!save.disabled){
   save.disabled=true;note('');
   try{
    if(sample){await window.pairedTools.sample(row);saved()}
    else{
     const complete=()=>{row.saved=true;saved()};
     if(doc!==document){
      window.PairDesk.reviewInDesk(row,true);
      return
     }
     await window.pairedTools.review(row,complete)
    }
   }catch(error){note(error.message)}
   finally{save.disabled=false}
  }
 });
 d.addEventListener('close',()=>{ro.disconnect();d.remove();opt.exit?.(d.returnValue)},{once:true});
 select('pair');d.showModal()
}
window.TrayReport={show,svg,btn,modal,fmt,escaped,clock,name}
})();
