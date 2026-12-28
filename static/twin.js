'use strict';
window.createTrayTwin=function(ctx){
 const {el,api,who,manager,stationUser,makeButton,serviceCase,localDate,menuDemo}=ctx
 const tour=el('tour'), panel=el('zdata'), stage=el('tstage')
 const phaseNames={idle:'等待放盘',detected:'检测到餐盘',locked:'已锁重',photo:'已拍照',recognizing:'正在识别',review:'待人工确认',saved:'已入账',removed:'餐盘已移走',camera_error:'拍照失败',failed:'识别失败',changed:'重量变动 · 请重新放盘',tare:'已去皮 · 请移走空盘',offline:'等待称重信号',loading:'正在连接',disconnected:'数据连接中断',empty:'暂无记录',unbound:'仅查看台账',duplicate:'重复提交已拦截'}
 const fmt=(n,d=1)=>n==null||!Number.isFinite(+n)?'—':(+n).toLocaleString('zh-CN',{maximumFractionDigits:d})
 const kg=g=>g==null?'—':fmt(g/1000,3)+' kg'
 const gram=g=>g==null?'—':fmt(g,2)+' g'
 const timeAt=ts=>ts?.slice(11,19)||'—'
 const stamp=()=>new Date().toTimeString().slice(0,8)
 const msg=(id,text)=>{const node=el(id);if(node&&node.textContent!==String(text))node.textContent=text}
 const element=(tag,value,cls)=>{const t=document.createElement(tag);if(value!=null)t.textContent=value;if(cls)t.className=cls;return t}
 const add=(node,tag,value,cls)=>{const x=element(tag,value,cls);node.append(x);return x}
 const btn=(parent,text,fn,cls)=>{const b=makeButton(text,fn);if(cls)b.className=cls;parent.append(b);return b}
 const tag=(id,dir)=>document.querySelectorAll('#tour [data-'+id+']').forEach(dir)
 const errors=new Set(['camera_error','failed','offline','changed','disconnected'])
 let source=who?'live':'demo',activeZone=5,ss={phase:'loading'},sum={},plans=[],offline=false
 let replay=[],cursor=0,playing=0,stream=null,connectedAt=0,syncTimer=0,session=0,seq=0,lastLive=0,summaryTime=0,polling=false
 let demoSeq=[],demoCase='ok',cap=30,ignore='',saving=false,lastReceipt='',recordNote='',recordPlate='',detailKey='',ready=false
 const root=element('div',null,'twScope');root.id='twBoard'
 root.innerHTML=[
  '<div class="twToolbar"><div class="twModes"><button data-feed="live">现场联动</button><button data-feed="replay">事件回放</button><button data-feed="demo">模拟演练</button></div>',
  '<div class="twSource"><span id="twSource"></span><span id="twRefresh"></span></div><button id="twPlan" class="twAccent">供餐推演　↗</button></div>',
  '<div id="twReadings"><div><small>05　回收台</small><b id="twWeight">—</b></div><div><small>06　识别工作站</small><b id="twState">—</b></div><div><small>已入账盘数</small><b id="twCount">—</b></div><div><small>07　餐盘剩余合计</small><b id="twMass">—</b></div>',
  '<div><small>08　盘均剩余</small><b id="twMean">—</b></div></div>',
  '<div id="twTransport" hidden><div class="twLine"><label id="twDateLabel">日期 <input type="date" id="twDate"></label><label id="twCaseLabel">情形 <select id="twCase"><option value="ok">正常入账</option><option value="camera">相机离线</option><option value="swap">中途换盘</option><option value="again">重复保存</option></select></label>',
  '<button id="twPlay">播放</button><button id="twNext">下一步</button><b id="twTime"></b><span id="twEvent"></span></div>',
  '<input aria-label="事件进度" id="twSeek" type="range" min="0" max="0" value="0"><div class="twEnd"><span id="twFrom"></span><span id="twPos"></span><span id="twTo"></span></div></div>',
  '<div id="twAlert" role="status" hidden></div>'
 ].join('')
 tour.querySelector('.zonegrid').before(root)
 const mini=add(stage,'div','','twFloating')
 const zoneBox=el('zside')
 const sourceBadge=add(zoneBox,'div','','twBadge')
 zoneBox.prepend(sourceBadge)
 const monitorLine=element('div','','twMonitor')
 monitorLine.hidden=true;el('ops').before(monitorLine)
 const dateInput=el('twDate')
 dateInput.value=who?localDate():ctx.serviceDates.at(-1)
 if(!who){dateInput.min=ctx.serviceDates[0];dateInput.max=ctx.serviceDates.at(-1)}
 root.querySelector('[data-feed=live]').hidden=!who
 const setAlert=text=>{msg('twAlert',text||'');el('twAlert').hidden=!text}
 const liveSource=()=>ss.mock?'模拟设备':stationUser?'本站实时':'本站台账'
 const range=()=>source==='live'?liveSource():source==='demo'?'模拟演练 · 不写入台账':who?'本站回放 · 已记录事件':'演示回放 · 样本数据'
 const currentList=()=>source==='demo'?demoSeq:replay
 const dataError=e=>e?.message?.includes('fetch')?'网络连接失败，请稍后重试':e.message||'读取失败'
 function monitor(s){
  if(!stationUser)return
  if(!ctx.monitorReady()){monitorLine.hidden=true;return}
  monitorLine.hidden=false
  const info=s.message||s.cam_error&&s.cam||''
  monitorLine.dataset.warn=!!info||errors.has(s.phase)
  monitorLine.textContent=[phaseNames[s.phase],s.locked!=null?'锁定 '+gram(s.locked):'',info].filter(Boolean).join(' · ')
  if(!s.event_device)return
  const k=s.result?.inference_id
  if(ctx.current()&&(ctx.current()!==k||s.saved))ctx.release()
  if(s.phase==='review'&&k&&k!==ignore&&k!==ctx.current())ctx.review(s.result)
 }
 function sync3d(){
  const on=ss.present,alarm=errors.has(ss.phase)||ss.cam_error
  const where=on?(ss.phase==='detected'?5:6):0
  const cat=ss.result?.category||ss.category
  const display={state:phaseNames[ss.phase]||'—',grams:gram(ss.locked??ss.g),source:range(),
   label:cat||'等待识别',count:sum.n==null?'—':fmt(sum.n,0)+' 盘',total:kg(sum.g),mean:sum.n?gram(sum.g/sum.n):'—'}
  ctx.view()?.syncTwin?.(where,(ss.locked??ss.g??0)>0&&cat!=='未检出',alarm,sum.g!=null?Math.round(sum.g/10/cap)/100:null,display)
  for(const b of tour.querySelectorAll('#pins [data-zone],#zlist [data-zone]')){
   const i=+b.dataset.zone
   let effect=''
   if(i===4)effect=ss.phase==='offline'?'warn':on?'on':''
   if(i===5)effect=alarm?'warn':on?'on':''
   if(i===6&&sum.g>=cap*1000)effect='warn'
   if(i===7&&ss.phase==='saved')effect='on'
   if(b.dataset.signal!==effect)b.dataset.signal=effect
  }
  const text=range()+'　/　'+(phaseNames[ss.phase]||'')+((ss.locked??ss.g)!=null?'　'+gram(ss.locked??ss.g):'')
  if(mini.textContent!==text)mini.textContent=text
  mini.dataset.warn=!!alarm
  mini.hidden=stage.hidden
 }
 function show(){
  const lab=source!=='live'
  const g=ss.locked??ss.g
  msg('twSource',range())
  msg('twRefresh',lab?'':ss.when?'更新 '+ss.when:'')
  msg('twWeight',g!=null?gram(g):ss.phase==='unbound'?'未授权':ss.phase==='idle'?'空闲':'—')
  msg('twState',phaseNames[ss.phase]||'—')
  msg('twCount',sum.n==null?'—':fmt(sum.n,0)+' 盘')
  msg('twMass',kg(sum.g));msg('twMean',sum.n?gram(sum.g/sum.n):'—')
  el('twState').dataset.warn=errors.has(ss.phase)
  if(!lab){
   let alert=[]
   if(ss.cam_error)alert.push(ss.cam)
   if(ss.message)alert.push(ss.message)
   if(!ss.logging&&ss.logging!=null)alert.push('事件记录暂不可用')
   if(ss.phase==='disconnected')alert.push('未收到最新状态，正在重新连接')
   if(offline)alert.push('统计读取失败，已隐藏过期数据')
   if(!stationUser)alert.push('当前账号可查阅本食堂台账，未连接现场设备')
   setAlert(alert.join('　·　'))
  }
  let outline=[ss.phase,ss.result?.inference_id,ss.saved,ss.cycle,source,activeZone,sum.day,ss.cam_error,ss.cam,ss.stable,ss.category,ss.message,ss.record_id,sum.n,plans[0]?.id,plans[0]?.reviewed,ss.image_path].join('|')
  if(detailKey!==outline){detailKey=outline;details()}
  msg('twNowG',gram(ss.g));msg('twNowL',gram(ss.locked))
  msg('twCapText',sum.g==null?'暂无累计重量':fmt(sum.g/10/cap,1)+'%　·　仅按餐盘累计重量估算')
  if(el('twFill'))el('twFill').style.width=Math.min(100,(sum.g||0)/10/cap)+'%'
  sync3d()
 }
 function details(){
  panel.replaceChildren()
  const i=activeZone,lab=source!=='live',real=source==='live'
  const field=(name,value,id)=>{
   const r=add(panel,'div',null,'twField')
   add(r,'strong',name);const node=add(r,'span',value);if(id)node.id=id
   return r
  }
  const hint=text=>add(panel,'p',text,'twHint')
  const action=(title,click,cls)=>btn(panel,title,click,cls||'twAction')
  const stock=plans.find(p=>p.plan.day===sum.day)
  const a=stock?.actual,p=stock?.plan
  const cat=ss.result?.category||ss.category
  sourceBadge.textContent=range()
  add(panel,'h3',ctx.zoneName(i))
  if(i<=3){
   if(!real){
    if(source==='replay'){hint('逐盘回放仅包含回收、识别、厨余累计与管理统计。');action('查看识别事件',()=>ctx.goZone(5));return}
    const c=serviceCase()[1]
    if(i===0){field('备货示例','清炒西兰花 · 按销量和库存核算');field('领用建议','先进先出，核对可用库存')}
    if(i===1){field('清炒西兰花 · 三批出锅','11:10　12 kg　/　11:45　8 kg　/　12:15　5.2 kg');field('收餐未售',fmt(c.left)+' kg')}
    if(i===2){
     const choose=add(panel,'select');choose.setAttribute('aria-label','演示菜品')
     menuDemo.forEach(([name],n)=>choose.add(new Option(name,n)))
     choose.onchange=()=>{
      while(choose.nextSibling)choose.nextSibling.remove()
      const [name,tier,price,sold,remain]=menuDemo[+choose.value]
      field('演示价格',tier+' · ¥ '+fmt(price,2)+' / 100 g')
      field('出品 / 售出 / 未售',[sold+remain,sold,remain].map(x=>fmt(x)+' kg').join(' / '))
      field('主要剩菜标注',c.list.filter(r=>ctx.tagged(r)===name).length+' 盘')
     }
     choose.onchange()
    }
    if(i===3){field('局部示意','8 张四人桌，共 32 席');hint('人物动线仅作示意，未接客流传感器。')}
   }else if(!p){
    hint('今日暂无供餐计划。可在供餐推演中按餐次登记，人物、菜台和货架为三维示意。')
   }else{
    field('今日最近确认的计划','#'+stock.id+' · '+p.meal+' · '+p.dish)
    if(i===0){field('计划原料需求',fmt(p.prep*p.ratio,2)+' kg');field('登记库存',p.stock==null?'未登记':fmt(p.stock)+' kg');field('预计缺口',p.stock==null?'—':fmt(Math.max(0,p.prep*p.ratio-p.stock),2)+' kg')}
    if(i===1){field('出品计划',fmt(p.prep)+' kg · '+p.batches+' 批');field('首批 / 末批',p.start+' / '+p.last);field('实际出品',a?fmt(a.made)+' kg':'待复盘')}
    if(i===2){field('计划份量',fmt(p.grams)+' g / 份');field('实际售出',a?fmt(a.sold)+' kg':'未登记');field('收餐未售',a?fmt(a.made-a.sold,2)+' kg':'未登记')}
    if(i===3){field('预计 / 实到',p.people+' 人 / '+(a?a.people+' 人':'待复盘'));hint('就餐人数为人工登记，人物动线为示意。')}
   }
   action('查看供餐推演',plan);return
  }
  if(i===4){
   field('回收状态',phaseNames[ss.phase]||'—')
   field(lab?'本次累计':'今日入账',sum.n==null?'—':sum.n+' 盘')
   field('秤上净重',gram(ss.g),'twNowG')
   if(ss.cycle)field('采集编号',ss.cycle.startsWith('D')?ss.cycle:ss.cycle.slice(0,8))
   action('查看识别工作站',()=>ctx.goZone(5))
   return
  }
  if(i===5){
   if(ss.phase==='unbound'){hint('当前账号没有现场采集权限，可查看本站入账回放。');return}
   const sub=ss.cycle?' · '+(ss.cycle.startsWith('D')?ss.cycle:ss.cycle.slice(0,8)):''
   field('采集进度',(phaseNames[ss.phase]||'—')+sub)
   field('拍照锁重',gram(ss.locked),'twNowL')
   if(real){field('相机',ss.cam||'—');if(ss.triggered!=null)field('本次服务触发 / 拍照成功',ss.triggered+' 次 / '+ss.captured+' 次')}
   if(cat)field('识别结果',cat+(ss.result?.confidence!=null?' · 置信度 '+fmt(ss.result.confidence*100)+'%':''))
   const path=ss.result?.image_path||ss.image_path
   if(path&&/^\/(?:images|api\/pending)\/[a-f0-9]+\.jpg$/.test(path)){
    const im=add(panel,'img');im.alt='本次识别标注图';im.onerror=()=>im.replaceWith(element('p','画面已失效，请核对餐盘'));im.src=path
   }
   if(real&&stationUser){
    if(ss.phase==='review'&&ss.result){
     const current=ss.result.inference_id
     if(recordPlate!==ss.cycle){recordPlate=ss.cycle;recordNote=''}
     const dish=add(panel,'input');dish.type='text';dish.maxLength=24;dish.placeholder='主要剩菜名（选填）';dish.setAttribute('aria-label','本盘主要剩菜名');dish.value=recordNote;dish.oninput=()=>recordNote=dish.value
     const save=action('确认此盘入账',async()=>{
      if(saving||ss.phase!=='review'||current!==ss.result?.inference_id||source!=='live')return
      saving=true;save.disabled=true
      try{
       const d=dish.value.trim().replace(/[【】]/g,'')
       const res=await api('records',{inference_id:current,note:d?'【菜品：'+d+'】':''})
       lastReceipt='已入账 #'+res.id+' · '+gram(res.weight_g)
       ctx.history();await updateSummary(session);await pull(session)
      }catch(e){msg('twFeedback',dataError(e))}
      finally{saving=false;save.disabled=false}
     },'twPrimary')
     save.disabled=saving||!ss.stable
    }
    if(['failed','camera_error','photo','review','locked'].includes(ss.phase)){
     const rerun=action('重新拍摄并识别',async()=>{
      rerun.disabled=true
      try{await api('infer?retake=true',{});await pull(session)}
      catch(e){msg('twFeedback',dataError(e))}
      finally{rerun.disabled=false}
     })
     rerun.disabled=!ss.stable
    }
    if(ss.phase==='idle'||ss.phase==='offline'||ss.phase==='tare')hint('放盘后自动锁重和识别，核对后再入账。空盘去皮请到现场监测。')
    if(ss.phase==='saved')hint('本盘已入账，请移走餐盘。')
    if(!ss.present&&ss.phase!=='disconnected'){
     const snap=action('查看相机快照',()=>{
      snap.disabled=true
      const im=add(panel,'img');im.alt='相机即时快照';im.onerror=()=>im.replaceWith(element('p','相机暂无画面，请检查网线和供电'));im.src='/api/camera.jpg?t='+Date.now()
     })
    }
    const out=add(panel,'p',ss.saved?'已入账 #'+ss.saved:!ss.present?lastReceipt:'','twHint')
    out.id='twFeedback';out.setAttribute('role','status')
   }else if(lab)hint(source==='demo'?'演练只改变虚拟场景，不调用设备。':'按记录顺序重现。未入账的照片不保存。')
   return
  }
  if(i===6){
   field(real?'今日已登记餐盘剩余':'累计餐盘剩余',kg(sum.g))
   const line=field('参考容量（kg）','')
   const input=add(line,'input');input.type='number';input.min=.1;input.max=99999;input.step='any';input.value=cap;input.setAttribute('aria-label','厨余桶参考容量（千克）')
   input.oninput=()=>{if(input.validity.valid&&input.valueAsNumber>0){cap=input.valueAsNumber;show()}}
   input.onchange=()=>{input.value=cap}
   const meter=add(panel,'section',null,'twBar');add(meter,'i').id='twFill'
   add(panel,'p','','twHint').id='twCapText'
   hint('桶身刻度为估算，未扣除清运量。后厨未售量单列，不计入回收。')
   if(real){const rows=plans.filter(x=>x.plan.day===sum.day&&x.actual);field('已复盘计划 · 未售合计',rows.length?fmt(rows.reduce((n,t)=>n+t.actual.made-t.actual.sold,0),2)+' kg':'尚无实绩')}
   return
  }
  field('盘均剩余',sum.n?gram(sum.g/sum.n):'—')
  field('餐盘碳足迹估算',sum.co2!=null?fmt(sum.co2,3)+' kg CO₂e':'—')
  if(sum.latest)field('最近入账',timeAt(sum.latest.ts)+' · '+sum.latest.category+' · '+gram(sum.latest.weight_g))
  if(real){
   const rows=sum.recent||[]
   if(rows.length)field('近五个有记录日 · 盘均',rows.map(r=>r.day.slice(5)+'　'+fmt(r.mean)+' g').reverse().join(' → '))
   const high=rows.length>1&&rows[0].mean>rows[1].mean*1.2
   hint(rows.length<2?'至少两个有记录日后再做趋势比较。':high?'盘均较前一记录日上升超过 20%，请先核对餐次和菜品。':'近期未触发盘均增幅提醒。')
  }
  action('查看供餐推演',plan,'twPrimary')
 }
 function stop(){
  session++;seq++;clearInterval(syncTimer);syncTimer=0;pause()
  if(stream){stream.close();stream=null}
  lastLive=0;connectedAt=0;polling=false
 }
 function pause(){clearInterval(playing);playing=0;msg('twPlay','播放')}
 function applyLive(data,sid){
  if(sid!==session||source!=='live')return
  const was=ss.saved
  ss={...data,when:stamp()};lastLive=Date.now()
  if(ss.saved&&ss.saved!==was)updateSummary(sid)
  show()
 }
 async function pull(sid){
  if(sid!==session||source!=='live'||!stationUser||polling)return
  polling=true
  const prev=lastLive
  try{const value=await api('twin/live');if(prev===lastLive)applyLive(value,sid)}
  catch{if(sid===session&&prev===lastLive&&Date.now()-lastLive>4500){ss={phase:'disconnected'};show()}}
  finally{if(sid===session)polling=false}
 }
 let summaryNo=0
 async function updateSummary(sid){
  if(source!=='live'||sid!==session||!who)return
  const n=++summaryNo
  summaryTime=Date.now()
  try{
   const value=await api('twin/summary')
   if(n!==summaryNo||session!==sid)return
   sum=value;offline=false
   if(!stationUser)ss={phase:'unbound',when:stamp()}
  }catch{if(n!==summaryNo||session!==sid)return;sum={};offline=true}
  show()
 }
 function connect(sid){
  if(!stationUser||stream||sid!==session||source!=='live')return
  connectedAt=Date.now()
  try{
   const ws=stream=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/twin/stream')
   ws.onmessage=e=>{if(ws===stream)applyLive(JSON.parse(e.data),sid)}
   ws.onclose=()=>{if(ws===stream)stream=null}
   ws.onerror=()=>ws.close()
  }catch{stream=null}
 }
 function follow(){
  const sid=session
  ss={phase:stationUser?'loading':'unbound'};sum={};offline=false
  show();connect(sid);pull(sid);updateSummary(sid)
  syncTimer=setInterval(()=>{
   if(sid!==session||document.hidden||tour.hidden)return
   if(stationUser){
    const age=Date.now()-lastLive
    if(age>4500&&lastLive&&ss.phase!=='disconnected'){ss={phase:'disconnected'};show()}
    if(!stream||age>3500)pull(sid)
    if(Date.now()-connectedAt>8500)connect(sid)
   }
   if(Date.now()-summaryTime>4400)updateSummary(sid)
  },900)
 }
 function buildDemo(){
  const events=[['idle'],['detected',37],['locked',86]]
  if(demoCase==='camera')events.push(['camera_error',86],['removed'])
  else{
   events.push(['photo',86],['recognizing',86],['review',86,'蔬菜'])
   if(demoCase==='swap')events.push(['changed'],['detected',44],['locked',112],['removed'])
   else{events.push(['saved',86,'蔬菜']);if(demoCase==='again')events.push(['duplicate',86,'蔬菜']);events.push(['removed'])}
  }
  demoSeq=events.map(([phase,grams,category],i)=>({phase,grams,category,ts:'2000-01-01T12:20:'+String(10+i).padStart(2,'0'),cycle:i?(demoCase==='swap'&&i>6?'演示 B 盘':'演示 A 盘'):null,co2:phase==='saved'?.086*1.62:0}))
  buildTotals(demoSeq)
 }
 function buildTotals(items){
  let g=0,n=0,co2=0,latest=null
  for(const r of items){
   if(r.phase==='saved'){
    g+=r.grams;n++;co2+=r.co2??r.grams*.00162
    latest={ts:r.ts,category:r.category,weight_g:r.grams}
   }
   r.total={n,g,co2,latest}
  }
 }
 function seek(index){
  const items=currentList(),len=items.length
  cursor=Math.min(Math.max(0,index),Math.max(0,len-1))
  const row=items[cursor]
  const slider=el('twSeek');slider.max=Math.max(0,len-1);slider.value=cursor
  slider.disabled=len<2;el('twNext').disabled=el('twPlay').disabled=len<2
  msg('twFrom',timeAt(items[0]?.ts));msg('twTo',timeAt(items.at(-1)?.ts))
  msg('twPos',len?(cursor+1)+' / '+len+' 个事件':'暂无事件')
  msg('twTime',timeAt(row?.ts));msg('twEvent',row?[phaseNames[row.phase],row.category,gram(row.grams)].filter(t=>t&&t!=='—').join(' · '):'暂无可回放数据')
  if(row){
   const present=!['changed','idle','removed','offline','tare'].includes(row.phase)
   ss={...row,present,g:present?row.grams:null,locked:present&&row.phase!=='detected'?row.grams:null,cam_error:row.phase==='camera_error'}
   sum=row.total
  }else{ss={phase:'empty'};sum={}}
  setAlert(row&&errors.has(row.phase)?({camera_error:'相机未取得画面，本盘不入账。',changed:'上一盘已失效，禁止把旧照片与新重量配对。',offline:'称重连接中断。',failed:'识别未完成。'})[row.phase]:'')
  show()
 }
 function play(){
  if(playing){pause();return}
  const len=currentList().length
  if(len<2)return
  if(cursor===len-1)seek(0)
  msg('twPlay','暂停')
  playing=setInterval(()=>{seek(cursor+1);if(cursor===len-1)pause()},source==='demo'?1450:800)
 }
 async function loadReplay(){
  pause()
  const rev=++seq,day=dateInput.value
  replay=[];seek(0)
  if(!day){setAlert('请选择要回放的日期');return}
  if(!who){
   replay=ctx.samples().filter(a=>a.ts.startsWith(day)).sort((a,b)=>a.ts.localeCompare(b.ts)).map(a=>({phase:'saved',grams:a.weight_g,category:a.category,ts:a.ts,cycle:a.id,co2:a.co2e_kg}))
  }else{
   msg('twEvent','读取记录中…')
   const all=[]
   try{
    let more=true
    while(more){
     const chunk=await api('twin/timeline?day='+encodeURIComponent(day)+'&after='+all.length)
     if(rev!==seq)return
     more=chunk.more;all.push(...chunk.items)
    }
    replay=all
   }catch(e){if(rev===seq){msg('twEvent','读取失败');setAlert(dataError(e))}return}
  }
  buildTotals(replay);seek(0)
  if(!replay.length)setAlert('当日没有可回放的记录。可更换日期或选择模拟演练。')
 }
 function mode(key,auto=false){
  stop();detailKey=''
  source=key==='live'&&!who?'demo':key
  tag('feed',b=>b.setAttribute('aria-pressed',String(b.dataset.feed===source)))
  el('twTransport').hidden=source==='live';el('twDateLabel').hidden=source!=='replay';el('twCaseLabel').hidden=source!=='demo'
  if(source==='live')follow()
  if(source==='replay')loadReplay()
  if(source==='demo'){buildDemo();seek(0);if(auto&&!matchMedia('(prefers-reduced-motion: reduce)').matches)play()}
 }
 tag('feed',b=>b.onclick=()=>mode(b.dataset.feed,true))
 el('twCase').onchange=()=>{demoCase=el('twCase').value;mode('demo',true)}
 el('twPlay').onclick=play
 el('twNext').onclick=()=>{pause();seek(cursor+1>=currentList().length?0:cursor+1)}
 el('twSeek').oninput=e=>{pause();seek(+e.target.value)}
 dateInput.onchange=loadReplay
 new MutationObserver(()=>{if(tour.hidden){stop();ready=false}}).observe(tour,{attributeFilter:['hidden']})
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stop()
  else if(!tour.hidden&&source==='live')mode('live')
  else if(!tour.hidden&&source==='replay'&&!replay.length)loadReplay()
 })
 function open(){
  ready=true
  if(who)loadPlans()
  mode(source,!who&&source==='demo')
 }
 // Planning uses recorded single-dish sales only. Plate labels never imply dish mass.
 const planner=element('dialog',null,'twScope');planner.id='twPlanner';document.body.append(planner)
 planner.setAttribute('aria-labelledby','tpTitle')
 planner.innerHTML=[
 '<div class="twPlanHead"><section><small>供餐决策　 /　 WHAT IF</small><h2 id="tpTitle">单菜供餐推演</h2></section><button id="tpClose">关闭 ×</button></div>',
 '<div class="twLine"><button id="tpTrial" aria-pressed="true">方案推演</button><button id="tpHistory" aria-pressed="false">计划与实绩</button><span id="tpOrigin"></span></div>',
 '<div id="tpMsg" role="status"></div>',
 '<div id="tpCalc"><form id="tpForm" class="tpGrid">',
 '<label>供餐日期<input name="day" type="date" required></label><label>餐次<select name="meal"><option>早餐</option><option selected>午餐</option><option>晚餐</option></select></label>',
 '<label>菜品<input name="dish" maxlength="24" required value="清炒西兰花" list="tpDishes"></label><datalist id="tpDishes"></datalist>',
 '</form><div id="tpContext" class="twLine"><span id="tpBase"></span><button id="tpUse" hidden>套用售出均值</button></div>',
 '<div id="tpProjection"><div id="tpMetrics"></div><div class="tpForecast"><h3>客流变化对未售量与缺口的影响</h3><div id="tpScenarios"></div></div>',
 '<p id="tpAdvice"></p><div class="twLine"><button id="tpExplain">小穗解读</button><button id="tpSave" class="twPrimary">确认本食堂计划</button></div><p id="tpAI" hidden></p></div>',
 '<details><summary>计算依据与限制</summary><p>预计需求为就餐人数 × 选菜比例 × 每份克数。各批等量，首批在开餐时供应，其余各批等间隔至末批时间。按均匀客流分段计算，缺货期间的需求不延后。低、高客流情形分别变动 10%，不代表概率。</p>',
 '<p>未售量按出品减预计售出计算，成本和碳足迹仅对应未售部分。初始单价、用量和因子为可编辑示例。回收秤测得整盘净重，不用于倒推单菜克数。套用均值只采用本食堂同菜同餐次、未售罄的复盘记录。</p></details></div>',
 '<section id="tpLedger" hidden></section>'
 ].join('')
 const form=el('tpForm'),f=name=>form.elements.namedItem(name)
 const inputs=[
  ['people','预计就餐人数',420,1,100000,1],['share','选菜比例（%）',50,.01,100],['grams','每份（g）',115,1,3000],
  ['prep','总出品（kg）',25.2,.01,100000],['batches','出锅批次',3,1,12,1],['start','开始供餐','11:10'],['last','末批出锅','12:15'],['end','结束供餐','13:00'],
  ['cost','单位成本（元/kg）',12,0,10000],['factor','碳因子（kg CO₂e/kg）',1.62,0,1000],['ratio','每公斤出品耗原料（kg）',1.1,.01,20],['stock','可用原料（kg，选填）','',0,100000]]
 for(const [key,label,val,min,max,step] of inputs){
  const l=add(form,'label',label),input=add(l,'input')
  input.name=key;input.value=val;input.required=key!=='stock'
  if(min===undefined){input.type='time';input.value=val}
  else{input.type='number';input.min=min;input.max=max;input.step=step||'any'}
 }
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1)
 f('day').value=[tomorrow.getFullYear(),...([tomorrow.getMonth()+1,tomorrow.getDate()].map(n=>String(n).padStart(2,'0')))].join('-')
 let origin='假设推演 · 初始值为示例',stationDate=localDate(),planBusy=false,actualBusy=false,avgSale=null,aiCall=null,planGeneration=0
 const minutes=str=>+str.slice(0,2)*60+ +str.slice(3,5)
 function forecast(p,delta=1){
  const want=p.people*delta*p.share*p.grams/100000
  const duration=minutes(p.end)-minutes(p.start)
  const gap=p.batches>1?(minutes(p.last)-minutes(p.start))/(p.batches-1):0
  let sold=0,stock=0
  for(let i=0;i<p.batches;i++){
   stock+=p.prep/p.batches
   const demand=want*(i===p.batches-1?duration-i*gap:gap)/duration
   const moved=Math.min(stock,demand)
   stock-=moved;sold+=moved
  }
  return {want,sold,left:Math.max(0,p.prep-sold),miss:Math.max(0,want-sold)}
 }
 function collect(){
  const p={}
  for(const x of form.elements)if(x.name)p[x.name]=x.type==='number'?(x.value===''?null:x.valueAsNumber):x.value.trim()
  if(p.batches===1)p.last=p.start
  return p
 }
 function validatePlan(){
  const p=collect()
  f('last').disabled=p.batches===1
  if(!form.checkValidity()||!p.dish)return '请补全参数，并核对输入范围。'
  if(p.end<=p.start||p.batches>1&&!(p.last>p.start&&p.last<p.end))return '请把末批安排在开始和结束供餐之间，时间需在同一天内。'
  return ''
 }
 function updatePlan(){
  aiCall?.abort();el('tpAI').hidden=true;el('tpExplain').disabled=false
  const p=collect(),bad=validatePlan(),rows=plans.filter(x=>x.actual&&!x.actual.sold_out&&x.plan.dish===p.dish&&x.plan.meal===p.meal)
  const people=rows.reduce((n,x)=>n+x.actual.people,0)
  avgSale=people?rows.reduce((n,x)=>n+x.actual.sold,0)*1000/people:null
  msg('tpBase',avgSale==null?'暂无同菜同餐次的可用实绩。':'同菜同餐次未售罄样本 '+rows.length+' 餐 · 每位就餐者平均售出 '+fmt(avgSale,2)+' g')
  el('tpUse').hidden=!avgSale
  msg('tpOrigin',origin)
  msg('tpMsg',bad)
  el('tpProjection').hidden=!!bad
  if(bad)return
  const q=forecast(p),m=el('tpMetrics');m.replaceChildren()
  for(const [title,value] of [['预计需求',fmt(q.want,2)+' kg'],['预计未售',fmt(q.left,2)+' kg'],['供给缺口',fmt(q.miss,2)+' kg'],['未售成本','¥ '+fmt(q.left*p.cost,2)],['未售碳足迹',fmt(q.left*p.factor,2)+' kg CO₂e']]){
   const a=add(m,'section');add(a,'small',title);add(a,'b',value)
  }
  const bars=el('tpScenarios');bars.replaceChildren()
  const span=Math.max(...[.9,1,1.1].map(d=>p.prep+forecast(p,d).miss))
  for(const d of [.9,1,1.1]){
   const r=forecast(p,d),line=add(bars,'div',null,'tpScenario')
   add(line,'b',d===1?'基准':d<1?'少 10%':'多 10%')
   const track=add(line,'div',null,'tpTrack')
   for(const key of ['sold','left','miss']){
    const bar=add(track,'i',null,'tp'+key);bar.style.width=(r[key]/span*100)+'%'
   }
   add(line,'span','售出 '+fmt(r.sold,2)+'　未售 '+fmt(r.left,2)+'　缺口 '+fmt(r.miss,2)+' kg')
  }
  let advice='每批约 '+fmt(p.prep/p.batches,2)+' kg。'
  if(q.left>.005&&q.miss>.005)advice+='前段缺菜、收餐仍有未售，可提前末批或增加首批。'
  else if(q.miss>.005)advice+='预计供给不足，先检查客流及首批供应量。'
  else if(q.left>.005)advice+='可试减末批，并对照高客流情形检查是否会缺菜。'
  else advice+='预计供需接近，关注高客流时的补餐。'
  if(p.stock!=null)advice+='按原料登记量估算，需补 '+fmt(Math.max(0,p.prep*p.ratio-p.stock),2)+' kg。'
  msg('tpAdvice',advice)
 }
 form.oninput=()=>{origin='手动调整 · 情景估算';updatePlan()}
 form.onsubmit=e=>e.preventDefault()
 el('tpUse').onclick=()=>{
  const p=collect()
  if(!avgSale||!p.grams||avgSale>p.grams){msg('tpMsg','人均售出量高于当前单份重量，请核对份量后再试。');return}
  f('share').value=(avgSale*100/p.grams).toFixed(3)
  origin='本食堂实绩折算 · 假设每人最多一份';updatePlan()
 }
 async function explain(){
  if(validatePlan())return
  const p=collect(),q=forecast(p),out=el('tpAI'),button=el('tpExplain')
  const text='情景推演，非现场实测。'+p.dish+'，预计需求 '+fmt(q.want,2)+' kg，备餐 '+fmt(p.prep,2)+' kg，共 '+p.batches+' 批，末批 '+p.last+'。预计未售 '+fmt(q.left,2)+' kg，缺口 '+fmt(q.miss,2)+' kg。'
  const fallback=()=>{out.textContent='小穗 · 本地规则　'+text+' 下次记录实际出品、售出量和售罄情况，比较估算与实绩。'}
  out.hidden=false
  if(!who){fallback();return}
  button.disabled=true;out.textContent='小穗正在分析…';aiCall?.abort()
  const job=aiCall=new AbortController()
  try{
   const r=await fetch('/api/xiaosui',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'仅针对这个假设方案，给出一个下次试餐时可执行的验证动作。用建议语气，不判断任何异常，不复述数值，不虚构已发生的情况。',context:text+'计算提示：'+el('tpAdvice').textContent,history:''}),signal:AbortSignal.any([job.signal,AbortSignal.timeout(55000)])})
   if(!r.ok)throw Error()
   let answer=''
   const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
   let buf='',complete=false
   while(true){
    const {value,done}=await reader.read();if(done)break
    buf+=value
    const lines=buf.split('\n');buf=lines.pop()
    for(const line of lines){
     if(!line.trim())continue
     const item=JSON.parse(line)
     if(item.error)throw Error()
     if(item.done)complete=true
     if(item.text)answer+=item.text
    }
    if(answer&&!job.signal.aborted)out.textContent='小穗正在核对方案…'
   }
   if(!complete||!answer||/异常|已经|已发生|数据显示|实测|实绩|[0-9]/.test(answer)||job.signal.aborted)throw Error()
   out.textContent='小穗 · 模型建议，供试餐参考　'+answer
  }catch{if(!job.signal.aborted)fallback()}
  finally{if(job===aiCall)button.disabled=false}
 }
 el('tpExplain').onclick=explain
 function switchTab(h){
  el('tpTrial').setAttribute('aria-pressed',String(!h));el('tpHistory').setAttribute('aria-pressed',String(h))
  el('tpCalc').hidden=h;el('tpLedger').hidden=!h
  msg('tpMsg','')
  if(h){aiCall?.abort();renderHistory();msg('tpOrigin','本食堂 · 最近 150 项')}
  else updatePlan()
 }
 function renderHistory(){
  const box=el('tpLedger');box.replaceChildren()
  if(!plans.length){add(box,'p','本食堂还没有已确认的供餐计划。');return}
  for(const r of plans){
   const p=r.plan,a=r.actual,q=forecast(p)
   const item=add(box,'details',null,'tpItem')
   add(item,'summary',p.day+'　'+p.meal+' · '+p.dish+'　'+(a?'已复盘':'待复盘')+'　#'+r.id)
   add(item,'p','计划 '+p.people+' 人，出品 '+fmt(p.prep,2)+' kg，分 '+p.batches+' 批，末批 '+p.last+'。预计售出 '+fmt(q.sold,2)+' kg，未售 '+fmt(q.left,2)+' kg，缺口 '+fmt(q.miss,2)+' kg。')
   if(a){
    const diff=a.made-a.sold-q.left
    add(item,'p','实到 '+a.people+' 人，出品 '+fmt(a.made,2)+' kg，售出 '+fmt(a.sold,2)+' kg，未售 '+fmt(a.made-a.sold,2)+' kg。未售量比预计'+(Math.abs(diff)<.005?'基本持平':(diff>0?'多 ':'少 ')+fmt(Math.abs(diff),2)+' kg')+'。'+(a.sold_out?'已售罄，实际需求可能更高。':'未售罄。')+' '+a.note)
   }else if(manager&&p.day<=stationDate){
    const review=add(item,'form');review.className='tpGrid'
    review.innerHTML='<label>实到人数<input name="people" type="number" min="1" max="100000" required></label><label>实际出品（kg）<input type="number" name="made" min="0.001" max="100000" step="any" required></label><label>售出量（kg）<input type="number" name="sold" min="0" max="100000" step="any" required></label><label>是否售罄<select name="sold_out"><option value="no">未售罄</option><option value="yes">已售罄</option></select></label><label>备注<input name="note" maxlength="140"></label><button class="twPrimary" type="submit">确认登记实绩</button>'
    review.onsubmit=async e=>{
     e.preventDefault();if(actualBusy)return
     const a=Object.fromEntries(new FormData(review))
     for(const k of ['people','made','sold'])a[k]=Number(a[k])
     a.sold_out=a.sold_out==='yes'
     if(a.made<a.sold){msg('tpMsg','售出量不能超过出品量');return}
     if(!confirm('确认登记本餐实绩？提交后将用于同菜复盘。'))return
     actualBusy=true
     try{await api('twin/plans/'+r.id+'/review',a);await loadPlans();msg('tpMsg','已登记本餐实绩');renderHistory()}
     catch(e){msg('tpMsg',dataError(e))}
     finally{actualBusy=false}
    }
   }else if(!a)add(item,'p',manager?'供餐当日可登记实绩。':'管理员可在供餐后登记实绩。')
   btn(item,'沿用参数推演',()=>{for(const [k,v] of Object.entries(p))if(k!=='day'&&f(k))f(k).value=v??'';origin='沿用计划 #'+r.id+' · 日期可调';switchTab(false)})
  }
 }
 async function loadPlans(){
  if(!who)return
  const request=++planGeneration
  try{
   const r=await api('twin/plans')
   if(request!==planGeneration)return
   plans=r.items;stationDate=r.day
   if(source==='live'&&ready&&activeZone<4){detailKey='';show()}
   if(planner.open){if(el('tpLedger').hidden){if(!aiCall||el('tpAI').hidden)updatePlan()}else renderHistory()}
  }catch(e){if(planner.open)msg('tpMsg','计划未刷新，请检查连接。')}
 }
 el('tpSave').hidden=!manager;el('tpHistory').hidden=!who
 el('tpSave').onclick=async()=>{
  if(planBusy||!manager||validatePlan())return
  const p=collect()
  if(!confirm('将 '+p.day+' '+p.meal+'「'+p.dish+'」的 '+p.prep+' kg 方案登记为本食堂计划？请确认示例参数已按现场核对。'))return
  planBusy=true;el('tpSave').disabled=true
  try{
   const r=await api('twin/plans',p)
   switchTab(true);await loadPlans();msg('tpMsg','已确认计划 #'+r.id+'。供餐后可登记实际结果。')
  }catch(e){msg('tpMsg',dataError(e))}
  finally{planBusy=false;el('tpSave').disabled=false}
 }
 function plan(){
  const menu=[...new Set([...ctx.kitchen().menus.flatMap(s=>s.split('\n')),...menuDemo.map(x=>x[0])])].filter(Boolean)
  el('tpDishes').replaceChildren(...menu.map(n=>new Option(n,n)))
  planner.showModal();switchTab(false);loadPlans()
 }
 el('tpClose').onclick=()=>planner.close()
 planner.onclose=()=>aiCall?.abort()
 el('tpTrial').onclick=()=>switchTab(false);el('tpHistory').onclick=()=>switchTab(true)
 el('twPlan').onclick=plan
 return {open,mode,monitor,plan,zone:i=>{activeZone=i;detailKey='';show()},sync3d,
  dismiss:id=>{ignore=id},scanning:()=>['photo','recognizing'].includes(ss.phase)}
}
