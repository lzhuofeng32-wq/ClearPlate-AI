// The local book records confirmed weights only. Synthetic trays never enter measured totals.
const isSite=/^https?:$/.test(location.protocol);
const bookKey='hl.confirmed.trays.v1';
const lastMode='hl.active.trays.v1';
const sourceFor=()=>source==='demo'?'demo':way==='sample'?'sample':'live';
const docKey=x=>JSON.stringify([x.date,x.meal,x.window,x.dish]);
let book={revision:-1,records:[],sales:[],updatedAt:new Date().toISOString()},remote=null,remoteType='',notice='',bookError='';
let selectedImage=new WeakMap();
const newID=()=>'tray-'+crypto.randomUUID();
const savedId=img=>selectedImage.get(img);
const entry=img=>book.records.find(({plate})=>plate.id===savedId(img))?.plate;
const only=(b,s)=>b.records.filter(x=>x.sample===s).map(x=>x.plate);
const weighedSales=(b,s)=>b.sales.filter(x=>x.sample===s).map(({sample,...sale})=>sale);
const cartMode=()=>{try{return localStorage.getItem(lastMode)}catch{return ''}};
const remember=value=>{try{localStorage.setItem(lastMode,value)}catch{}};
function combine(b,s,base=remote){
 if(s)base=null;
 const extra=only(b,s);
 if(!extra.length)return base;
 const map=new Map((base?.sales||[]).map(s=>[docKey(s),s]));
 for(const sale of weighedSales(b,s))map.set(docKey(sale),sale);
 const keys=new Set(extra.map(p=>p.id));
 const rows=base?[...base.duplicates,...base.plates].filter(p=>!keys.has(p.id)):[];
 return api.parse({version:1,source:s?'simulation':'live',updatedAt:base&&Date.parse(base.updatedAt)>Date.parse(b.updatedAt)?base.updatedAt:b.updatedAt,plates:rows.concat(extra),sales:[...map.values()]})
}
function predictBook(old,change){
 if(!change)return {...old,records:old.records.filter(r=>!r.sample),sales:old.sales.filter(s=>!s.sample)};
 const {plate,sample,sales}=change;
 const records=old.records.filter(x=>x.plate.id!==plate.id).concat({plate,sample});
 const previous=old.sales.filter(x=>x.sample!==sample||!sales.some(row=>docKey(row)===docKey(x)));
 return {records,sales:previous.concat(sales.map(s=>({...s,sample}))),updatedAt:new Date().toISOString(),revision:old.revision+1}
}
async function localPost(path,data={}){
 const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-HL':'1'},credentials:'same-origin',cache:'no-store',redirect:'error',body:JSON.stringify(data),signal:AbortSignal.timeout(24000)});
 const reply=await res.json().catch(()=>({}));
 if(!res.ok||!reply.ok)throw Object.assign(new Error(reply.error||'本机服务尚未更新，请重新启动智眼识余。'),{code:res.status});
 return reply
}
async function ledger(action,change){
 if(isSite)return localPost('/plates/'+action,change);
 const store=JSON.parse(localStorage.getItem(bookKey)||'null')||book;
 if(action==='snapshot')return store;
 const b=predictBook(store,action==='put'?change:null);
 b.revision=store.revision+1;b.updatedAt=new Date().toISOString();
 combine(b,action==='put'&&change.sample);
 localStorage.setItem(bookKey,JSON.stringify(b));
 return b
}
function useLane(sample){
 const fresh=combine(book,sample);
 way=sample?'sample':remoteType||'tray';live=fresh;
 if(sample)abort();
}
function syncUI(setup){
 const stripe=id('syncStatus'),sampled=only(book,true).length;
 stripe.hidden=setup||source!=='live'||(!sampled&&!notice&&!bookError);
 if(stripe.hidden)return;
 const test=way==='sample';
 stripe.innerHTML=(sampled?' <div class="ixSwitch"><button data-lane="site" aria-pressed="'+!test+'">现场记录</button><button data-lane="sample" aria-pressed="'+test+'">演示盘 '+sampled+'</button></div>':'')+
 '<span>'+esc(bookError||notice||(test?'示例图配手填重量，仅供演示，和现场记录分开统计。':'示例图的称重结果单独展示。'))+'</span>'+
 (test?'<button class="ixLink" data-clear-trials>清空演示盘</button>':'');
}
function changeLane(sample){
 useLane(sample);notice='';status='';config='';metric='co2';chosen='overview';group='all';dish='';filter='7';station='';meal='';scroll.scrollTop=0;repaint();
 remember(sample?'sample':'live');
 if(!sample&&connected)poll()
}
dlg.addEventListener('click',async e=>{
 const lane=e.target.closest('[data-lane]');
 if(lane){try{changeLane(lane.dataset.lane==='sample')}catch(err){bookError=err.message;syncUI(false)}}
 if(e.target.closest('[data-clear-trials]')&&confirm('清空所有示例图录入的演示盘和对应销量？现场实测记录会保留。')){
   try{book=await ledger('clear-samples',{confirm:true});announceBook();window.syncButton();changeLane(false)}
   catch(err){bookError=err.message;syncUI(false)}
 }
});
window.syncButton=()=>{
 const button=id('trayToLive');
 const done=!!entry(photo);
 button.querySelector('span').textContent=done?'修改已同步重量':'录重并同步';
 button.title=done?'更正这一盘，不会重复计数':'确认菜名、手填克数，同步到实时数据'
};
const net=window.BroadcastChannel?new BroadcastChannel('hl.plate.sync.1'):null;
function announceBook(){net?.postMessage(book.revision)}
async function recheck(initial=false){
 try{
  const b=await ledger('snapshot');
  if(b.revision<book.revision||(!initial&&b.revision===book.revision&&!bookError))return;
  book=b;bookError='';
  const preference=cartMode();
  const s=only(b,true).length>0&&(way==='sample'||(!remote&&(!only(b,false).length||initial&&preference==='sample')));
  useLane(s);
  if(initial&&live&&['live','sample'].includes(preference)&&!dlg.open&&!remote)source='live';
  if(!initial)notice='';
  window.syncButton();if(!config)repaint();else{view=calculate();mini()}
 }catch(err){bookError=err.message||'暂时无法读取本机餐盘记录。';if(dlg.open)syncUI(!!config)}
}
if(net)net.onmessage=()=>recheck();
window.addEventListener('focus',()=>{if(!id('weighDlg')?.open)recheck()});
const loadedBook=recheck(true);
async function saveWeighed(input,viaTray=true,replaceBase=false){
 const {plate,sample}=input;
 const previous=book.records.some(p=>p.plate.id===plate.id);
 // Match the server tolerance for floating-point sums at exactly 10 kg.
 if(plate.waste.length>32||A.sum(plate.waste,item=>item.grams)>10000+1e-6)throw Error('单盘最多录入 32 行，总重量不能超过 10 千克。');
 const pending=predictBook(book,input);
 combine(pending,sample,replaceBase?null:remote);
 const now=await ledger('put',input);
 if(replaceBase){stop();remote=null;remoteType=''}
 book=now;bookError='';
 if(source==='demo')saveMode();
 source='live';useLane(sample);status='';pageName='analysis';chosen='overview';metric='co2';unit='co2';
 filter='7';meal='';station='';dish='';group='all';config='';
 lastDate=plate.date;lastMeal=plate.meal;lastWin=plate.window;
 if(!calculate().records.plates.some(x=>x.id===plate.id))filter=plate.date;
 const g=A.sum(plate.waste,item=>item.grams);
 notice=(previous?'本盘已更正':'已同步 1 盘')+' · '+plate.window+' / '+plate.meal+' · '+(g?n(g,2).replace(/\.?0+$/,'')+' g':'光盘')+(sample?' · 仅供演示':'');
 window.syncButton();remember(sourceFor());repaint();announceBook();
 if(viaTray&&photo){
  let thumb='';
  try{
   const c=document.createElement('canvas'),ratio=Math.min(1,800/Math.max(photo.naturalWidth,photo.naturalHeight));
   c.width=Math.round(photo.naturalWidth*ratio);c.height=Math.round(photo.naturalHeight*ratio);
   c.getContext('2d').drawImage(photo,0,0,c.width,c.height);thumb=c.toDataURL('image/jpeg',.86)
  }catch{}
  window.dispatchEvent(new CustomEvent('stationplate',{detail:{sample,id:plate.id,weight:g,time:Date.now(),photo:thumb,origin:sample?'示例盘 · 手动录重':'本页识别 · 手动录重'}}))
 }
 if(viaTray)setTimeout(()=>{
   if(page!=='tray')return;
   location.hash='home';navigate();
   open('analysis',id('analysisWidget'))
 },25)
}
id('trayToLive').onclick=async()=>{
 if(!result||loading||!photo)return;
 const image=photo,detections=result.detections,sample=activeSample>=0;
 const paired=window.PairDesk?.matchInput(image);
 if(paired){window.PairDesk.openResult(paired);return}
 await loadedBook;
 if(photo!==image||page!=='tray')return;
 if(!selectedImage.has(image))selectedImage.set(image,newID());
 const plateId=savedId(image),existing=entry(image)||null;
 let known;
 try{known=sample?weighedSales(book,true):combine(book,false)?.sales||[]}
 catch(err){toast(err.message);return}
 window.showTrayWeigh({id:plateId,detections,image,sample,existing,defaults:{date:existing?.date||lastDate,meal:existing?.meal||lastMeal,window:existing?.window||lastWin},sales:known,
   async onSave({plate,sales}){
     if(image!==photo||!result)throw Error('识别图像已变更，请重新核对。');
     await saveWeighed({plate:{...plate,id:plateId},sales,sample})
   }
 })
};
id('ixNext').onclick=()=>{
 selectedImage=new WeakMap();
 window.syncButton();dlg.close();location.hash='tray';navigate();
 toast('已开始下一盘，可换图、重新采集或继续用当前图片演示。')
};
function context(){
 if(!view)return {source:sourceFor(),scope:'暂无数据',count:0,parts:[]};
 const s=sourceFor();
 return {source:s,scope:[view.start===view.end?view.start:view.start+' 至 '+view.end,meal||'全部餐次',station||'全部窗口',s==='live'?sourceLabel[way]:''].filter(Boolean).join(' · '),count:view.now.count,parts:view.parts.map(p=>({name:p.name,category:p.category,sold:p.sold,days:new Set(p.parts.filter(x=>x.preparedKg>0).map(x=>x.date)).size,rate:p.rate,kg:p.kg,action:p.action})),stamp:view.data.updatedAt}
}
const openAdmin=()=>{window.suiChat?.close();window.showPurchase(context,localPost)};
id('opLaunch').onclick=openAdmin;
id('ixAdmin').onclick=openAdmin;
// Only the confirmed, edible POST-meal mass belongs in the waste ledger.
// Never add a served tray as a second returned tray or infer grams from pixels.
window.pairedTools={
 async sample(row){
  await loadedBook;
  const r=MealPair.result(row);
  if(row.origin!=='sample'||r.error||r.imagesOnly)throw Error('请先完成模拟双拍。');
  const plate={id:MealPair.identity(row),date:window.PlateAnalytics.dayOf(new Date(row.before.at)),meal:'午餐',window:'自选菜区',status:'valid',
    waste:r.clear?[]:MealPair.dishes.map(({dish,category,after})=>({dish,category,grams:after}))};
  await saveWeighed({plate,sales:[],sample:true},false)
 },
 existing(row){return book.records.find(({plate})=>plate.id===MealPair.identity(row))?.plate},
 async review(row,done){
  await loadedBook;
  const r=MealPair.result(row),id=MealPair.identity(row);
  if(row.origin==='sample'||r.error||r.imagesOnly)throw Error('请先核对两次净重。');
  const existing=this.existing(row),image=await window.PairDesk.image(row.after.photo);
  const detections=(await window.PairDesk.infer(row.after)).detections;
  const seen=row.afterInput&&savedId(row.afterInput);
  if(seen&&seen!==id&&entry(row.afterInput))throw Error('这张餐后照片已按单盘录入，请核对原记录。');
  window.showTrayWeigh({id,detections,image,sample:false,existing,sales:combine(book,false)?.sales||[],
   paired:r.remaining,defaults:{date:window.PlateAnalytics.dayOf(new Date(row.before.at)),meal:lastMeal||'午餐',window:lastWin||'自选菜区'},
   async onSave({plate,sales}){
    const sum=plate.waste.reduce((v,w)=>v+Math.round(100*w.grams),0);
    if(sum!==Math.round(r.remaining*100))throw Error('各菜可食餐余合计应等于餐后净重 '+r.remaining+' g，若有骨头或纸巾，请剔除后复称。');
    await saveWeighed({plate:{...plate,id},sales,sample:false},false);
    if(row.afterInput)selectedImage.set(row.afterInput,id);
    window.dispatchEvent(new CustomEvent('stationplate',{detail:{sample:false,id:row.tray,weight:r.remaining,time:row.after.at,photo:row.after.photo,origin:'双拍 · 已核对',pair:row.key}}));
    window.syncButton();done()
   }
  })
 },
 show(row){
  location.hash='home';navigate();
  source='live';useLane(row.origin==='sample');
  open('analysis',id('analysisWidget'))
 }
};

