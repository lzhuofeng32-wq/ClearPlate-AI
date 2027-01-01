;(()=>{
// Illustrative raw grams per kg of prepared dish, and finished grams per serving.
// A cafeteria can replace these ratios in each draft before saving.
const recipes=new Map([
 ['米饭',[150,['大米',430]]],['小米粥',[200,['小米',110]]],['清炒西兰花',[90,['西兰花',1180]]],
 ['红烧肉',[85,['猪五花肉',1250]]],['酱牛肉',[65,['牛腱肉',1420]]],
 ['香菇滑鸡',[105,['鸡腿肉',940],['鲜香菇',240]]],['番茄炒蛋',[100,['番茄',720],['鸡蛋',460]]],
 ['清蒸鲈鱼',[100,['鲜鲈鱼',1300]]],['芹菜炒豆干',[95,['芹菜',780],['豆干',380]]],
 ['清炒时蔬',[90,['时令青菜',1220]]],['水煮蛋',[55,['鸡蛋',1120]]],
 ['炒鸡蛋',[70,['鸡蛋',1180]]],['五香豆腐',[85,['豆腐',1070]]]
]);
const rnd=x=>Math.round((x+1e-10)*1000)/1000;
function start(c){
 const d=window.PlateAnalytics;
 const date=d.move(d.dayOf(new Date()),1);
 const rows=c.parts.map(r=>{
   const base=r.days&&r.sold!=null?rnd(r.sold/r.days):null;
   const kg=base==null?0:rnd(base*(r.action==='add'?1.05:1));
   const [portion,...mix]=recipes.get(r.name)||[100];
   return {...r,kgWaste:r.kg,portion,base,kg,mix:mix.map(([name,grams])=>({name,grams})),custom:false}
 });
 return {date,scope:c.scope,source:c.source,count:c.count,stamp:c.stamp,rows,reserve:0,stock:new Map(),dirty:false}
}
function calc(p){
 const merged=new Map();
 for(const r of p.rows)for(const ingredient of r.mix){
   const name=ingredient.name,old=merged.get(name)||0;
   merged.set(name,old+r.kg*ingredient.grams/1000)
 }
 const items=[...merged].map(([name,amount])=>{
  const need=rnd(amount),stock=p.stock.get(name)||0;
  return {name,need,stock,buy:rnd(Math.max(0,need*(1+p.reserve/100)-stock))}
 });
 return {date:p.date,scope:p.scope,count:p.count,source:p.source,reserve:p.reserve,items,dishes:p.rows.map(({name,kg})=>({name,kg}))}
}
function verify(p){
 const missing=p.rows.find(row=>row.kg>0&&!row.mix.length);
 if(missing)throw Error('请先为「'+missing.name+'」填写原料配方，或把成品计划设为 0。');
 const s=calc(p);
 if(!s.items.some(x=>x.need>0))throw Error('请先填写明日成品计划，再生成原料清单。');
 if(s.items.some(x=>x.buy>1e7||x.need>1e7))throw Error('数量过大，请核对千克和克的换算。');
 return s
}
const names={demo:'模拟数据',sample:'演示盘',live:'现场记录',mixed:'混合记录'};
function exportPlan(plan){
 const saved=Number.isSafeInteger(plan.id)&&plan.id>0;
 const version=saved?'#'+plan.id:'未保存';
 // Sum line items after applying each ingredient's own stock and reserve.
 const total=key=>rnd(plan.items.reduce((sum,item)=>sum+item[key],0));
 const rows=[
  ['智眼识余 · 采购草稿',plan.date,names[plan.source]],
  ['草稿状态',saved?'已保存':'未保存'],['草稿编号',saved?version:'—'],
  ['保存人',saved?plan.author:'—'],['保存时间',saved?plan.createdAt:'—'],
  ['分析范围',plan.scope],['有效盘数',plan.count],['预留比例',plan.reserve+'%'],
  ['用途','主要原料测算，需复核，未下单'],[],
  ['原料名称','需求量 kg','可用库存 kg','建议采购 kg'],
  ...plan.items.map(i=>[i.name,i.need,i.stock,i.buy]),
  ['原料合计',total('need'),total('stock'),total('buy')],[],
  ['计划菜品','成品 kg'],...plan.dishes.map(d=>[d.name,d.kg])
 ];
 const safe=value=>{
  const s=String(value);
  return '"'+(/^\s*[=+\-@＝＋－＠]/.test(s)?"'":"")+s.replaceAll('"','""')+'"'
 };
 const csv=rows.map(r=>r.map(safe).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='智眼识余-'+names[plan.source]+'-'+plan.date+'-采购草稿-'+version+'.csv';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1200)
}
window.hlPurchase={start,calc,verify,exportPlan,names,rnd}
})();
