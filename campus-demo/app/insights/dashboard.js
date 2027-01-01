;(()=>{
'use strict';
const api=window.FoodFeed,A=window.PlateAnalytics;
const {dayOf,move,summarize,slice,recommendations,ratio,meals,kinds}=A;
const id=s=>document.getElementById(s), dlg=id('insightDlg'),main=id('ixMain'),bar=id('ixBar'),foot=dlg.querySelector('.ixFt'),scroll=dlg.querySelector('.ixScroll');
const I=icon,esc=s=>String(s??'').replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const n=(x,k=1)=>x==null?'—':x.toLocaleString('zh-CN',{minimumFractionDigits:k,maximumFractionDigits:k});
const kg=x=>n(x,x>0&&x<1?3:1),pct=(x,k=1)=>x==null?'—':n(x*100,k)+'%',short=d=>d.slice(5).replace('-','/'),dateText=(a,b)=>a===b?a.replaceAll('-','.'):(a.slice(0,4)===b.slice(0,4)?short(a)+' – '+short(b):a+' 至 '+b);
const diff=(x,y)=>x==null||y==null?null:x-y;
const actions={add:'建议增供',adjust:'调整试供',remove:'下架候选',keep:'维持供应',observe:'继续观察'};
const metrics={co2:['隐含碳排放','kg CO₂e','leaf'],kg:['可食用剩余','kg','scale'],average:['盘均剩余','g / 盘','pertray'],clearRate:['光盘率','%','cleanplate']};
const sourceLabel={sample:'示例图演示盘',tray:'现场录入',manual:'现场录入',file:'文件快照',http:'实时接口'};
const staleData=()=>way==='http'&&live&&Date.now()-Date.parse(remote?.updatedAt||live.updatedAt)>120000;
const sim=api.parse(A.demo());
let source='demo',live=null,way='',chosen='overview',pageName='analysis',filter='7',meal='',station='',metric='co2',unit='co2',group='all',dish='',config='',status='',realtime='',refresh=0,pollId=0,controller=null,connectionState='',connected=false;
const modes={demo:{},live:{}};
const saveMode=()=>Object.assign(modes[source],{filter,meal,station,dish,group});
const restoreMode=()=>({filter='7',meal='',station='',dish='',group='all'}=modes[source]);
function series(day,nDays,db,range){
  const len=Math.min(14,nDays);
  return Array.from({length:len},(_,i)=>{
    const a=move(day,Math.floor(i*nDays/len)),b=move(day,Math.floor((i+1)*nDays/len)-1);
    return {label:a===b?short(a):short(a)+'–'+short(b),...summarize(slice(db,{...range,start:a,end:b}))}
  })
}
function calculate(){
 const data=source==='demo'?sim:live;
 if(!data)return null;
 const rows=[...data.plates,...data.sales,...data.duplicates];
 const dates=[...new Set(rows.map(x=>x.date))].sort();
 const windows=[...new Set(rows.map(x=>x.window))].sort((a,b)=>a.localeCompare(b,'zh'));
 if(!windows.includes(station))station='';
 if(filter.includes('-')&&!dates.includes(filter))filter='7';
 const end=filter.includes('-')?filter:dates.at(-1)||dayOf(new Date());
 const start=filter==='all'?(dates[0]||end):filter==='7'?move(end,-6):end;
 const len=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
 const range={start,end,meal,window:station},before={...range,start:move(start,-len),end:move(start,-1)};
 const records=slice(data,range),prevRecords=slice(data,before);
 const now=summarize(records),prev=summarize(prevRecords);
 const parts=recommendations(records);
 const dayMode=len===1;
 const points=dayMode?meals.map(m=>({label:m,...summarize(slice(data,{...range,meal:m}))})):series(start,len,data,range);
 const prevPoints=dayMode?meals.map(m=>({label:m,...summarize(slice(data,{...before,meal:m}))})):series(before.start,len,data,before);
 const suffix=dayMode?'上日':len===7?'上周':'上期';
 return {data,dates,windows,start,end,len,records,prevRecords,now,prev,parts,points,prevPoints,suffix,dayMode,before,range}
}
let view=calculate();
const kpi=(value,m)=>value==null?'—':m==='clearRate'?n(value*100):m==='average'?n(value):kg(value);
function path(points){
 let out='',prev=null;
 for(const v of points){
   if(!v){prev=null;continue}
   const [x,y]=v;
   if(!prev)out+='M'+x+','+y;
   else{const mid=(x+prev[0])/2;out+=' C'+mid+' '+prev[1]+' '+mid+' '+y+' '+x+' '+y}
   prev=v
 }
 return out
}
function mini(){
 window.dispatchEvent(new Event('dailyrefresh'));
 const valid=view?.now.count,items=view?.parts||[],adds=items.filter(x=>x.action==='add').length,revision=items.filter(x=>x.action==='adjust'||x.action==='remove').length;
 const label=source==='demo'?'模拟':!live?'待接入':way==='sample'?'演示':way==='http'?(connectionState==='ok'&&!staleData()?'实时':'快照'):way==='file'?'导入':'实测';
 for(const tag of document.querySelectorAll('.miniSource'))tag.textContent=label;
 id('miniKpi').innerHTML=valid?`<b>${kg(view.now.co2)}</b><small> kg CO₂e</small>`:`<small>${live?'暂无有效样本':'等待接入数据'}</small>`;
 const plot=id('miniPlot'),recipe=id('miniRecipe');
 if(valid){
   const nums=view.points.map(p=>p.co2),min=Math.min(...nums.filter(x=>x!=null)),max=Math.max(...nums.filter(x=>x!=null));
   const pts=nums.map((v,i)=>v==null?null:[3+i*234/(nums.length-1),32-(v-min)*26/(max-min||1)]);
   const line=path(pts);
   plot.innerHTML=`<svg viewBox="0 0 240 42" preserveAspectRatio="none"><defs><linearGradient id="miniFade" x2="0" y2="1"><stop stop-color="#b3fc90" stop-opacity=".53"/><stop offset="1" stop-color="#b3fc90" stop-opacity="0"/></linearGradient></defs>${pts.every(Boolean)?`<path stroke="none" fill="url(#miniFade)" d="${line}V42H3Z"/>`:''}<path stroke="#ceffa9" stroke-width="2.5" d="${line}"/>${pts.filter(Boolean).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.3" stroke="#efffe4" stroke-width="1" fill="#b4ea82"/>`).join('')}</svg>`
 }else plot.innerHTML='';
 recipe.innerHTML=items.some(p=>p.available)?`<span><b>${adds}</b> 道增供</span><span><b>${revision}</b> 道待调整</span>`:`<span>${valid?n(view.now.count,0)+' 盘已统计':live?'待匹配销量':'暂无销量'}</span><span>查看供餐建议</span>`
}
function delta(m){
 const {now,prev,suffix}=view;
 const d=diff(now[m],prev[m]);
 if(d==null||!prev[m]&&m!=='clearRate')return '<span class="dim">暂无同期可比数据</span>';
 const diffPct=Math.abs(d/(m==='clearRate'?1:prev[m]))*100;
 const text=(diffPct<.005?'&lt;0.005':n(diffPct,diffPct<.05?2:1))+(m==='clearRate'?' 个百分点':'%');
 return `较${suffix} <b class="${Math.abs(d)<1e-8?'':(d<0)!==(m==='clearRate')?'mint':'gold'}">${Math.abs(d)<1e-8?'持平':(d<0?'↓ ':'↑ ')+text}</b>`
}
function cards(){
 return `<div class="ixCards">${Object.entries(metrics).map(([m,[title,u,ic]])=>`<button class="ixKpi" aria-pressed="${m===metric}" data-metric="${m}" title="切换趋势图"><span>${I(ic)} ${title}${m==='co2'?'<em>估算</em>':''}</span><strong>${kpi(view.now[m],m)}<small>${u}</small></strong><span class="ixDelta">${delta(m)}</span></button>`).join('')}</div>`
}
function trend(){
 if(source==='live'&&!view.dayMode&&new Set(view.records.plates.filter(p=>p.status==='valid').map(p=>p.date)).size===1)return singleDayBreakdown();
 const {points,prevPoints,dayMode,suffix}=view;
 const [label,u]=metrics[metric];const value=d=>metric==='clearRate'&&d[metric]!=null?d[metric]*100:d[metric];
 const values=points.map(value),old=prevPoints.map(value),pool=[...values,...old].filter(x=>x!=null);
 const w=490,h=161,lo=42,hi=w-10,bottom=h-26,top=9;
 const a=Math.min(...pool),b=Math.max(...pool),diff=Math.max(b-a,b*.16,.1);
 const raw=diff/3,base=Math.pow(10,Math.floor(Math.log10(raw))),step=([1,1.5,2,2.5,3,4,5,6,8,10].find(i=>i*base>=raw)||10)*base;
 const low=Math.max(0,Math.floor((a-.07*diff)/step)*step),rows=Math.max(2,Math.ceil((b-low+.02*diff)/step));
 const y=x=>bottom-(x-low)/step/rows*(bottom-top),xs=values.map((v,i)=>lo+(hi-lo)*i/(values.length-1));
 const pts=values.map((v,i)=>v==null?null:[xs[i],y(v)]),last=old.map((v,i)=>v==null?null:[xs[i],y(v)]);
 const grid=Array.from({length:rows+1},(_,i)=>`<line x1="${lo}" x2="${hi}" y1="${y(low+i*step)}" y2="${y(low+i*step)}" stroke="#def6df26" stroke-dasharray="3 5" stroke-width="1"/><text x="${lo-8}" y="${y(low+i*step)+4}" text-anchor="end">${+((low+i*step).toFixed(step<1?2:1))}</text>`).join('');
 const area=pts.every(Boolean)?`<path fill="url(#ixFade)" d="${path(pts)}V${bottom}H${lo}Z"/>`:'';
 const labelAt=t=>t==null?'无样本':n(t,t&&t<1?3:1)+' '+u;
 return `<section class="ixChart ixBox"><div class="ixSub"><h3>${label}趋势 <small>${u}</small></h3><div class="ixLegend"><span>${dayMode?'当日':'本期'}</span>${old.some(x=>x!=null)?'<span>'+suffix+'</span>':''}</div></div>
 <div class="ixDrawing">
 <svg viewBox="0 0 ${w} ${h}" class="ixTrendSvg" aria-hidden="true">
 <defs><linearGradient id="ixFade" x2="0" y2="1"><stop stop-color="#92f0a3" stop-opacity=".33"/><stop offset="1" stop-color="#69debc" stop-opacity="0"/></linearGradient></defs>
 <g stroke="none" fill="#b9d1c9" font-size="11.3">${grid}${points.map((d,i)=>points.length>8&&i%2&&i!==points.length-1?'':`<text x="${xs[i]}" y="${h-4}" text-anchor="${i===0?'start':i===points.length-1?'end':'middle'}">${d.label.split('–')[0]}</text>`).join('')}</g>
 <g stroke="none">${area}</g><path d="${path(last)}" stroke="#b7c6bc" stroke-width="1.6" stroke-dasharray="5 5" opacity=".75"/>
 ${last.filter(Boolean).map(([x,v])=>`<circle cx="${x}" cy="${v}" r="2" stroke="none" fill="#adbfbb"/>`).join('')}
 <path d="${path(pts)}" stroke="#adf490" stroke-width="2.8" class="ixLine"/>${pts.filter(Boolean).map(([x,v])=>`<circle cx="${x}" cy="${v}" r="3.9" stroke="#b4ff98" stroke-width="2.5" fill="#204737"/>`).join('')}</svg>
 <div class="ixHit">${points.map((d,i)=>`<button style="left:${xs[i]*100/w}%;width:${Math.min(17,87/(points.length-1))}%" aria-label="${d.label}，${labelAt(values[i])}"><span><b>${d.label}</b><br>本期　${labelAt(values[i])}<br>${suffix}　${labelAt(old[i])}</span></button>`).join('')}</div></div>
 <div class="ixChartFoot">${dayMode?'同日全部餐次对照':view.len>14?'分段对照 · 横轴为各段首日':'按日期对照'} · ${dayMode?A.sum(points,p=>p.count).toLocaleString():view.now.count.toLocaleString()} 个有效餐盘</div></section>`
}
function grouped(){
 const m=view.now.cats;
 return [['主食',[0]],['蔬菜',[1]],['畜禽肉',[2,3,4]],['水产',[6]],['蛋类',[5]],['豆制品',[7]]].map(([name,ids],i)=>({name,color:['#f1ca7b','#a6e98e','#ff997c','#76d8d2','#b3b3fb','#82acdf'][i],kg:A.sum(ids,id=>m[id].kg),co2:A.sum(ids,id=>m[id].co2)})).sort((a,b)=>b[unit]-a[unit])
}
function share(){
 const list=grouped(),total=view.now[unit];let angle=0;
 const segs=list.map((row,i)=>{
   const fraction=100*(row[unit]/total||0);
   const gap=Math.min(fraction*.2,.65);
   const out=fraction>0?`<circle data-arc="${i}" cx="65" cy="65" r="54" pathLength="100" stroke-width="14" stroke="${row.color}" stroke-dasharray="${fraction-gap} ${100-fraction+gap}" stroke-dashoffset="${-angle}"/>`:'';
   angle+=fraction;return out
 }).join('');
 return `<section class="ixBox ixBreakdown"><div class="ixSub"><h3>食物类别构成</h3><div class="ixSwitch">${['co2','kg'].map(v=>`<button data-unit="${v}" aria-pressed="${unit===v}">${v==='co2'?'碳排放':'重量'}</button>`).join('')}</div></div>
 <div class="ixComposition"><div class="ixRing"><svg viewBox="0 0 130 130" aria-hidden="true"><circle cx="65" cy="65" r="54" stroke="#bfcfb71a" stroke-width="14"/>${segs}</svg><div><span id="ixCat">${total?list[0].name:'暂无剩余'}</span><b id="ixPct">${total?pct(list[0][unit]/total):'—'}</b></div></div>
 <div class="ixRows"><div class="ixCols"><span>类别</span><span>${unit==='kg'?'kg':'kg CO₂e'}</span><span>占比</span></div>${list.map((c,i)=>`<button data-pie="${i}" class="ixCols" style="--dot:${c.color}"><span>${c.name}</span><span>${kg(c[unit])}</span><b>${pct(ratio(c[unit],total))}</b></button>`).join('')}</div>
 </div></section>`
}
function overview(){
 const {now:v}=view;
 if(!v.count)return blank('暂无可判断样本','请切换日期、餐次或窗口。待复核和无效餐盘不会计入平均值。');
 const leader=grouped().sort((a,b)=>b.co2-a.co2)[0];
 const insight=v.co2?`<b>${leader.name}</b> 占剩余重量的 ${pct(leader.kg/v.kg)}，贡献了 ${pct(leader.co2/v.co2)} 的隐含碳排放。`:'本期有效餐盘均无可食用剩余。';
 return cards()+`<div class="ixCharts">${trend()}${share()}</div><div class="ixTakeaway">${I('leaf')}<span>${insight}</span><button class="ixLink" data-act="method">核算依据 ${I('right')}</button></div>`
}
function blank(title,content){
 return `<div class="ixEmpty">${I('pulsechart')}<b>${title}</b><p>${content}</p></div>`
}
function table(head,body){
 return `<div class="ixTableWrap"><table class="ixTable"><thead><tr>${head.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${body.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
}
function sample(){
 const {now,range}=view;
 const rows=meals.map(m=>[m,summarize(slice(view.data,{...range,meal:m}))]);
 return `<div class="ixCards ixCounts">${[['有效餐盘',now.count,'有效占比 '+pct(now.validRate)+' · 含空盘'],['待复核',now.pending,'暂不参与计算'],['无效记录',now.invalid,'异常样本已排除'],['重复记录',now.duplicate,'同一餐盘仅保留末条']].map(([key,v,t])=>`<div class="ixKpi"><span>${key}</span><strong>${n(v,0)}<small>条</small></strong><span class="ixDelta">${t}</span></div>`).join('')}</div>
 <section class="ixBox ixMeals"><div class="ixSub"><h3>分餐次对照</h3><small>同一时段与窗口 · 覆盖全部餐次</small></div>
 ${table(['餐次','有效餐盘','盘均剩余 / g','米饭剩余出现率','光盘率','隐含碳排放 / kg CO₂e'],rows.map(([m,r])=>[m,n(r.count,0),n(r.average),pct(r.riceRate),pct(r.clearRate),kg(r.co2)]))}
 </section><section class="ixBox ixFreq"><div class="ixSub"><h3>各类食物剩余出现率</h3><small>出现该类食物的餐盘数 ÷ 有效餐盘数</small></div>
 ${now.count?'<div class="ixFrequencies">'+[...now.cats].sort((a,b)=>b.hits-a.hits).map(c=>`<div><span>${c.name}</span><i><i style="width:${pct(c.hits/now.count)}"></i></i><b>${pct(c.hits/now.count)}</b></div>`).join('')+'</div>':'<p>暂无可判断样本，不能将缺失记录当作零剩余。</p>'}</section>`
}
function pilot(){
 const {now:v,prev:p,suffix,start,end,before}=view;
 const comparable=v.count&&p.count;
 const d=diff(v.average,p.average),dr=diff(v.riceAvg,p.riceAvg);
 const compare=(a,b,k,unit)=>a==null||b==null?'—':(a-b>0?'+':'')+n(a-b,k)+unit;
 return `<section class="ixPilot">
 <div class="ixCase ixBox"><div class="ixSub"><h3>小份米饭试供复盘</h3><button class="ixLink" data-act="pilotPreset">${source==='demo'?'一号窗口 · 午餐':'近 7 天 · 午餐'} ${I('right')}</button></div>
 <p>${source==='demo'&&filter==='7'&&station==='一号窗口'&&meal==='午餐'?'模拟场景中，一号窗口已连续一周在午餐提供小份米饭。':'当前筛选与前一等长时段对比。请核对试供日期和窗口。'}</p>
 <div class="ixCompare">${[[p,suffix,before.start,before.end],[v,'本期',start,end]].map(([row,s,a,b])=>`<div><span>${s} · ${dateText(a,b)}</span><strong>${n(row.average)}<small> g / 盘</small></strong><i><i style="width:${pct(row.average/Math.max(1,v.average,p.average))}"></i></i><span>有效样本 ${n(row.count,0)} 盘</span></div>`).join('')}</div>
 <p class="ixEm">${comparable?`整盘平均${d<=0?'减少':'增加'} ${n(Math.abs(d))} g，米饭分称平均${dr<=0?'减少':'增加'} ${n(Math.abs(dr))} g。`:'缺少同期有效样本，暂不能判断调整效果。'}</p>
 </div>
 <section class="ixBox ixPilotTable">${table(['复查指标',suffix,'本期','变化'],[
 ['有剩饭的餐盘',p.count?n(p.rice,0):'—',v.count?n(v.rice,0):'—',comparable?compare(v.rice,p.rice,0,' 盘'):'—'],
 ['剩饭出现率',pct(p.riceRate),pct(v.riceRate),compare(v.riceRate==null?null:v.riceRate*100,p.riceRate==null?null:p.riceRate*100,1,' pp')],
 ['盘均米饭 / g',n(p.riceAvg),n(v.riceAvg),compare(v.riceAvg,p.riceAvg,1,' g')],
 ['后厨未售米饭 / kg',kg(p.riceUnsold),kg(v.riceUnsold),compare(v.riceUnsold,p.riceUnsold,1,' kg')],
 ['盘均碳足迹 / g CO₂e',n(p.carbonAvg),n(v.carbonAvg),compare(v.carbonAvg,p.carbonAvg,1,' g')]
 ])}<p>pp 表示百分点。出现率包含所有有效盘，米饭重量取自分称记录。</p></section></section>
 <div class="ixTakeaway">${I('cloche')}<span><b>下一步</b>　保留标准份和小份，核查添饭等待时间、分称重量及未售余量，暂不据此减少采购。</span></div>`
}
function method(){
 const v=view.now;
 return `<div class="ixMethod"><section class="ixBox"><h3>剩余食物的隐含碳排放</h3>
 <p class="ixFormula">∑（分类净重 × 对应排放因子）<strong>${v.count?'≈ '+kg(v.co2):'暂无有效数据'} <small>kg CO₂e</small></strong></p>
 <p>只汇总有效餐盘中可食用部分的分称净重，剔除骨头、果皮等不可食部分。缺少分称时，不能按图像面积推算重量。</p>
 <p>按食物主类近似核算。主食参照谷物，豆制品参照豆类，猪肉和牛肉参照畜肉。混合菜用主类因子，估算可能有偏差。</p>
 <p>范围涵盖生产、储存、加工、包装、运输和烹饪，未计入清运和末端处置。结果仅代表样本，不能直接视为已减排量。</p>
 <a class="ixLink" target="_blank" rel="noopener noreferrer" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9117526/table/tbl0001/">中国食物生命周期数据库 · Cai 等（2022）表 1 ${I('diagonal')}</a>
 </section><section class="ixBox ixFactorTable">${table(['食物类别','净重 / kg','排放因子','kg CO₂e'],v.cats.map(c=>[c.name,v.count?n(c.kg,3):'—',n(c.factor,3),v.count?n(c.co2,3):'—']))}
 <p>因子单位为 kg CO₂e / kg。合计使用未舍入数值。有效盘含空盘，仅无可食用剩余的餐盘计为光盘。</p></section></div>`
}
function recipe(){
 const parts=view.parts;
 if(!parts.length&&view.now.count&&view.now.kg===0)return blank('本期餐盘全部光盘','已同步 '+view.now.count+' 个有效餐盘。尚无销售记录，暂时保持原供餐计划。');
 if(!parts.length)return blank('暂无菜品记录','录入餐盘分称和对应供餐记录后，系统会在这里生成调整建议。');
 const items=parts.filter(r=>group==='all'||group===r.action);
 if(!view.records.sales.length)return recipeByWeight(parts);
 const pick=items.find(r=>r.name===dish)||items[0];
 const stats=Object.entries(actions).filter(([code])=>parts.some(p=>p.action===code));
 let list=`<div class="ixChips">${[['all','全部菜品'],...stats].map(([code,t])=>`<button data-group="${code}" aria-pressed="${group===code}">${t} <b>${code==='all'?parts.length:parts.filter(p=>p.action===code).length}</b></button>`).join('')}</div>`;
 if(!pick)return list+blank('筛选范围内暂无对应菜品','请选择其他建议类别。');
 dish=pick.name;
 const count=pick.total;
 const pctBar=v=>`<span class="ixBarValue">${pct(v)}<i><i style="width:${pct(v||0)}"></i></i></span>`;
 const tag=c=>`<span class="ixBadge ${c}">${actions[c]}</span>`;
 return list+`<div class="ixRecipe">
 <div class="ixDishList ixBox"><div class="ixDish ixLabels"><span>自选菜品</span><span>售出 / kg</span><span>售出率</span><span>剩余率</span><span>建议</span></div>
 <div id="ixDishScroll">${items.map(r=>`<button class="ixDish" data-dish="${esc(r.name)}" aria-pressed="${dish===r.name}"><span>${esc(r.name)}</span><span>${kg(r.sold)}</span>${pctBar(r.sell)}<span class="${r.rate>=.14?'gold':''}">${pct(r.rate)}</span>${tag(r.action)}</button>`).join('')}</div></div>
 <section class="ixBox ixDecision"><div class="ixSub"><h3>${esc(pick.name)}</h3>${tag(pick.action)}</div>
 <p>${esc(pick.reason)}</p>
 <div class="ixPair">${[['备餐量',kg(pick.prepared)+' kg'],['售罄批次',pick.matched?pick.out+' 次':'—'],['样本取餐量',kg(pick.tracked)+' kg'],['分称剩余量',kg(pick.kg)+' kg']].map(([t,v])=>`<div>${t}<b>${v}</b></div>`).join('')}</div>
 <div class="ixPlan"><b>${I('cloche')} 供餐方案</b><p>${esc(pick.plan)}</p>${pick.action==='add'&&count?`<span>按批均备餐量试算　${n(pick.prepared/count,2)} → ${n(pick.prepared/count*1.05,2)} kg</span>`:''}</div>
 </section></div>
 <div class="ixTakeaway">${I('info')}<span>售出率 = 售出量 ÷ 备餐量　 ·　剩余率 = 同批样本分称剩余量 ÷ 样本取餐量</span><span class="ixMatch">可比供餐日　${pick.days} 天</span></div>`
}
function rules(){
 return `<section class="ixBox ixRules"><div class="ixSub"><h3>供餐建议如何生成</h3><button class="ixLink" data-act="return">返回菜谱 ${I('right')}</button></div>
 ${table(['建议','演示判断条件','管理动作'],[
 ['建议增供','售出率 ≥ 93%，剩余率 ≤ 7%，且至少一次售罄','下一批试增 5%，跟踪需求'],
 ['调整试供','剩余率 ≥ 14% 或售出率低于 75%','试小份、改口味或分批出锅'],
 ['下架候选','至少 3 天售出率低于 65% 且剩余率 ≥ 18%，全期也满足','先核实原因，再决定是否换菜'],
 ['维持供应','未触发以上条件且数据充分','维持现有供量，每周复查'],
 ['继续观察','少于 3 个可比供餐日，或存在未匹配的批次','补全销量、样本取餐与分称记录']
 ])}
 <p>售出率和售罄情况用于观察需求，不能直接代表满意度。系统按日期、餐次、窗口、菜名匹配样本，米饭单独执行大小份对照。未匹配批次优先标记为观察，下架候选优先于一般调整。上述阈值为本次演示设定，建议由食堂复核后再执行。</p></section>`
}

const opts=(list,initial)=>list.map(x=>`<option ${initial===x?'selected':''}>${esc(x)}</option>`).join('');
const fields=()=>`<div class="ixFoodInput"><input name="dish" placeholder="菜名" aria-label="菜名" maxlength="40" required><select name="cat" aria-label="主类">${opts(kinds)}</select><input type="number" name="grams" placeholder="净重 g" aria-label="剩余净重（克）" min="0.01" max="10000" step="0.01" required><button type="button" data-act="remove" class="icon" aria-label="移除该菜">${I('close')}</button></div>`;
function access(){
 const count=live?.plates.length||0;
 return `<div class="ixAccessTop"><h3>数据接入</h3><button class="ixLink" data-act="return">${I('left')} 返回${pageName==='analysis'?'分析':'推荐'}</button></div><div class="ixAccess">
  <section class="ixBox"><h3>${I('pulsechart')} 同步现场数据</h3>
  <p>读取含餐盘分称和销量的 JSON 快照。连接后每 10 秒更新一次，分析和菜谱会同步重算。</p>
  <form id="ixConnect"><label for="ixEndpoint">接口地址</label><input id="ixEndpoint" type="url" required placeholder="http://设备地址/api/canteen" value="${esc(realtime)}" autocomplete="off" maxlength="1500">
  <div class="ixFields"><button class="ixGold" type="submit" id="ixConnectBtn">${I('refresh')} 连接并切换</button>${connected?'<button type="button" data-act="stop" class="ixBtn">停止同步</button>':''}</div></form>
  <div class="ixFields"><button class="ixBtn" data-act="import">${I('upload')} 导入 JSON</button><button class="ixLink" data-act="template">${I('download')} 格式示例</button>
  <input hidden id="ixFile" type="file" accept=".json,application/json"></div>
  <p>外部快照与现场盘按编号合并，本机更正优先。同批销量以本机补录为准。</p></section>
  <section class="ixBox"><h3>${I('scale')} 现场称重录入</h3>
  <p>${way==='tray'?'本机已保存 '+only(book,false).length+' 盘。':'不接设备也可现场录入。'} 按实际分称净重填写，不可食部分不计重。</p>
  <form id="ixManual">
   <div class="ixFields"><input name="win" maxlength="24" aria-label="窗口" placeholder="窗口" value="${esc(lastWin)}" required><select name="meal" aria-label="用餐时段">${opts(meals,lastMeal)}</select><input name="date" type="date" aria-label="日期" value="${lastDate}" required></div>
   <div id="ixFoods">${fields()}</div>
   <div class="ixFields"><button type="button" data-act="food" class="ixLink">${I('plus')} 添加菜品</button><label class="ixCheck"><input id="ixEmptyTray" type="checkbox">空盘或仅有骨头</label></div>
   ${remote&&way!=='sample'?'<label class="ixCheck"><input type="checkbox" required>保留本机餐盘，断开外部快照并停止同步</label>':''}
   <button class="ixGold" type="submit">${I('check')} 记入一盘并查看分析</button>
  </form><p>手工记录保存在本机。没有同批销量时，菜谱按剩余重量排列，供现场复核。</p></section></div>
  <div class="ixAccessMsg" id="ixError" role="status">${esc(status||(live?'当前实时来源为'+sourceLabel[way]+'，共 '+count+' 条去重餐盘记录。':'尚未接入实时数据。'))}</div>`
}
let lastWin='一号窗口',lastMeal='午餐',lastDate=dayOf(new Date());
function draw(){
 const setup=config==='access',rulesPane=config==='rules';
 const isLive=source==='live',realEmpty=isLive&&!live;
 const isMenu=pageName==='recipe',title=isMenu?'菜谱推荐':'数据分析';
 id('ixTitle').innerHTML=I(isMenu?'cloche':'analytics')+title;
 for(const b of dlg.querySelectorAll('[data-src]'))b.setAttribute('aria-pressed',String(b.dataset.src===source));
 dlg.dataset.live=isLive?'yes':'no';syncUI(setup||rulesPane);
 const banner=id('ixLiveNote');
 banner.hidden=!isLive||setup||(way==='sample'&&!!live);
 if(isLive){
   const stamp=live?new Date(way==='http'&&remote?remote.updatedAt:live.updatedAt).toLocaleString('zh-CN',{hour12:false}):'';
   const isOffline=way==='http'&&connectionState==='err';
   const stale=staleData();
   banner.className=isOffline||stale?'warn':'';
   banner.innerHTML=`<span>${!live?esc(status||'尚无实时数据，未使用模拟值。'):`${isOffline?'连接中断 · 上次快照':way==='http'&&!connected?'已停止同步':esc(sourceLabel[way])} · ${stamp}${stale?' · 数据已超过 2 分钟':''}${isOffline?' · '+esc(status):''}`}</span>${connected&&way==='http'?'<button class="ixLink" data-act="refresh">'+I('refresh')+' 刷新</button>':''}`
 }
 bar.hidden=foot.hidden=!!config||realEmpty;
 if(setup){main.innerHTML=access();return}
 if(realEmpty){main.innerHTML=blank('等待接入实时数据','可连接现场接口、导入 JSON，或录入一盘称重结果。')+'<button class="ixGold ixCenter" data-act="setup">数据接入 '+I('right')+'</button>';return}
 if(rulesPane){main.innerHTML=rules();return}
 if(!view)return;
 id('ixRange').innerHTML='<option value="7">近 7 天</option><option value="1">最近一天</option><option value="all">全部日期</option>'+opts(view.dates.slice(-180).reverse());
 id('ixRange').value=filter;id('ixMeal').value=meal;
 id('ixStation').innerHTML='<option value="">全部窗口</option>'+opts(view.windows,station);
 bar.querySelector('.ixTabs').hidden=isMenu;
 bar.classList.toggle('ixMenuBar',isMenu);
 for(const b of bar.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===chosen));
 if(!id('ixMenuHelp'))bar.insertAdjacentHTML('afterbegin','<div id="ixKitchen"><span id="ixSales"></span><button id="ixMenuHelp" class="ixLink" data-act="rules">'+I('info')+' 推荐规则</button></div>');
 id('ixKitchen').hidden=!isMenu;
 if(isMenu)id('ixSales').innerHTML=view.now.unsold==null?'暂无同批销量':'售出 <b>'+kg(view.now.sold)+'</b> kg　后厨未售 <b>'+kg(view.now.unsold)+'</b> kg';
 id('ixMenuHelp').hidden=!isMenu;
 const was=id('ixDishScroll')?.scrollTop||0;
 main.innerHTML=isMenu?recipe():({overview,sample,pilot,method}[chosen]());
 if(id('ixDishScroll'))id('ixDishScroll').scrollTop=was;
 id('ixStamp').innerHTML=`<span class="ixFrom">${isLive?sourceLabel[way]:'模拟数据'}</span>${dateText(view.start,view.end)}<span> · 有效 ${n(view.now.count,0)} 盘</span>`;
 id('ixSwap').innerHTML=I(isMenu?'analytics':'cloche')+(isMenu?'数据分析':'菜谱推荐')+I('arrow');
}
function repaint(){view=calculate();mini();if(dlg.open)draw()}
function swap(name){
 pageName=name;config='';chosen='overview';group='all';dish='';scroll.scrollTop=0;draw();
 main.animate?.([{opacity:.3,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:matchMedia('(prefers-reduced-motion:reduce)').matches?0:220})
}
function open(name,button){
 window.suiChat?.close();
 const box=button.getBoundingClientRect();
 dlg.style.setProperty('--fromX',Math.round((box.left+box.width/2-innerWidth/2)*.16)+'px');
 dlg.style.setProperty('--fromY',Math.round((box.top+box.height/2-innerHeight/2)*.18)+'px');
 swap(name);dlg.showModal();scroll.scrollTop=0;
 if(source==='live'&&connected)poll()
}
function chooseSource(next){
 if(next!==source){saveMode();source=next;restoreMode()}
 remember(sourceFor());
 config=next==='live'&&!live?'access':'';
 if(next==='demo'){abort();status=''}else if(connected)poll();
 scroll.scrollTop=0;repaint()
}
function download(data,name){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1800)
}
function error(t){
 status=t;
 if(id('ixError'))id('ixError').textContent=t;
 const btn=id('ixConnectBtn');if(btn)btn.disabled=false
}
function abort(){clearTimeout(refresh);pollId++;controller?.abort();controller=null}
function stop(){abort();connected=false;connectionState='off'}
function accept(data,type,keep=false){
 if(data.source&&data.source!=='live'&&type!=='manual')throw Error('该文件带有演示或其他来源标记。请使用现场实测数据，并将 source 设为 live。');
 const combined=combine(book,false,data);
 if(!keep){
   if(source==='demo')saveMode();
   source='live';filter='7';meal='';station='';group='all';dish='';config='';
   if(type!=='http')stop()
 }
 remoteType=way=type;remote=data;live=combined;status='';connectionState='ok';if(!keep){notice='';remember('live')}
 if(keep&&config){view=calculate();mini();return}
 if(!keep)scroll.scrollTop=0;repaint()
}
async function poll(input){
 if(!input&&(!connected||source!=='live'||way==='sample'))return;
 const requested=!!input,url=input||realtime;
 abort();
 const my=pollId;controller=new AbortController();
 if(requested){error('正在连接现场接口…');id('ixConnectBtn').disabled=true}
 try{
   const result=await api.fetch(url,controller.signal);
   if(my!==pollId)return;
   if(!requested&&remote&&Date.parse(result.updatedAt)<Date.parse(remote.updatedAt))throw Error('接口时间回退，保留上次快照。');
   if(result.source&&result.source!=='live')throw Error('不接受模拟样本作为实时数据，请检查 source 标记。');
   combine(book,false,result);realtime=url;connected=true;
   accept(result,'http',!requested)
 }catch(e){
   if(my!==pollId)return;
   error(e.message);
   if(!requested){connectionState='err';if(!config)repaint()}
 }finally{
   if(my===pollId&&connected&&source==='live')refresh=setTimeout(()=>poll(),10000)
 }
}
function focusGroup(row){
 if(!row||!view||!id('ixPct'))return;
 const index=+row.dataset.pie,part=grouped()[index];
 if(!view.now[unit]||!part)return;
 id('ixCat').textContent=part.name;id('ixPct').textContent=pct(part[unit]/view.now[unit]);
 dlg.querySelectorAll('[data-arc]').forEach(arc=>arc.style.opacity=+arc.dataset.arc===index?'1':'.52');
}
id('analysisWidget').onclick=e=>open('analysis',e.currentTarget);
id('recipeWidget').onclick=e=>open('recipe',e.currentTarget);
id('ixSwap').onclick=()=>swap(pageName==='analysis'?'recipe':'analysis');
id('ixSetup').dataset.act='setup';
dlg.addEventListener('close',()=>{config='';abort();if(source==='live'&&connected)poll()});
dlg.addEventListener('pointerover',e=>focusGroup(e.target.closest('[data-pie]')));
dlg.addEventListener('focusin',e=>focusGroup(e.target.closest('[data-pie]')));
dlg.addEventListener('pointerout',e=>{
 if(e.target.closest('.ixRows')&&!e.relatedTarget?.closest?.('.ixRows')&&id('ixPct')){
  focusGroup(dlg.querySelector('[data-pie="0"]'));dlg.querySelectorAll('[data-arc]').forEach(a=>a.style.opacity='1')
 }
});
dlg.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const t=b.dataset;
 if(t.src){chooseSource(t.src);return}
 if(t.tab){
   chosen=t.tab;
   if(chosen==='pilot'&&source==='demo'){filter='7';station='一号窗口';meal='午餐';repaint()}else draw();
   scroll.scrollTop=0;return
 }
 if(t.metric){metric=t.metric;draw();dlg.querySelector('[data-metric="'+metric+'"]')?.focus({preventScroll:true});return}
 if(t.unit){unit=t.unit;draw();return}
 if(t.group){group=t.group;dish='';draw();if(id('ixDishScroll'))id('ixDishScroll').scrollTop=0;return}
 if(t.dish){dish=t.dish;draw();if(innerWidth<=910)dlg.querySelector('.ixDecision')?.scrollIntoView({block:'nearest',behavior:'smooth'});return}
 if(t.act==='import')id('ixFile').click();
 if(t.act==='template')download(api.example(),'智眼识余-接口示例-模拟');
 if(t.act==='export'){
   const {plates,sales,duplicates}=view.records;
   download({version:1,source:sourceFor()!=='live'?'simulation':'live',updatedAt:view.data.updatedAt,plates:[...duplicates,...plates],sales},(source==='demo'?'模拟':way==='sample'?'演示盘':'现场')+'-餐盘与销量-'+view.end)
 }
 if(t.act==='food'){
   if(id('ixFoods').children.length>=16){error('每盘最多录入 16 道菜。');return}
   id('ixEmptyTray').checked=false;id('ixFoods').hidden=false;
   id('ixFoods').querySelectorAll('input,select').forEach(el=>el.disabled=false);
   id('ixFoods').insertAdjacentHTML('beforeend',fields())
 }
 if(t.act==='remove'){
   const f=id('ixFoods');
   if(f.children.length>1)b.closest('.ixFoodInput').remove();
   else{id('ixEmptyTray').checked=true;id('ixEmptyTray').dispatchEvent(new Event('change',{bubbles:true}))}
 }
 if(t.act==='refresh')poll();
 if(t.act==='stop'){stop();status='已暂停同步。保留最近一次快照。';repaint()}
 if(['setup','rules','return','method','pilotPreset'].includes(t.act)){
   config=t.act==='setup'?'access':t.act==='rules'?'rules':'';
   if(t.act==='return'){abort();if(source==='live'&&connected)poll()}
   if(t.act==='return'&&source==='live'&&!live){chooseSource('demo');return}
   if(t.act==='method')chosen='method';
   if(t.act==='pilotPreset'){filter='7';if(source==='demo')station='一号窗口';meal='午餐'}
   scroll.scrollTop=0;repaint()
 }
});
dlg.addEventListener('change',async e=>{
 const el=e.target,val=el.value;
 if(el.id==='ixFile'&&el.files[0]){
   const file=el.files[0];el.value='';abort();const serial=pollId;
   try{const loaded=await api.parseFile(file);if(serial===pollId&&dlg.open&&config==='access')accept(loaded,'file')}
   catch(err){error(err.message);if(connected&&source==='live')refresh=setTimeout(()=>poll(),10000)}
 }
 if(el.id==='ixEmptyTray'){
   id('ixFoods').hidden=el.checked;
   id('ixFoods').querySelectorAll('input,select').forEach(o=>o.disabled=el.checked)
 }
 if(!['ixRange','ixStation','ixMeal'].includes(el.id))return;
 if(el.id==='ixRange')filter=val;if(el.id==='ixMeal')meal=val;if(el.id==='ixStation')station=val;
 dish='';group='all';repaint()
});
dlg.addEventListener('submit',async e=>{
 e.preventDefault();
 if(e.target.id==='ixConnect'){poll(id('ixEndpoint').value.trim());return}
 if(e.target.id!=='ixManual')return;
 const form=new FormData(e.target);
 lastMeal=form.get('meal');lastWin=form.get('win').trim();lastDate=form.get('date');
 const waste=form.getAll('dish').map((name,i)=>({dish:name,category:form.getAll('cat')[i],grams:Number(form.getAll('grams')[i])}));
 const r={id:newID(),date:lastDate,meal:lastMeal,window:lastWin,waste,status:'valid'};
 try{
   const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
   await saveWeighed({plate:r,sample:false,sales:[]},false,!!remote&&way!=='sample')
 }catch(err){error(err.message);const btn=e.target.querySelector('button[type=submit]');if(btn)btn.disabled=false}
});
const launchers=id('insightLaunchers');
function alignCards(){
 const box=id('widget').getBoundingClientRect();
 if(box.width<2)return;
 launchers.style.setProperty('--under',box.bottom+'px');
 launchers.style.setProperty('--tile',box.width+'px');
 launchers.style.left=box.left+'px'
}
new ResizeObserver(alignCards).observe(id('widget'));
window.addEventListener('resize',alignCards);

/* @ASSISTANT */



/* @SYNC */


alignCards();mini();
})();
