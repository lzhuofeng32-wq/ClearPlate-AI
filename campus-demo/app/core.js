/* A tray can be used for many meals. Scans join on BOTH tray and serving,
   never on the visitor's entrance card or the last person through the line. */
;((root)=>{
'use strict';
const maxAge=6*3600*1000;
const number=n=>Number.isFinite(n)&&n>=0&&n<=10000;
function trayId(s){
 const id=typeof s==='string'?s.normalize('NFKC').trim().toUpperCase():'';
 if(!/^[\u3400-\u9fffA-Z0-9][\u3400-\u9fffA-Z0-9._-]{0,35}$/u.test(id))throw Error('请核对餐盘编号，限 36 位汉字、字母、数字或 . _ -');
 return id
}
function grams(value,tare=0){
 if(value==null||value==='')return null;
 if(!/^\d{1,5}(\.\d{1,2})?$/.test(String(value))||!number(+value))throw Error('请填入 0 至 10000 克的重量，最多两位小数');
 if(!/^\d{1,5}(\.\d{1,2})?$/.test(String(tare))||!number(+tare))throw Error('请核实空盘重量');
 const g=Math.round(value*100)-Math.round(tare*100);
 if(g<0)throw Error('毛重小于空盘重，请重新称量');
 return g/100
}
function assess(b,a){
 if(!b)return {error:'缺少本次餐前记录，只能查看餐后情况。'};
 if(!a)return {error:'已留存餐前记录，等待回收时拍摄第二张照片。'};
 if(b.phase!=='before'||a.phase!=='after')return {error:'请核对两次拍摄顺序。'};
 if(b.tray!==a.tray)return {error:'盘号不一致，请重新读取同一只餐盘。'};
 if(!b.round||b.round!==a.round||b.origin!==a.origin)return {error:'两次采集不属于同一餐次记录，请核对。'};
 if(!Number.isFinite(a.at)||!Number.isFinite(b.at)||a.at<=b.at)return {error:'餐后采集时间应晚于餐前，请核对时间。'};
 if(a.at-b.at>maxAge)return {error:'两次记录间隔超过 6 小时，请复核是否为同一次用餐。'};
 if(!b.photo||!a.photo)return {error:'缺少照片，请补拍后再对比。'};
 if(b.photo===a.photo)return {error:'两张照片相同，请重新拍摄餐后餐盘。'};
 if(b.g!=null&&(!number(b.g)||b.g===0))return {error:'餐前净重必须大于 0 克。'};
 if(a.g!=null&&!number(a.g))return {error:'餐后净重无效，请重新称量。'};
 if(b.g==null||a.g==null)return {imagesOnly:true,notice:'仅对比照片。补齐两次去皮净重后，才能估算食用量。'};
 if(a.g>b.g)return {error:'餐后比餐前重，请核对添餐、空盘重和餐具后复称。'};
 const taken=Math.round(b.g*100),rest=Math.round(a.g*100),eaten=taken-rest;
 return {eaten:eaten/100,remaining:rest/100,served:taken/100,ratio:eaten/taken,clear:rest===0}
}
function shot(spec){
 const {phase,round,at,origin,photo,g}=spec;
 if(!['before','after'].includes(phase)||!['sample','manual','gateway'].includes(origin))throw Error('采集来源或阶段无效');
 if(typeof round!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,55}$/.test(round))throw Error('缺少有效的用餐流水号');
 if(!Number.isSafeInteger(at)||at<=0||at>8640000000000000)throw Error('采集时间无效');
 if(typeof photo!=='string'||!photo)throw Error('请添加本次采集的餐盘照片');
 const n=grams(g);
 if(phase==='before'&&n===0)throw Error('餐前净重需要大于 0 克');
 return {tray:trayId(spec.tray),phase,round,origin,photo,at,g:n}
}
function roundBook(limit=36){
 const all=new Map();
 const key=s=>[s.origin,s.tray,s.round].join('/');
 let latest;
 function add(scan){
  const s=shot(scan),k=key(s),prev=all.get(k);
  // Repeated heartbeats do not reweigh or increment this meal.
  if(prev?.[s.phase]){
   const old=prev[s.phase];
   if(old.at===s.at&&old.g===s.g&&old.photo===s.photo)return prev;
   throw Error('该流水号已有同阶段记录，请复核，下一餐需新流水号')
  }
  const row={...prev,[s.phase]:s,key:k,tray:s.tray,round:s.round,origin:s.origin};
  if(row.before&&row.after){
   const verdict=assess(row.before,row.after);
   if(verdict.error)throw Error(verdict.error)
  }
  if(!prev&&all.size>=limit){
   const candidate=[...all.values()].find(r=>r.saved||r.after&&r.before||s.at-(r.after||r.before).at>maxAge);
   if(!candidate)throw Error('待配对餐盘较多，请先完成早前的回收');
   all.delete(candidate.key)
  }
  // Re-insert only on a genuinely new phase. When readers report the
  // same millisecond, arrival order then breaks the tie without re-pairing.
  if(prev)all.delete(k);
  all.set(k,row);latest=row;
  return row
 }
 function active(id,origin='manual',now=Date.now()){
  const tray=trayId(id);
  return [...all.values()].find(r=>r.origin===origin&&r.tray===tray&&!r.after&&r.before&&now-r.before.at<=maxAge)
 }
 return {add,active,last:()=>latest,rows:()=>[...all.values()].reverse(),get:k=>all.get(k),clear:()=>{latest=undefined;all.clear()}}
}
const dishes=[
 {dish:'米饭',category:'主食',before:180,after:38},
 {dish:'清炒西兰花',category:'蔬菜',before:100,after:18},
 {dish:'红烧肉',category:'猪肉',before:100,after:20},
 {dish:'炒鸡蛋',category:'蛋类',before:100,after:10}
];
const total=(part,clear=false)=>dishes.reduce((sum,d)=>sum+(part==='after'&&clear?0:d[part]),0);
function result(row){return assess(row?.before,row?.after)}
// Local plate_service accepts only tray- followed by 8–80 ASCII ID
// characters. The same gateway event needs the same record ID on replay.
// 128-bit FNV-1a is a stable non-security identifier, never an access token.
function identity(row){
 const key=JSON.stringify([row.origin,row.tray,row.round]);
 let value=0x6c62272e07bb014262b821756295c58dn;
 for(const byte of new TextEncoder().encode(key)){
  value=BigInt.asUintN(128,(value^BigInt(byte))*0x1000000000000000000013bn)
 }
 return 'tray-pair-'+row.origin+'-'+value.toString(16).padStart(32,'0')
}
const api={maxAge,trayId,grams,assess,shot,roundBook,dishes,total,result,identity};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MealPair=api
})(globalThis);
