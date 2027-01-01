;(() => {
'use strict';
const A = window.PlateAnalytics;
const fmt = (x,d=0) => Number.isFinite(x) ? x.toLocaleString('zh-CN',{maximumFractionDigits:d}) : '—';
const pct = x => Number.isFinite(x) ? fmt(x*100,1)+'%' : '—';
const mass = kg => fmt(kg,kg<1?3:2);
const esc = text => String(text??'').replace(/[<>&"']/g,ch=>'&#'+ch.charCodeAt(0)+';');
const ico = name => '<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const modes = {average:['盘均剩余','g',x=>fmt(x,1)],kg:['餐余净重','kg',mass],count:['回收盘数','盘',fmt]};
const selected = new WeakMap(), previous = new WeakMap();
function byMeal(summary,key) {
 const [metric,unit,format] = modes[key];
 const ceiling = Math.max(.00001,...summary.map(s=>s[key]||0));
 return summary.map((s,i)=>{
   const val=s.count?format(s[key]):'—', info=s.count?(key==='count'?mass(s.kg)+' kg':fmt(s.count)+' 盘'):'暂无记录';
   const h=s.count?s[key]/ceiling*100:0;
   return `<div class="dyColumn" aria-label="${A.meals[i]}，${metric} ${val} ${unit}，${info}">
    <div class="dyPlot"><i style="height:${h}%"><b>${val}${s.count?' '+unit:''}</b></i></div>
    <span>${A.meals[i]}</span><small>${info}</small>
   </div>`
 }).join('')
}
function ranking(parts,total) {
 if(!parts.length)return '<div class="dyEmpty">'+ico('cleanplate')+(total===0?'已确认餐盘全部光盘':'暂无确认的剩余记录')+'</div>';
 return parts.slice(0,4).map(({name,kg},i)=>`<div class="dyDish">
   <i>0${i+1}</i><div><span title="${esc(name)}">${esc(name)}</span><em><i style="width:${100*kg/total}%"></i></em></div>
   <b>${mass(kg)} kg</b><small>${pct(kg/total)}</small>
 </div>`).join('')
}
function guidance(lead,total,count) {
 if(!count)return '在「餐盘识别」确认净重，或在「数据分析」接入现场快照。演示盘单独统计。';
 if(!lead)return '已确认的餐盘均为光盘。继续记录各餐次，结合备餐余量安排下一批出餐。';
 if(count<3)return '目前只确认了 '+count+' 盘，继续记录其他餐盘，暂缓调整菜单。';
 const cue=lead.category==='主食'?'下一餐可试供小份，允许按需添饭。':'可先询问分量和口味，再试行分批少量出餐。';
 return `${esc(lead.name)}占餐余净重的 ${pct(lead.kg/total)}。${cue}`
}
function tile(symbol,label,value,unit,sub) {
 return `<div><span>${ico(symbol)}${label}</span><strong>${value}<small>${unit}</small></strong><small>${sub}</small></div>`
}
window.renderDaily = (element,state) => {
 const demo=!!state.demo;
 let data=null,unavailable=false;
 try { data=window.dailySnapshot(demo) } catch { unavailable=true }
 data??={plates:[],sales:[],duplicates:[]};
 const today=A.dayOf(new Date()),day=demo?data.plates.reduce((d,p)=>p.date>d?p.date:d,'')||today:today;
 const range={start:day,end:day};
 const daily=A.slice(data,range),s=A.summarize(daily);
 const summary=A.meals.map(meal=>A.summarize(A.slice(daily,{...range,meal})));
 const dishes=A.recommendations(daily).filter(row=>row.kg>0).sort((a,b)=>b.kg-a.kg);
 const hasSales=daily.sales.length>0,sell=A.ratio(s.sold,s.prepared);
 const supply=(label,kg)=>`<span><span>${label}</span> <strong>${mass(hasSales?kg:null)}</strong> kg</span>`;
 const hasPlates=!!s.count||!!s.samples;
 const mode=selected.get(element)||'average';
 const html=`<section class="dyWrap" aria-label="经营与餐余情况">
   <div class="dyMetrics">
    ${tile('users','当前就餐',fmt(state.diners),'人',state.diners==null?'等待客流数据':demo?'模拟在餐人数':'现场在餐人数')}
    ${tile('pertray','有效回收',fmt(hasPlates?s.count:null),'盘',hasPlates?'待确认 '+fmt(s.pending)+' 盘':'等待餐盘确认')}
    ${tile('scale','餐余净重',mass(s.kg),'kg','盘均 '+fmt(s.average,1)+' g')}
    ${tile('cleanplate','光盘率',pct(s.clearRate),'','光盘 '+fmt(hasPlates?s.clean:null)+' 盘')}
   </div>
   <div class="dySale">
    <div><b>${ico('cloche')} 供餐</b>${supply('备餐',s.prepared)}${supply('售出',s.sold)}${supply('未售',s.unsold)}</div>
    <div><i><i style="width:${100*(sell||0)}%"></i></i><span>售出率 <strong>${pct(sell)}</strong></span></div>
   </div>
   <div class="dyCharts">
    <div>
     <div class="dyHead"><h3>餐次对比</h3><div role="group" aria-label="切换餐次对比指标">${Object.entries(modes).map(([k,[label]])=>`<button type="button" data-daily-mode="${k}" aria-label="${label}" title="${label}" aria-pressed="${mode===k}">${label.slice(0,2)}</button>`).join('')}</div></div>
     <div class="dyBars">${byMeal(summary,mode)}</div>
    </div>
    <div>
      <div class="dyHead"><h3>餐余最多的菜品</h3><small>净重 · 占比</small></div>
      <div class="dyRank">${ranking(dishes,s.kg)}</div>
    </div>
   </div>
   <div class="dyAdvice">${ico('leaf')}<b>${s.count?'减浪费建议':'记录提示'}</b><span>${unavailable?'餐盘记录读取失败，请在数据分析中检查快照。':guidance(dishes[0],s.kg,s.count)}</span></div>
   <div class="dyNote">${demo?'模拟样本日 '+day:'现场记录 '+day}　·　餐余只统计已确认餐盘的可食用剩余${s.count?'　·　估算隐含碳排放 '+mass(s.co2)+' kg CO₂e':''}</div>
 </section>`;
 if(previous.get(element)===html&&element.firstElementChild?.classList.contains('dyWrap'))return;
 previous.set(element,html);
 element.innerHTML=html;
 const controls=element.querySelectorAll('[data-daily-mode]');
 for(const b of controls)b.onclick=()=>{
   const k=b.dataset.dailyMode;
   selected.set(element,k);
   previous.delete(element);
   for(const btn of controls)btn.setAttribute('aria-pressed',String(btn===b));
   element.querySelector('.dyBars').innerHTML=byMeal(summary,k)
 }
};
})();
