/* The server returns one complete snapshot. Polling replaces the previous snapshot. */
;(()=>{
'use strict';
const maxBytes=12*1024*1024, timeoutMs=7000;
const meals=['早餐','午餐','晚餐'],groups=['主食','蔬菜','猪肉','牛肉','禽肉','蛋类','水产','豆制品'];
const bad=s=>{throw new Error(s)};
const row=(x,path)=>{
 if(!x||Array.isArray(x)||typeof x!=='object')bad(path+' 应为对象');
 return x
};
const entries=(x,path)=>{
 if(!Array.isArray(x))bad(path+' 应为数组');
 return x
};
function label(x,path,limit=64){
 if(typeof x!=='string'||!x.trim()||x.length>limit||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>"'&\x60]/u.test(x))
  bad(path+' 必须是 1 至 '+limit+' 字符的纯文本，不能含标签、引号或控制符');
 return x.trim().normalize('NFC')
}
function oneOf(x,options,path){
 if(!options.includes(x))bad(path+' 仅支持 '+options.join('、'));
 return x
}
function kg(x,path){
 if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1e9)bad(path+' 应为非负有限数值，最大 10 亿');
 return x
}
function dateOf(value,path){
 const d=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T00:00:00Z');
 if(!d||!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==value||value.startsWith('0000'))bad(path+' 必须为有效日期 YYYY-MM-DD');
 return value
}
function moment(x){
 if(typeof x!=='string'||x.length>36||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(x)||!Number.isFinite(Date.parse(x)))
  bad('updatedAt 应为带时区的时间，例如 2026-12-31T13:20:00+08:00');
 dateOf(x.slice(0,10),'updatedAt');
 return x
}
const batch=(x,path)=>({
 date:dateOf(x.date,path+' 日期'),
 meal:oneOf(x.meal,meals,path+' 餐次'),
 window:label(x.window,path+' 窗口',48)
});
const food=(x,path)=>({
 dish:label(x.dish,path+' 菜名'),
 category:oneOf(x.category,groups,path+' 类别')
});
const key=(b,x)=>JSON.stringify([b.date,b.meal,b.window,x.dish]);
function parse(data){
 row(data,'数据快照');
 if(data.version!==1)bad('目前只支持 version 为数字 1 的快照');
 const updatedAt=moment(data.updatedAt),source=data.source==null?null:label(data.source,'source');
 const platesById=new Map(),duplicates=[],types=new Map(),grams=new Map(),seenSales=new Set();
 const rawPlates=entries(data.plates,'plates'),rawSales=entries(data.sales,'sales');
 function classify(x){
   if(types.has(x.dish)&&types.get(x.dish)!==x.category)bad('同名菜品分类冲突，请统一「'+x.dish+'」的分类');
   types.set(x.dish,x.category)
 }
 for(const [i,r] of rawPlates.entries()){
   const path='餐盘第 '+(i+1)+' 条';
   row(r,path);
   const id=label(r.id,path+' ID',128);
   const status=oneOf(r.status,['valid','pending','invalid'],path+' 状态');
   const raw=r.waste==null&&status!=='valid'?[]:entries(r.waste,path+' 的 waste');
   const waste=raw.map((x,j)=>{
     const p=path+' 第 '+(j+1)+' 道菜';
     row(x,p);
     return {...food(x,p),grams:kg(x.grams,p+' 的 grams')}
   });
   const plate={id,...batch(r,path),status,waste};
   if(platesById.has(id))duplicates.push(platesById.get(id));
   platesById.set(id,plate)
 }
 const plates=[...platesById.values()];
 for(const p of plates){
   if(p.status!=='valid')continue;
   for(const item of p.waste){
     classify(item);
     const k=key(p,item);
     grams.set(k,(grams.get(k)||0)+item.grams)
   }
 }
 const sales=rawSales.map((s,i)=>{
   const path='供餐第 '+(i+1)+' 条';
   row(s,path);
   const rec={...batch(s,path),...food(s,path)};
   const k=key(rec,rec),dish=rec.dish;
   if(seenSales.has(k))bad(path+' 重复了同一日期、餐次、窗口的菜品「'+dish+'」');
   seenSales.add(k);classify(rec);
   const preparedKg=kg(s.preparedKg,path+' 的 preparedKg'),soldKg=kg(s.soldKg,path+' 的 soldKg');
   const matchedKg=s.matchedKg==null||s.matchedKg===''?null:kg(s.matchedKg,path+' 的 matchedKg');
   if(preparedKg<soldKg||matchedKg!=null&&matchedKg>soldKg)bad(path+'「'+dish+'」须满足备餐量 ≥ 售出量 ≥ 样本取餐量');
   const left=grams.get(k)||0;
   if((matchedKg??soldKg)*1000+1e-6<left)bad(path+'「'+dish+'」的'+(matchedKg==null?'售出量':'样本取餐量')+'小于该批次有效餐盘的分称剩余量');
   if(typeof s.soldOut!=='boolean')bad(path+' 的 soldOut 必须是布尔值 true 或 false');
   return {...rec,preparedKg,soldKg,matchedKg,soldOut:s.soldOut}
 });
 return {version:1,updatedAt,...(source?{source}:{}),plates,sales,duplicates}
}
function endpoint(value){
 if(typeof value!=='string'||value.length>2048||!/^https?:\/\//i.test(value.trim())||/[\u0000-\u001f\u007f\\]/.test(value))bad('请填写完整的 HTTP 或 HTTPS 快照地址');
 let u;
 try{u=new URL(value.trim())}catch{bad('快照地址格式有误')}
 if(!['https:','http:'].includes(u.protocol)||!u.hostname)bad('只能使用 HTTP 或 HTTPS 快照地址');
 if(u.username||u.password||value.trim().split('://')[1].split(/[/?#]/)[0].includes('@')||u.hash||[...u.searchParams.keys()].some(k=>/^(?:pass(word|wd)?|pwd|secret|credentials?|token|api[_-]?key|access[_-]?token|密码)$/i.test(k)))
   bad('地址中不能含用户名、密码、令牌或片段标识');
 return u.href
}
function unpack(buffer){
 let data;
 try{
   const json=new TextDecoder('utf-8',{fatal:true}).decode(buffer);
   data=JSON.parse(json)
 }catch{bad('请提供完整的 UTF-8 JSON 快照')}
 return parse(data)
}
const tooBig='数据超过 12 MB，请缩小快照范围';
async function parseFile(file){
 if(!file||typeof file.arrayBuffer!=='function')bad('请选择快照文件');
 if(file.size>maxBytes)bad(tooBig);
 const data=await file.arrayBuffer();
 if(data.byteLength>maxBytes)bad(tooBig);
 return unpack(data)
}
async function readBytes(res){
 if(Number(res.headers.get('Content-Length'))>maxBytes){res.body?.cancel().catch(()=>{});bad(tooBig)}
 if(!res.body)bad('实时接口未返回快照');
 const reader=res.body.getReader(),chunks=[];
 let size=0;
 try{
   while(true){
     const {done,value}=await reader.read();
     if(done)break;
     size+=value.byteLength;
     if(size>maxBytes){reader.cancel().catch(()=>{});bad(tooBig)}
     chunks.push(value)
   }
 }finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);
 let cursor=0;
 for(const v of chunks){bytes.set(v,cursor);cursor+=v.byteLength}
 return bytes
}
async function getSnapshot(value,signal){
 const url=endpoint(value),ctl=new AbortController();
 const onCancel=()=>ctl.abort(),timer=setTimeout(onCancel,timeoutMs);
 if(signal?.aborted)onCancel();else signal?.addEventListener('abort',onCancel,{once:true});
 try{
   const response=await fetch(url,{signal:ctl.signal,method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/json'}});
   if(!response.ok){response.body?.cancel().catch(()=>{});bad('实时接口返回 HTTP '+response.status)}
   const bytes=await readBytes(response);
   if(ctl.signal.aborted)throw new DOMException('读取已取消','AbortError');
   return unpack(bytes)
 }catch(e){
   if(signal?.aborted)throw new DOMException('读取已取消','AbortError');
   if(ctl.signal.aborted)bad('实时接口 7 秒未响应，请检查连接');
   if(e instanceof TypeError)bad('无法读取快照，请检查地址、网络与跨域设置');
   throw e
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',onCancel)}
}
function example(){
 const common={date:'2026-12-31',meal:'午餐',window:'一号窗口'};
 const food={dish:'清炒西兰花',category:'蔬菜'};
 const plate=(id,status,waste=[])=>({id,...common,status,waste});
 return {version:1,source:'simulation',updatedAt:'2026-12-31T13:20:00+08:00',
   plates:[plate('A','valid'),plate('B','pending'),plate('B','valid',[{dish:'米饭',category:'主食',grams:55},{...food,grams:35}]),plate('C','valid'),plate('D','pending'),plate('E','invalid')],
   sales:[{...common,...food,preparedKg:26,soldKg:24,matchedKg:0.25,soldOut:false},{...common,dish:'米饭',category:'主食',preparedKg:35,soldKg:32,matchedKg:0.42,soldOut:false}]}
}
window.FoodFeed=Object.freeze({parse,fetch:getSnapshot,parseFile,endpoint,example,maxBytes,timeoutMs});
})();


;
