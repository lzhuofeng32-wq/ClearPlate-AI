/* All totals use valid plate records, including empty plates. Only matched cohorts enter dish return rates. */
;(()=>{
'use strict';
const meals=['早餐','午餐','晚餐'];
const colors=['#f6cf82','#a8e879','#ef947c','#faaf64','#6edbc5','#ebd78a','#7dbaff','#bda3ef'];
const kinds=['主食','蔬菜','猪肉','牛肉','禽肉','蛋类','水产','豆制品'];
const coeffs=Object.fromEntries(kinds.map((k,i)=>[k,[1.016,.266,5.134,5.134,3.784,2.890,7.029,.832][i]]));
const round=n=>Math.round(n*1000)/1000;
const ratio=(a,b)=>b>0?a/b:null;
const dayOf=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const move=(date,n)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return dayOf(d)};
const key=x=>JSON.stringify([x.date,x.meal,x.window,x.dish]);
const sum=(rows,fn)=>rows.reduce((a,x)=>a+fn(x),0);
function demo(){
 const plates=[],sales=[],end=move(dayOf(new Date()),-1);
 let seed=1586;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const dishes=[
 // dish, food group, mean grams served per diner, leftover fraction, sell-through, occurrence
 ['米饭',0,168,.16,.924,.34],['清炒西兰花',1,65,.217,.932,.255],
 ['红烧肉',2,36,.115,.825,.105],['酱牛肉',3,21,.084,.903,.09],
 ['香菇滑鸡',4,51,.039,.985,.064],['番茄炒蛋',5,56,.056,.975,.094],
 ['清蒸鲈鱼',6,31,.069,.85,.105],['芹菜炒豆干',7,19,.246,.508,.122]
 ];
 let seq=1;
 for(let d=0;d<14;d++)for(let m=0;m<3;m++)for(let w=0;w<2;w++){
   const info={date:move(end,d-13),meal:meals[m],window:['一号窗口','二号窗口'][w]};
   const n=Math.round(([74,151,115][m]+rand()*33)*(w?.84:1)*(d%7>4?.78:1));
   const rows=Array.from({length:n},()=>({id:'P'+seq++,...info,status:'valid',waste:[]}));
   const trial=m===1&&!w,now=d>=7;
   const shift=[1.11,.94,1.04,.83,.96,.87,1.02][d%7]*(now?.92:1.075)*(m===2?1.07:1);
   const menu=m?dishes:[['小米粥',0,142,.126,.9,.24],['清炒时蔬',1,48,.199,.777,.13],['水煮蛋',5,39,.044,.963,.076],['五香豆腐',7,28,.112,.835,.107]];
   const lines=menu.map(([dish,i,portion,loss,through,hits])=>{
     let matchedKg=round(n*portion*(.88+rand()*.23)/1000);
     if(i===0&&trial&&now)matchedKg=round(matchedKg*.95);
     const soldKg=(trial&&i===1&&d===13)?24:round(matchedKg*(1.94+rand()*.31));
     const soldOut=through>.96&&(d+m+w+i)%3===0;
     const preparedKg=soldOut?soldKg:round(soldKg/Math.min(.995,through+rand()*.06-.03));
     sales.push({...info,dish,category:kinds[i],preparedKg,soldKg,matchedKg,soldOut});
     const weight=matchedKg*loss*1000*shift*(.84+rand()*.32);
     return {dish,category:kinds[i],total:weight,frequency:trial&&i===0?(now?.424:.345):hits*(.87+rand()*.28)}
   });
   const wanted=trial?n*((now?67:74)+[3,-3,2,-2,0,-1,1][d%7]):null;
   const factor=trial?wanted/sum(lines,l=>l.total):1;
   let left=wanted;
   for(const [index,line] of lines.entries()){
     const shuffled=rows.slice();
     for(let t=shuffled.length-1;t>0;t--){let j=Math.floor(rand()*(t+1));[shuffled[t],shuffled[j]]=[shuffled[j],shuffled[t]]}
     const picks=shuffled.slice(0,Math.max(1,Math.round(line.frequency*n)));
     let total=(trial&&index===lines.length-1)?left:Math.round(line.total*factor);
     left-=total;
     for(let i=0;i<picks.length;i++){
       const amount=(i===picks.length-1)?total:Math.max(1,Math.round(total/(picks.length-i)*(.62+rand()*.76)));
       picks[i].waste.push({dish:line.dish,category:line.category,grams:amount});total-=amount
     }
   }
   for(let i=0;i<1+Math.floor(rand()*4);i++)plates.push({id:'P'+seq++,...info,status:i?'pending':'invalid',waste:[]});
   if((m+w+d)%2===0)plates.push({...rows[0],status:'pending',waste:[]});
   plates.push(...rows)
 }
 return {version:1,source:'simulation',updatedAt:new Date().toISOString(),plates,sales}
}
function slice(data,range){
 const match=p=>p.date>=range.start&&p.date<=range.end&&(!range.meal||range.meal===p.meal)&&(!range.window||range.window===p.window);
 return {plates:data.plates.filter(match),duplicates:data.duplicates.filter(match),sales:data.sales.filter(match)}
}
function summarize(set){
 const cats=kinds.map((name,i)=>({name,color:colors[i],kg:0,co2:0,hits:0,factor:coeffs[name]}));
 const valid=set.plates.filter(p=>p.status==='valid');
 let kg=0,co2=0,clean=0,rice=0,riceKg=0;
 for(const p of valid){
   const flags=new Set();let isRice=false;
   for(const it of p.waste){
     const c=cats[kinds.indexOf(it.category)],weight=it.grams/1000;
     if(!weight)continue;
     if(it.dish==='米饭'){isRice=true;riceKg+=weight}
     kg+=weight;c.kg+=weight;co2+=weight*c.factor;c.co2+=weight*c.factor;flags.add(c)
   }
   if(!flags.size)clean++;
   for(const c of flags)c.hits++;
   if(isRice)rice++
 }
 const count=valid.length,pending=set.plates.filter(p=>p.status==='pending').length,duplicate=set.duplicates.length,invalid=set.plates.length-count-pending;
 const sold=sum(set.sales,s=>s.soldKg),prepared=sum(set.sales,s=>s.preparedKg);
 const riceSales=set.sales.filter(s=>s.dish==='米饭');
 return {kg:count?kg:null,co2:count?co2:null,cats,clean,count,rice,riceKg:count?riceKg:null,riceRate:ratio(rice,count),riceAvg:ratio(riceKg*1000,count),
   average:ratio(kg*1000,count),carbonAvg:ratio(co2*1000,count),clearRate:ratio(clean,count),validRate:ratio(count,count+invalid+pending+duplicate),invalid,pending,duplicate,
   samples:count+invalid+pending+duplicate,sold,prepared,unsold:set.sales.length?prepared-sold:null,riceUnsold:riceSales.length?sum(riceSales,r=>r.preparedKg-r.soldKg):null}
}
function recommendations(data){
 const batches=new Map(),byDish=new Map(),validByBatch=new Set();
 const batch=(s)=>JSON.stringify([s.date,s.meal,s.window]);
 function touch(s){
   const id=key(s);
   if(!batches.has(id))batches.set(id,{...s,kg:0,matchedKg:s.matchedKg??null});
   return batches.get(id)
 }
 for(const s of data.sales)touch(s);
 for(const p of data.plates)if(p.status==='valid'){
   validByBatch.add(batch(p));
   for(const item of p.waste)touch({...item,date:p.date,meal:p.meal,window:p.window}).kg+=item.grams/1000
 }
 for(const item of batches.values()){
   if(!byDish.has(item.dish))byDish.set(item.dish,[]);
   byDish.get(item.dish).push(item)
 }
 const list=[];
 for(const [name,parts] of byDish){
   const each=parts.filter(s=>s.preparedKg>0);
   const sold=sum(each,s=>s.soldKg),prepared=sum(each,s=>s.preparedKg),kg=sum(parts,s=>s.kg);
   const matched=each.filter(s=>s.matchedKg>0&&validByBatch.has(batch(s)));
   const tracked=sum(matched,s=>s.matchedKg),trackedKg=sum(matched,s=>s.kg);
   const rate=ratio(trackedKg,tracked),sell=ratio(sold,prepared),out=matched.filter(s=>s.soldOut===true).length;
   const days=new Set(matched.map(s=>s.date)).size;
   const poor=new Set(matched.filter(s=>s.soldKg/s.preparedKg<.65&&s.kg/s.matchedKg>=.18).map(s=>s.date)).size;
   const available=rate!=null&&matched.length===each.length&&parts.every(p=>p.preparedKg>0);
   let action='observe',reason='需要同批次的供餐、销量和按菜分称数据。',plan='先核对菜名，把取餐重量和分称数据匹配到同一批有效餐盘。';
   if(available){
     if(days<3){reason='目前只有 '+days+' 个可比供餐日，暂不调整常规菜单。';plan='至少积累 3 个供餐日，再判断是否有稳定的需求变化。'}
     else if(name==='米饭'){
       action='adjust';reason='主食要兼顾吃饱和适量，先用不同分量验证。';plan='标准份与小份并行，暂不减采购。分开记录添饭等待时间、剩饭净重和后厨未售量。'
     }else if(poor>=3&&sell<.65&&rate>=.18){
       action='remove';reason=poor+' 天同时出现售出率低于 65% 和剩余率不低于 18%。';plan='建议从下一轮常规菜单暂时调出，先核对时段与师生反馈，再用同类菜小批量试供。'
     }else if(sell>=.93&&rate<=.07&&out>0){
       action='add';reason='售出率高，取走的菜大多吃完了，期间有 '+out+' 个批次售罄。';plan='下一批先增供 5%，临近高峰再补。观察售罄时间与后厨余量，一周后复查。'
     }else if(rate>=.14){
       action='adjust';reason=sell>=.85?'销量不错，但取餐后剩余较多。':'餐后剩余率达到 14%，需要先查清原因。';
       plan=name.includes('西兰花')?'试行小份分装、分批快炒。分别询问分量和口感，复查分称重量后再决定采购量。':'先试小份和分批出锅，收集口味反馈。用同餐次的剩余率评估改动。'
     }else if(sell<.75){action='adjust';reason='售出率低于 75%，存在备多的风险。';plan='先减少首批出锅量，保留高峰时段的机动补菜量。'}
     else{action='keep';reason='暂无足够信号支持增供或调出。';plan='维持当前供量，留意售罄时点，每周对照餐后剩余和未售量。'}
   }
   list.push({name,category:parts[0].category,sold:each.length?sold:null,prepared:each.length?prepared:null,kg,tracked:tracked||null,rate,sell,days,out,matched:matched.length,total:each.length,action,reason,plan,available,parts})
 }
 const rank=['add','adjust','remove','keep','observe'];
 return list.sort((a,b)=>rank.indexOf(a.action)-rank.indexOf(b.action)||(a.name==='米饭'?1:b.name==='米饭'?-1:0)||(b.sold||0)-(a.sold||0))
}
window.PlateAnalytics={demo,slice,summarize,recommendations,meals,kinds,dayOf,move,ratio,sum};
})();


;