window.dailySnapshot=demo=>demo?sim:combine(book,false);
if(location.hash==='#ops')loadedBook.then(()=>setTimeout(openAdmin,30));


function recipeByWeight(rows){
 const sorted=rows.slice().sort((a,b)=>b.kg-a.kg),pick=sorted.find(x=>x.name===dish)||sorted[0];
 dish=pick.name;
 const affected=Object.create(null);
 for(const p of view.records.plates)if(p.status==='valid')
  for(const name of new Set(p.waste.filter(w=>w.grams>0).map(w=>w.dish)))affected[name]=(affected[name]||0)+1;
 const percent=x=>pct(ratio(x,view.now.kg));
 const label=pick.category==='主食'?'提供大小份，观察添饭需求。':pick.category==='蔬菜'?'先试小份分装、分批出锅，分别收集分量和口感反馈。':'分批少量备餐，核实份量和口味后再调整供应。';
 return `<div class="ixRecipe byMass">
 <section class="ixDishList ixBox"><div class="ixDish ixLabels"><span>菜品 · 按剩余排序</span><span>剩余 / g</span><span>重量占比</span><span>出现盘数</span></div>
 <div id="ixDishScroll">${sorted.map(x=>`<button class="ixDish" data-dish="${esc(x.name)}" aria-pressed="${pick===x}"><span>${esc(x.name)}</span><span>${n(x.kg*1000,1)}</span><span class="ixBarValue">${percent(x.kg)}<i><i style="width:${percent(x.kg)}"></i></i></span><span>${affected[x.name]||0}</span></button>`).join('')}</div></section>
 <section class="ixBox ixDecision"><div class="ixSub"><h3>${esc(pick.name)}</h3><span class="ixBadge adjust">${pick===sorted[0]?'优先复核':'继续观察'}</span></div>
 <p>${pick===sorted[0]?'本期剩余净重最多，':''}占所有可食用剩余的 ${percent(pick.kg)}。</p>
 <div class="ixPair"><div>分称剩余量<b>${n(pick.kg*1000,1)} g</b></div><div>剩余出现率<b>${pct(ratio(affected[pick.name]||0,view.now.count))}</b></div></div>
 <div class="ixPlan"><b>${I('cloche')} 试供建议</b><p>${label}</p><span>暂无同批销量，继续观察，暂缓增供或下架。</span></div></section>
 </div><div class="ixTakeaway">${I('info')}<span>重量占比反映本批剩余的构成。补录同批备餐、售出和样本取餐量，至少积累 3 个供餐日后再判断菜品需求。</span></div>`
}


