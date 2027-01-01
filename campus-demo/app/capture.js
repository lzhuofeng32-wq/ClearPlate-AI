/* Pictures, pending plate IDs and model results stay in memory in this tab.
   Only the explicit weight review can write an entry to the existing ledger. */
;(()=>{
'use strict';
const M=window.MealPair,R=window.TrayReport;
const {svg,btn,clock,fmt,escaped:esc}=R;
const manual=M.roundBook(18),gateway=M.roundBook(30);
const matches=new WeakMap(),supplements=new WeakMap();
const unique=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
const picture=path=>new URL(path,document.baseURI).href;
const files={served:picture('assets/trays/served.jpg'),cleared:picture('assets/trays/cleared.jpg')};
let count=0;
async function image(src){
 const im=new Image();im.src=src;
 try{await im.decode()}catch{throw Error('照片读取失败，请核对图像格式')}
 if(!im.naturalWidth||im.naturalWidth*im.naturalHeight>48000000)throw Error('照片尺寸过大');
 return im
}
function compress(im){
 const scale=Math.min(1,1280/Math.max(im.naturalWidth,im.naturalHeight));
 const c=canvas(Math.max(1,Math.round(im.naturalWidth*scale)),Math.max(1,Math.round(im.naturalHeight*scale)));
 c.getContext('2d').drawImage(im,0,0,c.width,c.height);
 return c.toDataURL('image/jpeg',.9)
}
function infer(shot){
 if(!matches.has(shot)){
  const job=image(shot.photo).then(predict).catch(()=>{matches.delete(shot);return {detections:[],unavailable:true}});
  matches.set(shot,job)
 }
 return matches.get(shot)
}
function beginSample(){
 const tray='HL-02-'+String(311+(count++%9688)).padStart(4,'0');
 return {tray,round:'S'+unique(),origin:'sample'}
}
function sample(row,phase,clear=false){
 const photo=phase==='before'?files.served:clear?files.cleared:samples[0].querySelector('img').src;
 const x=M.shot({phase,round:row.round,origin:'sample',tray:row.tray,photo,g:M.total(phase,clear),
  at:phase==='before'?Date.now():Math.max(Date.now(),(row.before?.at||0)+1)});
 const next={...row,[phase]:x};
 next.key=['sample',next.tray,next.round].join('/');
 return next
}
function afterRows(){
 const list=gateway.rows().filter(r=>r.after);
 return list.sort((a,b)=>b.after.at-a.after.at)
}
function latest(stage){
 return stage==='intake'?gateway.rows().filter(r=>r.before).sort((a,b)=>b.before.at-a.before.at)[0]:afterRows()[0]
}
function canSeeGateway(row){return row?.origin==='gateway'}
function withWeights(row){return supplements.get(row)||row}
function adjust(row,back){
 const d=R.modal(document,'prAdjust','prAdjustTitle'),q=s=>d.querySelector(s);
 d.innerHTML=`<div class="prShell"><header class="prHead"><div><div class="prEyebrow">${esc(row.tray)} · ${R.name(row.origin)}</div><h2 id="prAdjustTitle">核对食物净重</h2></div>
 <button type="button" class="prCross" data-pr="close" aria-label="关闭">${svg('close')}</button></header>
 <div class="prContent"><div class="pcTwo">${['before','after'].map((k,i)=>`<label>${i?'餐后':'餐前'}净重 / g<input type="text" inputmode="decimal" autocomplete="off" id="pc${k}" value="${row[k].g??''}" ${canSeeGateway(row)&&row[k].g!=null?'readonly':''}></label>`).join('')}</div>
 <p class="prExplain">请填写去除空盘、餐具和不可食杂物后的读数。未称重可留空，不能用图片面积换算克数。</p><p role="alert" class="prNote" hidden></p></div>
 <div class="prFoot">${btn('done','确认并对比','check','prSolid')}</div></div>`;
 d.addEventListener('close',()=>{d.remove();back()},{once:true});
 q('[data-pr=close]').onclick=()=>d.close();
 q('[data-pr=done]').onclick=()=>{
  try{
   const av=M.grams(q('#pcafter').value.trim()),bv=M.grams(q('#pcbefore').value.trim());
   const res=M.assess({...row.before,g:bv},{...row.after,g:av});
   if(res.error)throw Error(res.error);
   if(canSeeGateway(row)){
    // Keep the transmitted capture immutable: future heartbeats may repeat
    // the original photo without the operator's supplemental weight.
    const raw=gateway.get(row.key);
    if(!raw)throw Error('网关记录已过期，请重新采集。');
    supplements.set(raw,{...raw,before:{...raw.before,g:bv},after:{...raw.after,g:av},supplemented:true})
   }else{row.before.g=bv;row.after.g=av}
   d.close()
  }catch(err){q('.prNote').hidden=false;q('.prNote').textContent=err.message}
 };
 d.showModal()
}
function openResult(source){
 if(!source)return;
 const row=withWeights(source);
 const retry=()=>openResult(source);
 const edit=!window.pairedTools.existing(row)&&row.before&&row.after&&(row.origin==='manual'||M.result(row).imagesOnly);
 R.show(document,row,{next:()=>openCapture('before'),nextLabel:'返回采集',adjust:edit?()=>adjust(row,retry):null})
}
function openCapture(phase='before'){
 if(el('pcDesk')?.open)return;
 const d=R.modal(document,'pcDesk','pcHeading'),q=s=>d.querySelector(s);
 let current=phase,pending=null,busy=false,request=0,chosen='',input=null,detected='',useTare=false;
 const manualRows=()=>manual.rows().filter(r=>r.before&&!r.after&&Date.now()-r.before.at<M.maxAge);
 const finishedRows=()=>manual.rows().filter(r=>r.after).concat(afterRows()).sort((a,b)=>b.after.at-a.after.at);
 d.innerHTML=`<div class="prShell">
 <header class="prHead">
 <div><div class="prEyebrow"><b>现场采集</b> 同盘配对</div><h2 id="pcHeading">餐前餐后对比</h2></div>
 <div class="prTools" role="group" aria-label="采集阶段">${btn('before','餐前建档','plus')+btn('after','餐后回收','pair')+btn('list','记录','clock')}</div>
 <button class="prCross" data-pr="close" aria-label="关闭采集">${svg('close')}</button></header>
 <div class="prContent">
 <div class="pcGrid">
 <div>
 <div class="pcPreview"><img alt="当前待采集的餐盘" hidden><div>${svg('picture')}<b>添加本次餐盘照片</b><small>俯拍完整餐盘，保持两次方向一致</small></div></div>
 <input type="file" accept="image/png,image/jpeg,image/webp" hidden id="pcFile">
 <div class="pcSources">${btn('file','选择照片','picture')+btn('camera','树莓派相机','video')+btn('current','使用当前图','check')}</div>
 <p id="pcPredict" class="prExplain"></p>
 </div>
 <div class="pcForm">
 <p id="pcTask"></p>
 <label>餐盘编号<input id="pcTray" placeholder="扫描或手输盘号，如 HL-02-0311" maxlength="36" autocomplete="off"></label>
 <div class="pcPrevious" hidden></div>
 <div class="pcTare"><span>重量录入</span><button type="button" data-pr="tare">切换毛重去皮</button></div>
 <div class="pcTwo" id="pcWeights">
 <label><span id="pcMassLabel">食物净重 / g</span><input id="pcMass" inputmode="decimal" type="text" placeholder="未称重可留空" autocomplete="off"></label>
 <label hidden>空盘重 / g<input id="pcEmpty" inputmode="decimal" type="text" placeholder="填写皮重" autocomplete="off"></label></div>
 <p class="prExplain" id="pcWeightHint"></p></div></div>
 <div id="pcRecords" hidden></div>
 <p class="prNote" role="status" hidden></p>
 <div class="pcHint">仅在当前标签页暂存照片，刷新即清除。请在同一页面完成配对。${btn('demo','体验三维模拟','next')}</div>
 </div>
 <div class="prFoot"><span id="pcPending"></span><div class="prFlex"></div>${btn('submit','保存餐前记录','check','prSolid')}</div></div>`;
 const field=q('#pcTray'),mass=q('#pcMass'),empty=q('#pcEmpty'),submit=q('[data-pr=submit]');
 const preview=q('.pcPreview img'),previous=q('.pcPrevious');
 const note=(txt='')=>{q('.prNote').textContent=txt;q('.prNote').hidden=!txt};
 function showGram(){
  q('#pcMassLabel').textContent=useTare?'本次毛重 / g':'食物净重 / g';
  q('[data-pr=tare]').textContent=useTare?'切换净重录入':'切换毛重去皮';
  empty.parentNode.hidden=!useTare;
  let info=useTare?'仅称整只餐盘与食物，扣除同一只空盘的重量。':'已去皮的读数可直接填写。只有照片时，仅提供图像对比。';
  try{
   const g=M.grams(mass.value.trim(),useTare?empty.value.trim():0);
   if(g!=null)info='本次净重 '+fmt(g)
  }catch(err){info=err.message}
  q('#pcWeightHint').textContent=info
 }
 function match(){
  previous.hidden=true;pending=null;
  if(current!=='after')return;
  const rows=manualRows();
  if(field.value.trim()){
   try{pending=manual.active(field.value)}catch{}
  }
  previous.hidden=false;
  if(pending){
   const x=pending.before;
   previous.innerHTML=`<img alt="本盘餐前照片" src="${esc(x.photo)}"><span><b>已找到餐前照片</b>${clock(x.at,true)} · ${fmt(x.g)}</span>`
  }else{
   previous.innerHTML=field.value.trim()?'本盘没有待回收的餐前记录，请核对盘号。':rows.length?'请重新读取盘号，与 '+rows.length+' 份餐前记录匹配。':'当前没有待配对餐盘。未拍餐前照时，请使用单盘录重。'
  }
 }
 function records(){
  const done=finishedRows(),waiting=manualRows();
  q('#pcRecords').innerHTML=[{title:'等待回收',list:waiting},{title:'回收记录',list:done}].map(({title,list})=>`<h3>${title} · ${list.length}</h3>${list.length?list.map(row=>`<button type="button" data-key="${esc(row.key)}"><img src="${esc((row.after||row.before).photo)}" alt=""><span><b>${esc(row.tray)}</b><small>${R.name(row.origin)} · ${clock((row.after||row.before).at,true)} · ${row.before?'餐前 '+fmt(row.before.g):'缺餐前照'}${row.after?' / 餐后 '+fmt(row.after.g):''}</small></span>${row.after?'查看':'回收'}${svg('next')}</button>`).join(''):'<div class="pcNothing">暂无记录</div>'}`).join('')
 }
 function resetImage(){
  request++;chosen='';input=null;detected='';busy=false;submit.disabled=false;
  preview.hidden=true;preview.nextElementSibling.hidden=false;preview.removeAttribute('src');
  q('#pcPredict').textContent=photo&&activeSample<0?'可以选用识别页当前实拍图。':'演示图片与实测分开，实测请重新拍摄或上传。'
 }
 function switchTo(k,keep=false){
  current=k;note();resetImage();
  field.value='';mass.value='';if(!keep){empty.value='';useTare=false}
  q('.pcGrid').hidden=k==='list';submit.hidden=k==='list';q('#pcRecords').hidden=k!=='list';
  q('[data-pr=current]').hidden=!photo||activeSample>=0;
  for(const b of d.querySelectorAll('.prTools button'))b.setAttribute('aria-pressed',String(b.dataset.pr===k));
  q('#pcPending').textContent=manualRows().length+' 盘待回收';
  if(k==='list'){records();return}
  const first=k==='before';
  submit.innerHTML=svg(first?'check':'pair')+(first?'保存餐前记录':'配对并查看结果');
  q('#pcTask').textContent=first?'打好菜后，放稳餐盘、双手离开，再拍照称重。':'先拿走餐具和杂物，在倒掉剩菜之前拍照称重。';
  showGram();match();q('.prContent').scrollTop=0
 }
 async function choose(blob,im=null){
  if(!blob&&!im)return;
  const token=++request;busy=true;submit.disabled=true;note('');
  try{
   const source=im||await imageFile(blob);
   if(token!==request||!d.open)return;
   input=source;chosen=compress(source);preview.src=chosen;preview.hidden=false;preview.nextElementSibling.hidden=true;
   q('#pcPredict').textContent='正在本机识别照片…';
   const inferred=await infer({photo:chosen});
   if(token!==request||!d.open)return;
   detected=[...new Set(inferred.detections.map(d=>d.label))].join('、');
   q('#pcPredict').textContent=inferred.unavailable?'识别暂不可用，可人工核对。':detected?'识别参考 · '+detected:'未识别出可靠类别，请人工核对。'
  }catch(err){if(token===request){resetImage();note(err.message)}}
  finally{if(token===request){busy=false;submit.disabled=false}}
 }
 function commit(){
  if(busy||current==='list')return;
  try{
   const tray=M.trayId(field.value);
   if(!chosen)throw Error('请添加本次拍摄的餐盘照片。');
   const g=M.grams(mass.value.trim(),useTare?empty.value.trim():0);
   const prior=manual.active(tray);
   if(current==='before'&&prior)throw Error('这只餐盘已有待回收记录，请核对编号或切换到餐后回收。');
   if(current==='after'&&!prior)throw Error('找不到这只餐盘的餐前记录。请核对盘号，或退出对比后使用单盘录重。');
   if(current==='after'&&manual.rows().some(r=>r.afterInput&&r.afterInput===input))throw Error('当前图已用于回收，请重新拍摄下一盘。');
   if(current==='after'&&prior?.before.photo===chosen)throw Error('请重新拍摄餐后照片，不能重复使用餐前图。');
   const rec=manual.add({origin:'manual',phase:current,photo:chosen,at:Date.now(),g,tray,round:prior?.round||'M'+unique()});
   if(current==='before'){
    switchTo('after',true);note('已保存 '+tray+' 的餐前照片'+(g==null?'':'和净重 '+fmt(g))+'。用餐后再次读取盘号，倒菜前拍第二张。');
    field.focus()
   }else{
    if(input)rec.afterInput=input;
    d.close();openResult(rec)
   }
  }catch(err){note(err.message);q('.prNote').scrollIntoView({block:'nearest'})}
 }
 field.addEventListener('input',()=>{note();match()});
 field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();match();mass.focus()}});
 for(const i of [mass,empty])i.addEventListener('input',()=>{note();showGram()});
 q('#pcFile').onchange=e=>{choose(e.target.files[0]);e.target.value=''};
 d.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.key){
   const rec=manual.get(b.dataset.key)||gateway.get(b.dataset.key);
   if(!rec)return;
   if(rec.after){d.close();openResult(rec)}
   else{switchTo('after');note('请重新读取 '+rec.tray+' 的盘号，确认本次回收。');field.focus()}
   return
  }
  const key=b.dataset.pr;
  if(['before','after','list'].includes(key)&&current!==key)switchTo(key);
  if(key==='submit')commit();
  if(key==='close')d.close();
  if(key==='demo'){d.close();window.nextSimulatedTour=true;location.hash='tour'}
  if(key==='file')q('#pcFile').click();
  if(key==='current'&&photo&&activeSample<0)choose(null,photo);
  if(key==='camera'){
   const cam=el('camDlg');
   let grabbed=false;
   const take=e=>{
    if(!lastFrame||!cam.open||!d.open)return;
    e.stopImmediatePropagation();grabbed=true;
    const im=lastFrame;stopCam();cam.close();choose(null,im)
   };
   el('take').addEventListener('click',take,true);
   cam.addEventListener('close',()=>{el('take').removeEventListener('click',take,true);if(grabbed&&d.open)field.focus()},{once:true});
   el('camera').click()
  }
  if(key==='tare'){useTare=!useTare;mass.value='';showGram();mass.focus()}
 });
 d.addEventListener('close',()=>{request++;d.remove()},{once:true});
 switchTo(phase);d.showModal()
}
el('pairLaunch').onclick=()=>openCapture(manual.rows().some(r=>r.before&&!r.after&&Date.now()-r.before.at<M.maxAge)?'after':'before');
window.PairDesk={
 beginSample,sample,image,infer,files,latest,openCapture,openResult,
 lookup:k=>manual.get(k)||gateway.get(k),
 matchInput:im=>manual.rows().find(x=>x.afterInput===im),
 withWeights,gateway:s=>gateway.add(s),disconnect:()=>gateway.clear(),
 reviewInDesk(row,review=false){
  location.hash='tray';navigate();
  if(review&&row&&row.before&&row.after){
   openResult(row);
   const button=el('prReport')?.querySelector('[data-pr=save]');
   if(button)button.click()
  }else if(row?.before&&row?.after&&M.result(row).imagesOnly){
   adjust(row,()=>openResult(gateway.get(row.key)||row))
  }else openResult(row)
 }
}
})();
