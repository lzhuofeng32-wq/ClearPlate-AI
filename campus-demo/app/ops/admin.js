// The local web service owns authentication, roles and draft storage.
;(()=>{
'use strict';
const D=document.getElementById('opDlg'),P=window.hlPurchase,I=icon;
const $=sel=>D.querySelector(sel),all=sel=>[...D.querySelectorAll(sel)];
const h=x=>String(x??'').replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
const roleNames={admin:'管理员',buyer:'采购员',viewer:'只读成员'};
const labels={add:'增供 5%',adjust:'调整试供',remove:'复核下架',keep:'维持',observe:'待复核'};
const num=x=>Number(x).toLocaleString('zh-CN',{maximumFractionDigits:3});
const total=(list,key)=>P.rnd(list.reduce((t,x)=>t+x[key],0));
const day=x=>x.replace(/-/g,'.');
const stamp=x=>new Date(x).toLocaleString('zh-CN',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const post=(name,body={})=>send('/ops/'+name,body);
let current,send,me=null,plans=[],members=[],draft,tab,editing=-1,member=-1,active=0,working=false,cycle=0,watchTimer,refreshTimer;
const canWrite=()=>me&&me.role!=='viewer';
const closeBtn=`<button type="button" class="icon" id="opClose" aria-label="关闭采购后台" data-do="close">${I('close')}</button>`;
const errorBox='<div id="opMessage" role="status" hidden></div>';
function msg(t,good=false){
 const el=$('#opMessage');if(!el)return;
 el.textContent=t;el.hidden=!t;el.classList.toggle('good',good);
}
function forget(){
 clearInterval(watchTimer);clearInterval(refreshTimer);
 draft=null;members=[];plans=[];me=null;member=editing=-1;tab='';active=0;
}
function auth(setup=false,external=false){
 forget();D.classList.add('opAuth');
 D.innerHTML=`<div class="opAuthBody">${closeBtn}
 <span class="opSeal">${I('basket')}</span><h2 id="opHeading">${external?'本机采购后台':setup?'设置首位管理员':'登录采购后台'}</h2>
 <p>${external?'账号和采购草稿保存在本机服务中。请按照项目说明启动本机服务后进入。同一浏览器中，文件版餐盘与服务版分别保存。':setup?'首次使用，请为本机创建管理账号。之后可为采购员和只读成员分配权限。':'登录后，按当前数据分析范围生成次日原料清单，或查阅已保存的草稿。'}</p>
 ${external?'<a href="http://127.0.0.1:17663/#ops" target="_blank" rel="noopener" class="opPrimary">进入本机网页 '+I('diagonal')+'</a>':`
 <form id="opAuthForm" data-form="${setup?'setup':'login'}">
 <label>账号<input name="username" autocomplete="username" placeholder="${setup?'2–32 个字符':'请输入账号'}" required minlength="2" maxlength="32"></label>
 <label>密码<input name="password" type="password" autocomplete="${setup?'new-password':'current-password'}" placeholder="至少 8 个字符" required minlength="8" maxlength="128"></label>
 ${setup?'<label>确认密码<input name="repeat" type="password" autocomplete="new-password" placeholder="请再次输入" minlength="8" maxlength="128" required></label>':''}
 <button class="opPrimary" type="submit">${setup?'创建管理员并进入':'登录'} ${I('arrow')}</button>
 </form>`}
 ${errorBox}<small>${I('lock')} 智眼识余　·　本机账户</small></div>`;
 $('#opAuthForm input')?.focus({preventScroll:true})
}
function refreshNotice(){
 const btn=$('[data-do=refreshPlan]');if(!btn||!draft)return;
 const c=current(),changed=c.stamp!==draft.stamp||c.count!==draft.count||c.source!==draft.source||c.scope!==draft.scope;
 btn.innerHTML=I('refresh')+(changed?'数据已更新，重新测算':'重新测算');
 btn.classList.toggle('changed',changed)
}
function page(){
 if(!me)return;
 D.classList.remove('opAuth');
 const tabs=[...(canWrite()?[['plan','次日采购','basket']]:[]),['history','历史清单','clock'],...(me.role==='admin'?[['users','账号权限','users']]:[]),['account','个人设置','lock']];
 D.innerHTML=`<header class="opTop"><h2 id="opHeading">${I('basket')} 采购后台</h2><span class="opUser">${h(me.username)} <em>${roleNames[me.role]}</em></span><button type="button" class="opLink" data-do="logout">${I('logout')}退出</button>${closeBtn}</header>
 <div class="opTabs">${tabs.map(([v,t,i])=>`<button type="button" data-tab="${v}" aria-pressed="${tab===v}">${I(i)}${t}</button>`).join('')}</div>
 <div class="opScroll">${tab==='plan'?planPage():tab==='history'?historyPage():tab==='users'?usersPage():accountPage()}</div>
 ${errorBox}`;
 if(tab==='plan')refreshNotice()
}
function kgInput(type,i,label,value,extra=''){
 return `<input type="number" class="opNum" data-field="${type}" data-n="${i}" aria-label="${h(label)}" inputmode="decimal" min="0" max="1000000" step="0.001" required value="${value}" ${extra}>`
}
function sumBar(s){
 const date=new Date(s.date+'T12:00:00');
 return `<div class="opStats">
 <div class="opDate"><div><b>${day(s.date)}</b> 周${'日一二三四五六'[date.getDay()]} <em class="${s.source==='live'?'local':''}">${P.names[s.source]}</em></div><span>${h(s.scope)}　有效 ${s.count} 盘</span></div>
 <div><span>计划成品</span><b id="opCooked">${num(total(s.dishes,'kg'))}</b> kg</div>
 <div><span>待购食材</span><b id="opVariety">${s.items.filter(x=>x.buy>0).length}</b> 种</div>
 <div class="opMainStat"><span>建议采购</span><b id="opBuy">${num(total(s.items,'buy'))}</b> kg</div>
 </div>`
}
function mixRow(m){
 return `<div class="opMixRow"><input class="opIngredient" name="ingredient" aria-label="原料名称" placeholder="原料名称" maxlength="64" required value="${h(m.name)}">
 <input name="ratio" type="number" aria-label="每千克成品所需原料克数" placeholder="克 / kg 成品" min="0.001" max="100000" step="0.001" required value="${m.grams}"><span>克</span>
 <button type="button" class="icon" aria-label="移除原料" data-do="removeMix">${I('close')}</button></div>`
}
function mixEditor(r){
 return `<form data-form="mix" id="opMix">
 <div class="opSection"><h3>${h(r.name)} · 配方</h3><button type="button" class="opLink" data-do="backMix">返回计划</button></div>
 <p>制作 1 千克成品需要的原料克数。可把去皮、修切和烹饪损耗计入配方。</p>
 <div id="opMixRows">${(r.mix.length?r.mix:[{name:'',grams:''}]).map(mixRow).join('')}</div>
 <div class="opSection"><button type="button" class="opLink" data-do="addMix">${I('plus')}添加食材</button>
 <button class="opPrimary" type="submit">应用到本次计划</button></div></form>`
}
function dishEditor(p){
 return `<div class="opSection"><h3>明日备餐</h3><span>${p.rows.every(r=>r.base==null)?'请填写计划成品量':p.rows.some(r=>r.base==null)?'无销量菜品需手填':'按供餐日均销量测算'} · kg</span></div>
 <div class="opHead opDish"><span>菜品</span><span>日均售出</span><span>建议</span><span>计划成品</span><span>配方</span></div>
 <div class="opRows">${p.rows.map((r,i)=>`<div class="opDish">
  <span title="${h(r.name)}">${h(r.name)}<small>分称剩余 ${r.kgWaste>=1?num(r.kgWaste)+' kg':num(P.rnd(r.kgWaste*1000))+' g'}</small></span>
  <span>${r.base==null?'—':num(r.base)}</span><span class="ixBadge ${r.action}">${labels[r.action]}</span>
  ${kgInput('dish',i,r.name+'计划成品 kg',r.kg)}
  <button type="button" class="opRecipe ${!r.mix.length?'missing':''}" data-mix="${i}" title="${h(r.name)} · 编辑配方" aria-label="${h(r.name)}配方">${r.mix.length?I('edit'):'补录'}</button></div>`).join('')}</div>
  ${p.rows.some(r=>r.base==null)?`<div class="opPortions"><span>缺销量的菜</span><input type="number" aria-label="各菜试算份数" id="opServings" min="1" max="100000" value="100"><span>份 / 道</span><button type="button" class="opLink" data-do="servings">按份试算 ${I('right')}</button></div>`:''}`
}
function itemList(s,edit){
 return `<div class="opHead opItem"><span>食材</span><span>需求量</span><span>可用库存</span><span>建议采购</span></div>
 <div class="opRows">${s.items.map((it,i)=>`<div class="opItem"><span>${h(it.name)}</span><span data-need="${i}">${num(it.need)}</span>${edit?kgInput('stock',i,it.name+'库存 kg',it.stock):'<span>'+num(it.stock)+'</span>'}<b data-buy="${i}">${num(it.buy)}</b></div>`).join('')||'<p class="opPlain">请在菜品右侧补录原料配方。</p>'}</div>`
}
function planPage(){
 const p=draft,s=P.calc(p);
 if(!p.rows.length)return `<div class="opEmpty">${I('basket')}<h3>当前范围没有可供测算的菜品</h3><p>请在数据分析中切换到有菜品的时段，或先录入餐盘和供餐记录。</p><button data-do="close" class="opPrimary">返回</button></div>`;
 const missing=p.rows.some(r=>r.base==null);
 return `${sumBar(s)}
 <div class="opPanes"><section class="opCard">${editing>=0?mixEditor(p.rows[editing]):dishEditor(p)}</section>
 <section class="opCard"><div class="opSection"><h3>原料清单 <small>kg</small></h3>
 <label class="opReserve">预留 <input class="opNum" type="number" id="opReserve" data-field="reserve" min="0" max="50" step="0.1" required value="${p.reserve}"> %</label></div>${itemList(s,true)}</section></div>
 <details class="opHelp"><summary>${I('info')} ${missing?'缺少销量，请手填成品重量或按份试算':'采用示例配方，请按后厨实际出成率和库存复核'} <b>计算依据 ${I('down')}</b></summary>
 <p>每道菜以筛选范围内售出总重除以该菜有供餐记录的天数。满足增供条件的菜在日均销量上增加 5%。调整试供及下架候选保留日均基准，复核后可将计划设为 0。</p>
 <p>食材需求量为各道菜计划成品千克数乘以对应原料克数，再除以 1,000 并按同名食材合计。建议采购量为需求量乘以（1 + 预留比例）后减去可用库存，最低为 0。只列配方包含的原料，默认未计调味品。未核实库存时按 0 试算。</p>
 ${missing?'<p>每份成品示例重量为 '+p.rows.filter(r=>r.base==null).map(r=>h(r.name)+' '+r.portion+' 克').join('、')+'。若本期只记录了剩余物，未在盘中出现的菜需要补充销量后才能计入。</p>':''}
 </details>
 <div class="opActions"><button type="button" class="opLink" data-do="refreshPlan">${I('refresh')}重新测算</button>
 <span>本机草稿 · 未下单</span>
 <button class="opButton" data-do="export">${I('download')}导出 CSV</button>
 <button class="opPrimary" data-do="save">${I('check')}保存草稿</button></div>`
}
function historyPage(){
 const p=plans[active];
 if(!p)return `<div class="opEmpty">${I('note')}<h3>暂无已保存的采购草稿</h3><p>管理员或采购员保存计划后，可在这里查阅最近 20 份记录。</p></div>`;
 return `<div class="opBrowse"><div class="opIndex"><h3>最近保存</h3>${plans.map((s,i)=>`<button data-plan="${i}" aria-pressed="${i===active}"><strong>${day(s.date)} · #${s.id}</strong><span>${P.names[s.source]}　${num(total(s.items,'buy'))} kg</span><small>${h(s.author)} · ${stamp(s.createdAt)}</small></button>`).join('')}</div>
 <section class="opCard">${sumBar(p)}
 <div class="opSection"><h3>原料清单 <small>kg</small></h3><span>预留 ${num(p.reserve)}%</span></div>${itemList(p,false)}
 <details class="opHelp"><summary>备餐计划 · ${p.dishes.length} 道 ${I('down')}</summary><p>${p.dishes.map(r=>h(r.name)+' '+num(r.kg)+' kg').join('　')}</p></details>
 <div class="opActions"><span>草稿 #${p.id}　${h(p.author)} 保存</span><button class="opButton" data-do="export">${I('download')}导出 CSV</button></div></section></div>`
}
function passwordBox(label,name='password',optional=false){
 return `<label>${label}<input name="${name}" type="password" autocomplete="${name==='current'?'current':'new'}-password" placeholder="${optional?'不修改请留空':'至少 8 个字符'}" minlength="8" maxlength="128" ${optional?'':'required'}></label>`
}
function usersPage(){
 const u=members[member];
 return `<div class="opPanes"><section class="opCard"><div class="opSection"><h3>本机账号</h3><button type="button" data-do="new" class="opLink">${I('plus')} 新建账号</button></div>
 <div class="opRows opUList">${members.map((v,i)=>`<div><b>${h(v.username)}</b><span>${roleNames[v.role]}</span><span>${v.enabled?'已启用':'已停用'}</span>${me.username===v.username?'本人':`<button type="button" class="opLink" data-user="${i}">编辑</button>`}</div>`).join('')}</div>
 <p>管理员能管理其他账号和采购计划。采购员能编辑、导出及保存计划。只读成员可以查阅、导出已保存的清单。</p></section>
 <form class="opCard opForm" data-form="${u?'update':'create'}"><h3>${u?'编辑账号':'创建成员'}</h3><label>账号<input name="username" autocomplete="off" minlength="2" maxlength="32" required value="${h(u?.username)}" ${u?'readonly':''} placeholder="2–32 个字符"></label>
 <label>权限角色<select name="role">${Object.entries(roleNames).map(([r,l])=>`<option value="${r}" ${(u?.role||'buyer')===r?'selected':''}>${l}</option>`).join('')}</select></label>
 ${passwordBox(u?'重设密码':'初始密码','password',!!u)}
 ${u?`<label class="opToggle"><input type="checkbox" name="enabled" ${u.enabled?'checked':''}>启用此账号</label>`:''}
 <button class="opPrimary" type="submit">${u?'保存权限':'创建账号'}</button></form></div>`
}
function accountPage(){
 return `<form class="opCard opForm opAccount" data-form="password"><h3>修改登录密码</h3>${passwordBox('当前密码','current')}${passwordBox('新密码')}${passwordBox('确认新密码','repeat')}<button class="opPrimary" type="submit">更新密码</button></form>`
}


function showValues(){
 const s=P.calc(draft);
 $('#opCooked').textContent=num(total(s.dishes,'kg'));
 $('#opBuy').textContent=num(total(s.items,'buy'));
 $('#opVariety').textContent=s.items.filter(x=>x.buy>0).length;
 s.items.forEach((item,i)=>{
  $('[data-need="'+i+'"]').textContent=num(item.need);
  $('[data-buy="'+i+'"]').textContent=num(item.buy)
 })
}
function checkForm(){
 if(editing!==-1)throw Error('请先应用配方或返回计划。');
 const invalid=all('input.opNum').find(el=>!el.checkValidity());
 if(invalid){invalid.reportValidity();throw Error('请核对数量，库存为空时请填 0。')}
}
function loadDraft(){
 draft=P.start(current());editing=-1
}
async function route(dest){
 if(!me)return;
 const state=cycle;
 if(dest==='history'){const list=await post('state');if(state!==cycle)return;plans=list.plans;active=0}
 if(dest==='users'){const list=await post('users');if(state!==cycle)return;members=list.users;member=-1}
 if(dest==='plan'&&!draft)loadDraft();
 editing=-1;tab=dest;page()
}
async function signed(user){
 forget();me=user;
 if(!me)return auth(false);
 watchTimer=setInterval(checkSession,45000);
 refreshTimer=setInterval(refreshNotice,3000);
 await route(canWrite()?'plan':'history')
}
async function checkSession(){
 if(!D.open||working||!me)return;
 const id=cycle;
 try{
  const s=await post('session');if(cycle!==id||!me||working)return;
  if(s.user?.username!==me.username||s.user?.role!==me.role){if(s.user)await signed(s.user);else auth(false)}
 }catch{if(id===cycle)auth(false)}
}
async function run(fn){
 if(working||!D.open)return;
 const id=cycle;working=true;
 try{msg('');D.setAttribute('aria-busy','true');await fn(id)}
 catch(e){
  if(id!==cycle)return;
  if(e.code===401&&me){
   const session=await post('session').catch(()=>null);
   if(id!==cycle)return;
   if(!session?.user)auth(false)
  }
  msg(e instanceof TypeError?'无法连接本机服务，请重新运行启动程序。':e.message||'操作未完成，请重试。')
 }finally{if(id===cycle){working=false;D.removeAttribute('aria-busy')}}
}
window.showPurchase=async(getContext,request)=>{
 if(D.open)return;
 current=getContext;send=request;cycle++;working=false;
 D.classList.add('opAuth');D.innerHTML='<div class="opAuthBody">'+closeBtn+'<h2 id="opHeading">正在读取本机账号…</h2>'+errorBox+'</div>';
 D.showModal();
 if(location.protocol==='file:')return auth(false,true);
 await run(async id=>{
  const s=await post('session');if(id!==cycle)return;
  if(s.user)await signed(s.user);else auth(!s.configured)
 })
};
D.addEventListener('close',()=>{
 cycle++;working=false;D.removeAttribute('aria-busy');forget();D.replaceChildren();
 if(location.hash==='#ops')history.replaceState(null,'',location.pathname+location.search+'#home')
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession()});
D.addEventListener('input',e=>{
 const el=e.target,key=el.dataset.field;
 if(!key||!draft||working)return;
 const i=+el.dataset.n,v=Number(el.value);
 if(!Number.isFinite(v)||v<0||v>Number(el.max))return;
 if(key==='dish')draft.rows[i].kg=v;
 if(key==='stock'){const it=P.calc(draft).items[i];draft.stock.set(it.name,v)}
 if(key==='reserve')draft.reserve=v;
 draft.dirty=true;msg('');showValues()
});
D.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b||(b.form&&b.type==='submit'))return;
 const a=b.dataset.do;
 if(a==='close'){D.close();return}
 run(async id=>{
  if(a==='logout'){await post('logout');if(cycle===id)auth();return}
  if(!me)return;
  if(b.dataset.tab)return route(b.dataset.tab);
  if(b.dataset.plan!=null){active=+b.dataset.plan;page();return}
  if(b.dataset.user!=null||a==='new'){member=a==='new'?-1:+b.dataset.user;page();return}
  if(a==='export'){
   if(tab==='plan')checkForm();
   const s=tab==='plan'?P.verify(draft):plans[active];
   if(tab==='plan'&&draft.scope.length<160&&draft.rows.some(r=>r.base==null&&r.kg>0))s.scope+=' · 含手填或按份试算';
   const check=await post('session');
   if(id!==cycle)return;
   if(!check.user||check.user.username!==me.username||check.user.role!==me.role){auth();return}
   P.exportPlan(s);msg('已导出采购草稿，未提交订单。',true);return
  }
  if(!canWrite()||!draft)return;
  if(b.dataset.mix!=null){
   checkForm();editing=+b.dataset.mix;page();
   $('#opMixRows input')?.focus({preventScroll:true});return
  }
  if(a==='backMix'){editing=-1;page();return}
  if(a==='addMix'){
   if(all('.opMixRow').length>=24)throw Error('每道菜最多填写 24 种原料。');
   $('#opMixRows').insertAdjacentHTML('beforeend',mixRow({name:'',grams:''}));all('.opIngredient').at(-1).focus();return
  }
  if(a==='removeMix'){
   if(all('.opMixRow').length<2)throw Error('请至少保留一种原料。');
   b.closest('.opMixRow').remove();return
  }
  if(a==='refreshPlan'){
   if((draft.dirty||editing!==-1)&&!confirm('使用最新分析重新计算？未保存的备餐、库存和配方调整会重置。'))return;
   loadDraft();page();msg('已根据当前数据和筛选条件重新测算。',true);return
  }
  if(a==='servings'){
   const el=$('#opServings');
   if(!el.reportValidity()||!+el.value)throw Error('请填写试算份数。');
   if(draft.rows.some(r=>r.base==null&&r.kg>0)&&!confirm('缺少销量的菜将按相同份数重新试算，是否继续？'))return;
   for(const r of draft.rows)if(r.base==null)r.kg=P.rnd(+el.value*r.portion/1000);
   draft.dirty=true;page();msg('已按每道 '+el.value+' 份试算。示例份量见计算依据，可修改成品量。',true);return
  }
  if(a==='save'){
   checkForm();
   const plan=P.verify(draft);
   if(draft.scope.length<160&&draft.rows.some(r=>r.base==null&&r.kg>0))plan.scope+=' · 含手填或按份试算';
   const saved=await post('save',{plan});if(id!==cycle)return;
   draft.dirty=false;await route('history');
   if(cycle===id)msg('已保存采购草稿 #'+saved.plan.id+'。可下载后交由采购人员复核。',true)
  }
 })
});
D.addEventListener('submit',e=>{
 e.preventDefault();const f=e.target,key=f.dataset.form;
 run(async id=>{
  const form=new FormData(f),data=Object.fromEntries(form);
  if(key==='mix'){
   const mix=[],seen=new Set();
   for(const row of all('.opMixRow')){
    const name=row.querySelector('[name=ingredient]').value.trim().normalize('NFC');
    if(!name||/[<>"'&\x60\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(name))throw Error('请使用纯文本原料名。');
    if(seen.has(name))throw Error('同一道菜中的同名食材请合并填写。');
    seen.add(name);mix.push({name,grams:+row.querySelector('[name=ratio]').value})
   }
   draft.rows[editing].mix=mix;draft.dirty=true;editing=-1;page();return
  }
  if('repeat' in data){
   if(data.repeat!==data.password)throw Error('两次输入的密码不一致，请重新确认。');
   delete data.repeat
  }
  if(key==='update'){
   data.enabled=form.has('enabled');if(!data.password)delete data.password
  }
  const result=await post(key,data);if(id!==cycle)return;
  f.reset();
  if(key==='setup'||key==='login')return signed(result.user);
  if(key==='password'){msg('密码已更新，其他登录会话已失效。',true);return}
  await route('users');if(id===cycle)msg(key==='update'?'权限已更改。该成员需重新登录。':'已创建成员账号。',true)
 })
});
})();