function singleDayBreakdown(){
 const {now:v,records}=view;
 const date=records.plates.find(p=>p.status==='valid')?.date;
 const CO=metric==='co2',avg=metric==='average',isRate=metric==='clearRate';
 const out=new Map(),factor=new Map(v.cats.map(c=>[c.name,c.factor]));
 if(isRate||!v.kg){
  out.set('光盘',v.clean);
  out.set('有可食剩余',v.count-v.clean)
 }else{
  for(const p of records.plates)if(p.status==='valid')for(const item of p.waste){
   const value=CO?item.grams*factor.get(item.category):avg?item.grams/v.count:item.grams;
   if(value>0)out.set(item.dish,(out.get(item.dish)||0)+value)
  }
 }
 const list=[...out].sort((a,b)=>b[1]-a[1]);
 if(list.length>5)list.push(['其他菜品',A.sum(list.splice(4),x=>x[1])]);
 const unit=isRate||!v.kg?'盘':CO?'g CO₂e':avg?'g / 盘':'g';
 const title=isRate||!v.kg?'光盘与剩余餐盘':CO?'各菜品隐含碳排放':avg?'各菜品盘均剩余':'各菜品剩余净重';
 const sum=A.sum(list,r=>r[1]);
 return `<section class="ixChart ixBox ixSingle"><div class="ixSub"><h3>${title} <small>${unit}</small></h3><small>${dayOf(new Date())===date?'今日':date}</small></div>
 <div class="singleBars">${list.map(([name,x],i)=>`<div><span title="${esc(name)}">${esc(name)}</span><i><i style="width:${pct(ratio(x,list[0][1]))}"></i></i><b>${n(x,isRate||!v.kg?0:1)}</b><span>${pct(ratio(x,sum))}</span></div>`).join('')}</div>
 <div class="ixChartFoot">${n(v.count,0)} 个有效餐盘 · ${isRate||!v.kg?'空盘及仅剩不可食部分计为光盘':'有效样本目前覆盖 1 天，跨日后显示趋势'}</div></section>`
}
