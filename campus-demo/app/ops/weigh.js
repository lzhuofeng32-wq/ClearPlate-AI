/* Tray review. Image pixels never enter the scale calculation. */
;(()=>{
'use strict';
const $=id=>document.getElementById('weigh'+id);
const dlg=$('Dlg'),body=$('Body'),form=$('Form'),list=$('Rows'),clean=$('Clean'),batch=$('Batch'),sales=$('Sales');
const kinds=window.PlateAnalytics?.kinds||['主食','蔬菜','猪肉','牛肉','禽肉','蛋类','水产','豆制品'];
const preset={
 米饭:['米饭','主食','#80defc'],蔬菜:['清炒西兰花','蔬菜','#adf77d'],
 肉类:['红烧肉','猪肉','#ff9e81'],鸡蛋:['炒鸡蛋','蛋类','#ffe073']
};
const val=(el,name)=>el.querySelector('[name="'+name+'"]');
const table=()=>[...list.children];
const info=()=>({date:$('Date').value,meal:$('Meal').value,window:$('Window').value.trim().normalize('NFC')});
const cleanName=el=>el.value.trim().normalize('NFC');
const key=(b,d)=>JSON.stringify([b.date,b.meal,b.window,d]);
const legal=t=>!!t&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>"'&\x60]/u.test(t);
const mealFields=['preparedKg','soldKg','matchedKg'];
let ctx=null,busy=false,cachedSales=new Map(),drafts=new Map();
function hint(msg=''){$('Error').hidden=!msg;$('Error').textContent=msg}
function updateTotal(){
 const inputs=clean.checked?[]:table().map(row=>val(row,'grams'));
 const filled=inputs.filter(el=>el.value!==''&&el.validity.valid);
 // Add in hundredths of a gram, matching the input step at the 10 kg boundary.
 const grams=filled.reduce((sum,el)=>sum+Math.round(Number(el.value)*100),0)/100;
 const over=grams>10000||inputs.some(el=>el.validity.rangeOverflow);
 $('Submit').disabled=busy||over;
 hint(over?'单盘剩余总重不能超过 10,000 克，请核对各项重量。':'');
 $('Grams').textContent=clean.checked?'0':filled.length?grams.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—';
 $('Progress').textContent=clean.checked?'有效光盘':filled.length===inputs.length?'已填完 '+inputs.length+' 项':'已填 '+filled.length+' / '+inputs.length+' 项';
 $('Editor').hidden=clean.checked;$('NoWaste').hidden=!clean.checked;
 return !over
}
function entry(item,det){
 const row=document.createElement('div');
 row.className='twRow twItem';
 row.innerHTML=`<span class="twDetection"><b></b><small></small></span>
   <input name="dish" maxlength="64" placeholder="输入菜名" aria-label="确认菜名" required>
   <select name="category" aria-label="食物主类" required><option value="">选主类</option>${kinds.map(x=>'<option>'+x+'</option>').join('')}</select>
   <label class="twWeight"><input type="number" name="grams" aria-label="剩余净重（克）" min="0" max="10000" step=".01" inputmode="decimal" required placeholder="填重量"><span>g</span></label>
   <button class="icon" type="button" aria-label="移除此菜" title="移除此菜">${icon('close')}</button>`;
 const [sampleName,category,color]=preset[det?.label]||['','','#cde4d8'];
 row.style.setProperty('--tw-dot',color);
 row.querySelector('b').textContent=det?.label||(item?'已核对':'补录');
 row.querySelector('small').textContent=det&&Number.isFinite(det.score)?(Math.max(0,Math.min(1,det.score))*100).toFixed(1)+'%':'';
 val(row,'dish').value=item?.dish??(ctx.sample?sampleName:'');
 val(row,'category').value=item?.category??category;
 val(row,'grams').value=item?.grams??'';
 row.querySelector('button').onclick=()=>{
  if(busy)return;
  if(list.children.length===1){clean.focus();hint('请确认光盘，或保留至少一道菜填写分称重量。');return}
  row.remove();updateTotal();refreshSales()
 };
 list.append(row);
 return row
}
function captureSales(){
 for(const line of sales.children){
  if(!line.dataset.key)continue;
  const record={soldOut:val(line,'soldOut').checked};
  for(const f of mealFields)record[f]=val(line,f).value;
  drafts.set(line.dataset.key,record)
 }
}
function addSale(dish,k){
 const line=document.createElement('div');
 line.className='twSale';line.dataset.key=k;line.dataset.dish=dish;
 const saved=cachedSales.get(k);
 const rec=drafts.get(k)||saved;
 line.innerHTML=`<div><b></b><small>${saved?'已录入':'新增'}</small></div>${mealFields.map((f,i)=>'<label>'+['备餐量','售出量','样本取餐量'][i]+'<input type="number" min="0" max="1000000000" step="any" inputmode="decimal" name="'+f+'" placeholder="kg"></label>').join('')}<label class="twCheck"><input type="checkbox" name="soldOut">售罄</label>`;
 line.querySelector('b').textContent=dish;
 if(rec){
  for(const f of mealFields)val(line,f).value=rec[f]??'';
  val(line,'soldOut').checked=!!rec.soldOut
 }
 sales.append(line)
}
function refreshSales(){
 if(!batch.open||clean.checked)return;
 captureSales();sales.replaceChildren();
 const batchInfo=info();
 const names=new Set(table().map(r=>cleanName(val(r,'dish'))).filter(Boolean));
 for(const name of names)addSale(name,key(batchInfo,name));
 if(!names.size){
  const p=document.createElement('p');p.textContent='请先在上方确认菜名。';sales.append(p)
 }
}
function invalid(el,msg){
 if(sales.contains(el))batch.open=true;
 if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
 hint(msg);return null
}
function read(){
 const meta=info(),waste=[],lines=[],items=new Map();
 if(!$('Date').validity.valid)return invalid($('Date'),'请选择有效的用餐日期。');
 if(!meta.meal)return invalid($('Meal'),'请选择餐次。');
 if(!legal(meta.window))return invalid($('Window'),'请填写窗口名，避免引号或特殊符号。');
 if(!clean.checked){
  for(const row of table()){
   const el=val(row,'grams'),dish=cleanName(val(row,'dish')),category=val(row,'category').value;
   if(!legal(dish))return invalid(val(row,'dish'),'请确认菜名，避免引号或特殊符号。');
   if(!category)return invalid(val(row,'category'),'请选择「'+dish+'」的食物主类。');
   if(!el.validity.valid||el.value==='')return invalid(el,'请填写「'+dish+'」的剩余净重，可填 0 至 10,000 克，最多两位小数。');
   const grams=Number(el.value),seen=items.get(dish);
   if(seen&&seen.category!==category)return invalid(val(row,'category'),'「'+dish+'」的主类不同，请核对后再提交。');
   items.set(dish,{category,grams:(seen?.grams||0)+grams});
   if(grams>0)waste.push({dish,category,grams})
  }
  if(!waste.length)return invalid(clean,'若可食用剩余为 0 克，请勾选光盘确认。');
  captureSales();
  for(const [dish,item] of items){
   const k=key(meta,dish),record=drafts.get(k);
   if(!record)continue;
   const original=cachedSales.get(k);
   if(original&&mealFields.every(f=>String(original[f]??'')===record[f])&&original.soldOut===record.soldOut)continue;
   if(!record.soldOut&&mealFields.every(f=>record[f]===''))continue;
   const a=Number(record.preparedKg),b=Number(record.soldKg),c=Number(record.matchedKg);
   const issue=(f,msg)=>{
    batch.open=true;refreshSales();
    const line=[...sales.children].find(r=>r.dataset.key===k);
    return invalid(line&&val(line,f),'「'+dish+'」'+msg)
   };
   const missing=mealFields.find(f=>record[f]===''||!Number.isFinite(+record[f])||+record[f]<0||+record[f]>1e9);
   if(missing)return issue(missing,'请填写完整供餐数据，或整行留空。');
   if(a<b)return issue('preparedKg','备餐量不能低于售出量。');
   if(b<c)return issue('matchedKg','累计样本取餐量不能超过售出量。');
   if(c*1000+1e-6<item.grams)return issue('matchedKg','累计样本取餐量不能少于本盘剩余净重，请核对千克和克。');
   lines.push({...meta,dish,category:item.category,preparedKg:a,soldKg:b,matchedKg:c,soldOut:record.soldOut})
  }
 }
 return {plate:{id:ctx.id,...meta,status:'valid',waste},sales:lines}
}
function lock(flag){
 busy=flag;
 $('Close').disabled=$('Submit').disabled=body.inert=flag;
 $('Submit').querySelector('span').textContent=flag?'正在同步…':ctx?.paired!=null?'确认分称并同步':ctx?.existing?'更新本盘并查看分析':'同步实时数据并查看分析'
}
form.addEventListener('submit',async ev=>{
 ev.preventDefault();if(busy||!ctx||!updateTotal())return;
 const payload=read();if(!payload)return;
 lock(true);
 try{
  await ctx.onSave(payload);
  dlg.close('saved')
 }catch(err){hint(err?.message||'同步未完成，请核对数据后重试。')}
 finally{lock(false)}
});
form.addEventListener('input',ev=>{
 updateTotal();
 if(['dish','date','window','meal'].includes(ev.target.name))refreshSales()
});
clean.onchange=()=>{updateTotal();refreshSales()};
batch.ontoggle=()=>{
 if(batch.open){
  refreshSales();
  if(!form.contains(document.activeElement)||document.activeElement===batch.querySelector('summary'))batch.scrollIntoView({block:'nearest'})
 }
};
$('Add').onclick=()=>{
 if(busy)return;
 if(list.children.length>=16){hint('每盘最多录入 16 道菜。');return}
 const row=entry();updateTotal();
 val(row,'dish').focus({preventScroll:true});row.scrollIntoView({block:'nearest'})
};
$('Close').onclick=()=>{if(!busy)dlg.close()};
dlg.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});
dlg.addEventListener('click',ev=>{if(busy&&ev.target===dlg)ev.stopImmediatePropagation()},true);
dlg.addEventListener('close',()=>{if(!dlg.open){ctx=null;drafts.clear();cachedSales.clear()}});
window.showTrayWeigh=options=>{
 if(busy||dlg.open)return;
 ctx=options;
 const {existing,defaults={},detections=[],sample,image}=ctx;
 hint();lock(false);
 list.replaceChildren();sales.replaceChildren();batch.open=false;drafts.clear();
 cachedSales=new Map((ctx.sales||[]).map(x=>[key(x,x.dish),x]));
 const meta=existing||defaults;
 $('Date').value=meta.date||window.PlateAnalytics.dayOf(new Date());
 $('Meal').value=meta.meal||'午餐';
 $('Window').value=meta.window||'一号窗口';
 clean.checked=ctx.paired===0||!!existing&&!existing.waste.length;
 const photo=$('Photo'),g=photo.getContext('2d');
 g.clearRect(0,0,photo.width,photo.height);
 photo.hidden=!image;
 if(image){
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  if(w&&h){
   const s=Math.min(photo.width/w,photo.height/h);
   g.drawImage(image,(photo.width-w*s)/2,(photo.height-h*s)/2,w*s,h*s)
  }else photo.hidden=true
 }
 $('Source').textContent=sample?'演示盘':existing?'修改本盘':'现场录入';
 $('Source').classList.toggle('twDemo',!!sample);
 const note=sample?'示例菜名可修改，数据将标为演示。':detections.length?'请核对识别结果并填写实际菜名。':'未识别到可靠类别，请手动补录或确认光盘。';
 $('Hint').textContent=ctx.paired!=null?'双拍 · 本盘餐余 '+ctx.paired+' g。'+(ctx.paired?'请按分称填写各菜克数，合计须与餐余相同。':'请核对光盘。'):note+(existing?' 保存后将更新原记录。':' 请手填可食用剩余净重。');
 if(existing?.waste.length){
  const pool=detections.slice();
  for(const item of existing.waste){
   const i=pool.findIndex(d=>preset[d.label]?.[1]===item.category||d.label==='肉类'&&['猪肉','牛肉','禽肉'].includes(item.category));
   entry(item,i<0?null:pool.splice(i,1)[0])
  }
 }else if(detections.length){for(const d of detections)entry(null,d)}
 else entry();
 updateTotal();dlg.showModal();body.scrollTop=0
};
})();
