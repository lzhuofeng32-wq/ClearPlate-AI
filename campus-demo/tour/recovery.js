/* The walkthrough, the live model and the step-by-step demo all sample this
   same clock. Positions are in plan coordinates (metres, positive Z up).
   Nothing here sends a command to the physical scale or conveyor. */
(function(root){
 'use strict';
 const clamp=x=>Math.min(1,Math.max(x,0));
 const smooth=x=>(x=clamp(x),x*x*(3-2*x));
 const mix=(a,b,t)=>a+(b-a)*t;
 const epochs=Object.freeze({arrive:55.45,placed:56.53,handsFree:57,read:58.4,
  grasp:58.98,lift:59.35,atChute:61.55,empty:63.62,placedEmpty:66.12,
  drive:66.64,sent:68.55});
 const spans=Object.freeze({
  scan:['arrive','read'],redo:['handsFree','read'],pickup:['read','atChute'],
  empty:['atChute','empty'],belt:['empty','sent'],liveScan:['handsFree','read']
 });
 function time(kind,f,clear=false){
  const [a,b]=spans[kind],start=epochs[a];
  return mix(start,clear&&kind==='pickup'?epochs.empty:epochs[b],clamp(f))
 }
 function create({stations,stationLayout}){
  const {scale,chute,belt}=stationLayout;
  const idleY=scale[1]-.699;
  const a=epochs;
  function point(key,upper=false){
   const floor=upper?stations.flavor:stations.self;
   if(key==='intake')return [floor.intake[0],floor.intake[1],floor.intake[2]+floor.levelM];
   return stationLayout[key].map((n,i)=>n+floor.offset[i])
  }
  function frame(t,upper=false,clear=false){
   const S=(start,end)=>smooth((t-start)/(end-start)),W=(l,m,n,r)=>S(l,m)*(1-S(n,r));
   const carried=.419,carryZ=1.061;
   const [dx,dy,dz]=upper?stations.flavor.offset:stations.self.offset;
   // The visitor moves one place to the right only after lifting the tray.
   const step1=S(59.87,61.05),step2=S(64.08,65.29);
   const through=clear?S(59.87,63.42):0;
   const x=clear?mix(scale[0],belt[0],through):
    mix(mix(scale[0],chute[0],step1),belt[0],step2);
   const step=clear?through*2:step1+step2;
   const release=W(a.placed,a.handsFree,a.read,a.grasp);
   const atScale=W(a.arrive,56.26,a.lift,59.91);
   const onScale=W(56.19,a.placed,a.grasp,a.lift);
   const nearChute=clear?0:W(60.65,a.atChute,a.empty,64.13);
   const tip=clear?0:W(a.atChute,62.38,62.88,a.empty);
   const toBelt=S(65.12,65.88),down=S(65.77,a.placedEmpty);
   const drive=S(a.drive,a.sent);
   // After the hands release, only the clean tray travels into the return tunnel.
   const advance=((upper?3.67:4.97)-belt[1])*drive;
   let y=mix(carried,scale[1]-idleY,atScale);
   y=mix(y,chute[1]-idleY-.09+.057*tip,nearChute);
   y=mix(y,belt[1]-idleY,toBelt)+advance;
   let z=mix(carryZ+.04*W(a.grasp,a.lift,59.55,59.91),scale[2],onScale);
   z=mix(z,1.152-.036*tip,nearChute);
   z=mix(z,belt[2],down);
   const label=t<a.placed?'放上识别台':t<a.handsFree?'双手离盘':t<a.read?'称重拍照':
    t<a.grasp?'识别完成':t<a.atChute?'取回餐盘':!clear&&t<a.empty?'倒净残食':
    t<a.drive?'归还空盘':t<a.sent?'空盘送洗':'回收完成';
   return {t,upper,clear,label,step,atScale,release,nearChute,tip,toBelt,
    scanning:t>=a.handsFree&&t<a.read,scanned:t>=a.read,
    handover:S(a.placedEmpty,a.drive),drive,advance,visible:t<a.sent,
    remains:!clear&&t<62.76,angle:-1.68*tip,
    x:x+dx,y:idleY+dy,z:dz,reach:y,height:z,
    tray:[x+dx,idleY+y+dy,z+dz]}
  }
  return {time,frame,epochs,point,stations,stationLayout}
 }
 if(typeof module==='object'&&module.exports)module.exports={create,epochs,time};
 if(root)root.createTrayRoute=create
})(typeof window==='undefined'?null:window);
