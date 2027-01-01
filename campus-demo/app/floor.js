/* Interaction props use the same floor, lights and camera as the guided tour.
   Plan coordinates are in metres. World Y is up, world Z points south. */
;(()=>{
'use strict';
window.createServiceRig=(T,building,live)=>{
 const {world,layers}=building,vec=(...a)=>new T.Vector3(...a);
 const pi=Math.PI,half=pi/2,{cos,sin}=Math;
 const sat=t=>Math.max(0,Math.min(t,1)),ease=t=>(t=sat(t),t*t*(3-2*t)),range=(t,a,b)=>ease((t-a)/(b-a));
 const mix=(a,b,f)=>a+(b-a)*f;
 const mats=new Map(),mat=(color,roughness=.55,metalness=0)=>{
  const k=[color,roughness,metalness].join('/');
  if(!mats.has(k))mats.set(k,new T.MeshStandardMaterial({color,roughness,metalness}));
  return mats.get(k)
 };
 const ink=c=>new T.MeshBasicMaterial({color:c,toneMapped:false,side:T.DoubleSide});
 const add=(parent,o,x=0,y=0,z=0)=>{o.position.set(x,y,z);parent.add(o);return o};
 const group=(p,...a)=>add(p,new T.Group(),...a);
 function mesh(p,geo,m,...a){
  const o=add(p,new T.Mesh(geo,m.isMaterial?m:mat(m)),...a);
  o.castShadow=o.receiveShadow=!o.material.isMeshBasicMaterial;return o
 }
 const cube=new T.BoxGeometry(1,1,1),plaque=new T.PlaneGeometry(1,1);
 function block(p,x,y,z,w,h,d,m){const o=mesh(p,cube,m,x,y,z);o.scale.set(w,h,d);return o}
 function cyl(p,x,y,z,r,h,m,n=36){return mesh(p,new T.CylinderGeometry(r,r,h,n),m,x,y,z)}
 function disc(p,x,y,z,r,t,m){const o=mesh(p,new T.RingGeometry(r-t,r,64),m,x,y,z);o.rotation.x=-half;return o}
 function plane(p,x,y,z,w,h,m,angle=0){const o=mesh(p,plaque,m,x,y,z);o.scale.set(w,h,1);o.rotation.x=angle;return o}
 function round(w,h,r){
  const s=new T.Shape(),a=w/2,b=h/2;
  s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);s.closePath();
  return s
 }
 function solid(p,x,y,z,w,h,d,r,m,b=.003){
  const geo=new T.ExtrudeGeometry(round(w,h,r),{depth:d-2*b,steps:1,curveSegments:6,bevelSegments:3,bevelThickness:b,bevelSize:b});
  geo.translate(0,0,b-d/2);return mesh(p,geo,m,x,y,z)
 }
 function tex(w,h,paint){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'),asset=new T.CanvasTexture(canvas);asset.colorSpace=T.SRGBColorSpace;asset.anisotropy=4;
  const refresh=(...a)=>{paint(ctx,w,h,...a);asset.needsUpdate=true};
  refresh();return {asset,refresh}
 }
 function printed(p,x,y,z,w,h,data,angle=0){
  return plane(p,x,y,z,w,h,new T.MeshBasicMaterial({map:data.asset,transparent:true,toneMapped:false,depthWrite:false}),angle)
 }
 function txt(c,s,x,y,size,col='#fff',align='center',weight=600){
  c.font=weight+' '+size+'px "PingFang SC","Microsoft Yahei",sans-serif';c.textAlign=align;c.textBaseline='middle';c.fillStyle=col;c.fillText(s,x,y)
 }
 function rect(c,x,y,w,h,r,color){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill()}
 const steel=mat(0xa5b2b3,.29,.74),trim=mat(0xd9dfdb,.26,.63),dark=mat(0x192825,.43,.5),jade=mat(0x095848,.36,.28),warm=mat(0xf5f1e5,.41,.12);
 const lime=ink(0xbaf885),teal=ink(0x58f3ce);
 const all=group(layers.low),activity=group(all);
 all.name='禾里 • 互动设备';
 const service=group(all,-8.153,0,6.29);service.rotation.y=.37;
 const avatar=window.suiAvatar.makeRig(T),person=add(service,avatar.root,0,.083,0);
 person.scale.setScalar(.168);person.name='小穗 · 智能迎宾';
 const base=cyl(service,0,.035,0,.493,.061,jade,64);
 cyl(service,0,.072,0,.461,.018,trim,64);
 cyl(service,0,.083,0,.43,.012,warm,64);
 cyl(service,0,.045,0,.496,.009,lime,64);
 disc(service,0,.09,0,.405,.011,teal);
 const lightDisc=ink(0x72daa8);lightDisc.transparent=true;lightDisc.opacity=.37;lightDisc.depthWrite=false;
 const pulse=disc(service,0,.013,0,.51,.015,lightDisc);
 const post=group(service,.71,0,.06);post.rotation.y=-.12;
 solid(post,0,.018,0,.29,.26,.04,.046,dark).rotation.x=-half;
 solid(post,0,.408,0,.154,.79,.115,.039,jade,.01);
 block(post,0,.415,.064,.07,.65,.005,trim);
 const top=group(post,0,.928,0);top.rotation.x=-.3;
 solid(top,0,0,0,.31,.399,.081,.042,warm,.009);
 solid(top,0,0,.042,.283,.373,.008,.032,dark);
 const display=tex(420,516,(c,w,h,status='请靠近',sub='等待距离感应')=>{
  const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#164737');g.addColorStop(1,'#061f1e');
  c.fillStyle=g;c.fillRect(0,0,w,h);rect(c,24,30,16,16,8,'#b9fa8b');
  txt(c,'禾里智慧食堂',57,39,23,'#f6fff1','left');txt(c,'01',370,39,22,'#e5fbc6');
  c.fillStyle='#d9fba0';c.beginPath();c.arc(210,183,89,0,pi*2);c.fill();
  c.strokeStyle='#17554a';c.lineWidth=10;c.lineCap='round';
  if(status==='欢迎用餐'){c.beginPath();c.moveTo(164,183);c.lineTo(198,215);c.lineTo(254,151);c.stroke()}
  else for(const r of [16,38,60,82]){c.beginPath();c.arc(165,183,r,-.72,.72);c.stroke()}
  txt(c,status,210,337,56,'#f7ffe9');txt(c,sub,210,401,31,'#a8dcca','center',450);
  rect(c,107,467,206,6,3,'#70dda4')
 });
 printed(top,0,-.002,.049,.259,.326,display);
 const band=block(post,0,.74,.076,.132,.025,.04,dark);
 for(const x of [-.03,.03]){cyl(post,x,.74,.098,.009,.01,teal).rotation.x=half}
 const led=ink(0xe9cb72);block(post,0,1.135,-.025,.185,.009,.016,led);
 const card=group(post,.15,.68,.52);card.rotation.z=-.26;card.rotation.x=-.36;
 solid(card,0,0,0,.164,.106,.005,.009,warm,.001);
 const cardFace=tex(420,259,(c,w,h)=>{
  rect(c,0,0,w,h,25,'#0b574b');rect(c,22,93,71,46,6,'#f1ce88');
  txt(c,'校园卡',28,46,34,'white','left');txt(c,'CAMPUS',375,48,19,'#bde4bc','right');
  txt(c,'HELI    ·    01',24,221,25,'#edeccf','left');rect(c,292,91,126,176,29,'#89d59e')
 });
 printed(card,0,0,.003,.164,.106,cardFace);
 card.visible=false;
 let lastWord='',prevTime=0;
 const entranceTarget=post.localToWorld(vec(0,.93,0)),center=service.localToWorld(vec(0,.98,0));
 const rigBase=group(activity);
 // The real transfer run sits in the existing return aperture, on top of
 // the original roller bed. Distances below are in metres along the belt.
 const device=group(activity,7.334,0,-2.06);
 const beltTex=tex(384,160,(c,w,h)=>{
  c.fillStyle='#1b4440';c.fillRect(0,0,w,h);
  c.fillStyle='#ffffff0a';for(let i=0;i<160;i+=3)c.fillRect(0,i,w,1);
  c.fillStyle='#091d1bc9';c.fillRect(0,0,w,3);c.fillStyle='#b4d3bc';c.fillRect(0,5,w,1);
  for(let x of [31,w-31]){
   c.strokeStyle='#dfe8a6';c.lineWidth=4;c.lineJoin='round';
   c.beginPath();c.moveTo(x-12,102);c.lineTo(x,87);c.lineTo(x+12,102);c.stroke()
  }
  for(let i=0;i<384;i+=15){c.fillStyle='#081715a0';c.fillRect(i,0,6,5)}
 });
 const beltLength=2.995;
 beltTex.asset.wrapT=T.RepeatWrapping;beltTex.asset.repeat.y=beltLength/.207;
 const conveyor=plane(device,0,.894,-1.542,.864,beltLength,new T.MeshStandardMaterial({map:beltTex.asset,roughness:.72}),-half);conveyor.receiveShadow=true;
 const drum=cyl(device,0,.866,-.044,.029,.875,steel);drum.rotation.z=half;
 const rings=[];
 for(const x of [-.413,-.30,.30,.413]){
  const g=group(device,x,.866,-.044);rings.push(g);
  cyl(g,0,0,0,.0295,.022,dark,24).rotation.z=half;
  for(let i=0;i<4;i++){let k=i*half;const o=block(g,0,.029*sin(k),.029*cos(k),.022,.004,.004,lime);o.rotation.x=-k}
 }
 const scanCenter=.59;
 const gate=group(device,0,0,-scanCenter);
 const signals=ink(0x68f0bd);
 for(const side of [-1,1]){
  const x=.46*side;
  solid(gate,x,1.214,0,.051,.536,.068,.016,trim,.004);
  block(gate,x,1.25,.036,.032,.38,.008,jade);
  block(gate,x,1.235,.041,.011,.255,.004,signals);
  block(gate,x,.976,0,.078,.079,.104,dark);
  block(gate,x,.991,.053,.012,.018,.008,teal)
 }
 solid(gate,0,1.487,0,.971,.082,.122,.024,jade,.009);
 solid(gate,0,1.436,0,.19,.066,.141,.013,dark);
 cyl(gate,0,1.395,0,.04,.037,dark);
 cyl(gate,0,1.373,0,.026,.014,trim);
 cyl(gate,0,1.365,0,.019,.012,ink(0x102222));
 for(let x of [-.27,.27])block(gate,x,1.44,0,.253,.009,.035,ink(0xfaffef));
 const returnRead=tex(864,90,(c,w,h,status='餐后识别',g='等候放盘')=>{
  c.fillStyle='#0c423b';c.fillRect(0,0,w,h);txt(c,'02   /   '+status,36,47,39,'#ffffff','left');txt(c,g,826,47,38,'#d2fa9f','right')
 });
 printed(gate,0,1.488,.072,.80,.074,returnRead);
 const scaleLine=ink(0x78efbb);for(let side of [-1,1])block(gate,side*.424,.896,0,.012,.004,.395,scaleLine);
 const laser=group(activity);
 const glow=ink(0x5bffe7);glow.transparent=true;glow.opacity=.16;glow.depthWrite=false;
 plane(laser,0,.004,0,.442,.074,glow,-half);
 block(laser,0,.007,0,.432,.003,.004,ink(0x92fff6));
 const boxTarget=vec(7.332,.96,-2.57);
 const emit=add(laser,new T.PointLight(0x63ffd4,.022,.35,1.5),0,.036,0);
 let lastRet='',shown=false;
 // A soft ceiling is only needed in the first-person views.
 const ceiling=group(activity);
 block(ceiling,0,3.86,0,19.2,.105,15.45,mat(0xe6ded0,.78)).castShadow=false;
 for(let i=-7;i<8;i++){
  const slat=block(ceiling,0,3.79,i,19.1,.045,.063,0xd6b78e);slat.castShadow=false;
  for(const x of [-7,-3,1,5])block(ceiling,x,3.785,i+.25,1.52,.012,.06,ink(0xfffced)).castShadow=false
 }
 // The screen faces the diner, at the same angle as the existing checkout.
 const scaleLCD=tex(684,430,(c,w,h,phase='等待放盘',id='—',amount=null)=>{
  c.fillStyle='#f5faef';c.fillRect(0,0,w,h);
  c.fillStyle='#0c4d40';c.fillRect(0,0,w,77);
  txt(c,'禾里   /   餐前识别',37,39,32,'#ffffff','left');
  txt(c,'01',644,39,34,'#d6ffa2','right');
  const done=phase==='建档完成',busy=phase==='正在识别';
  txt(c,phase,41,147,46,'#113f33','left');
  if(done||busy){
   txt(c,id.slice(0,19),43,225,31,'#427062','left',500);
   rect(c,42,290,600,93,24,done?'#e1f3bf':'#dcebe5');
   txt(c,'食物净重',66,337,32,'#315340','left',520);
   txt(c,done&&amount!=null?amount+' g':done?'仅照片':'稳秤中',615,337,46,'#164834','right')
  }else{
   txt(c,'餐盘居中   ·   双手离盘',41,239,31,'#416658','left',520);
   rect(c,38,299,608,69,22,'#d9ebdf');txt(c,'读取盘号      拍照      称重',341,333,31,'#175342')
  }
 });
 const overlay=live.panels[0].clone();
 overlay.material=new T.MeshBasicMaterial({map:scaleLCD.asset,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1});
 overlay.translateZ(.003);
 live.panels[0].parent.add(overlay);overlay.visible=false;
 let lastLCD='';
 function scaleScreen(s){
  overlay.visible=shown&&s.stage==='intake';
  if(!overlay.visible)return;
  const phase=!s.online?'终端待接入':s.progress>=.75?'建档完成':s.progress>.31?'正在识别':'等待放盘';
  const stamp=[phase,s.id,s.served].join('/');
  if(stamp!==lastLCD){lastLCD=stamp;scaleLCD.refresh(phase,s.id,s.served)}
 }

 const modelTray=makeTray();
 function updateDisplay(s,ts){
  const wave=(ts-s.wave)/1000;
  avatar.paint(ts/1000,wave>=0&&wave<3?wave:-1,s.near&&!s.welcomed?1:0,0,s.speaking?1:s.welcomed&&wave<3?.7:0,s.speaking?.1+.75*window.suiAvatar.voiceLevel()+.12*Math.sin(ts*.018):.44+.42*Math.sin(ts*.019));
  person.rotation.y+=.05;
  const phase=(ts*.00069)%1;
  pulse.scale.setScalar(1+phase*.56);lightDisc.opacity=.5*(1-phase);
  const word=s.online===false?'待接入':s.welcomed?'欢迎用餐':s.near?'请刷卡':'请靠近';
  if(word!==lastWord){
   lastWord=word;display.refresh(word,s.online===false?'等待网关':s.welcomed?'核验成功':s.near?'RFID 感应区':'等待距离感应');
   led.color.setHex(s.online===false?0xa2ada9:s.welcomed?0xa3fa90:s.near?0xffe78c:0x75dfef)
  }
  const f=s.tapProgress;
  card.visible=f>0&&f<1;
  if(card.visible){
   const a=range(f,0,.38)*(1-range(f,.66,1));
   card.position.set(.29*(1-a),.58+.27*a,.64-.45*a);card.rotation.z=-.6+.56*a
  }
  const r=s.stage==='return'?(s.progress>=.67?'完成':s.progress>=.43?'称量':s.progress>0?'传送':'等待'):'等待';
  const value=s.online===false?'待接入':r==='完成'?(s.grams!=null?s.grams+' g':'已拍照'):r==='称量'?'请稍候':r==='传送'?'餐盘进入':'等候放盘';
  if(lastRet!==r+value){
   lastRet=r+value;
   signals.color.setHex(s.online===false?0xa2ada9:r==='完成'?0xbaf265:r==='称量'?0xffc662:0x56f1d4);
   returnRead.refresh(r==='完成'?'识别完成':r==='称量'?'停带称重':'餐后识别',value)
  }
 }
 function move(s,ts){
   shown=true;activity.visible=true;
   const {stage,t,progress:f}=s;
   const p=live.update(t,false);
   live.cursor.visible=false;
   const arr=stage==='welcome',meal=stage==='dine',post=stage==='return';
   live.hero.root.visible=!arr&&stage!=='kitchen'&&s.actor!==false;
   live.tray.visible=!arr&&stage!=='kitchen'&&s.plate!==false;
   for(const ob of [...live.food,live.empty,live.china,...live.panels])ob.visible=false;
   live.light.visible=false;live.blink.intensity=0;live.phone.visible=false;
   for(const ob of live.belt.flat())ob.visible=false;
   modelTray.show(s);scaleScreen(s);
   ceiling.visible=arr||stage==='kitchen'||!s.moving;
   updateDisplay(s,ts);
   const v=live.tray.position;
   const pos=vec(v.x,v.z,-v.y);
   let target=pos.clone().add(vec(0,.058,0));
   laser.visible=false;
   if(post){
    const along=.31+.30*range(f,.225,.43)+1.49*range(f,.70,1);
    if(f>=.225||s.actor===false){
     pos.set(7.334,.896,-(2.06+along));v.set(pos.x,-pos.z,pos.y);live.tray.rotation.z=0
    }else if(t>56.2)v.z+=.012*range(t,56.2,56.94);
    for(const g of rings)g.rotation.x=-(along-.31)/.029;
    beltTex.asset.offset.y=-(along-.31)/.207;
    laser.visible=f>=.448&&f<.59;laser.position.set(7.334,.997,-2.516-.315*range(f,.448,.59));
    target=f<.7?pos.clone().add(vec(0,.06,0)):boxTarget
   }else if(stage==='intake'){
    laser.visible=f>.31&&f<.74;laser.position.set(2.894,1.058,-1.66-.33*range(f,.31,.74))
   }
   const pose=cameraPose(s,pos,p);
   if(arr)target=(s.near&&!s.welcomed?entranceTarget:center).clone().add(vec(0,s.near&&!s.welcomed?.23:.53,0));
   if(meal)target=vec(4.23,1.02,4.85);
   if(stage==='kitchen')target=vec(-1,1,-5);
   return {...pose,target}
 }
 function cameraPose(s,pos,p){
  const {stage,progress:f}=s;
  function at(x,y,z,dx,dy,dz){const look=vec(x,y,z);return {at:look,camera:look.clone().add(vec(dx,dy,dz))}}
  function blend(a,b,t){a.at.lerp(b.at,t);a.camera.lerp(b.camera,t);return a}
  if(stage==='welcome'){
   const n=s.approach;
   return at(-7.882,.87,6.29,1.14-.23*n,.58-.24*n,3.16-.742*n)
  }
  if(stage==='intake'){
   const zoom=range(f,0,.33);
   return blend(at(2.965,1.14,-1.53,1.39,.89,1.61),at(2.94,1.064,-1.795,.694,.781,.55),zoom)
  }
  if(stage==='dine')return at(4.209,1.006,4.795,-1.34,.67,1.17);
  if(stage==='return'){
   const n=range(f,.012,.29);
   const arrival=blend(at(7.326,1.076,-2.396,-1.62,.929,1.645),at(7.334,1.083,-2.661,-.476,.9,1.254),n);
   return blend(arrival,at(7.334,1.056,-3.36,-.36,.655,1.862),range(f,.705,.99))
  }
  if(stage==='kitchen')return at(-1.9,1.28,-5.02,4.44,.65,.18);
  return at(p.x,1.1,-p.y,2.5,2.66,1.89)
 }
 function exit(){
  shown=false;activity.visible=false;overlay.visible=false;modelTray.hide();card.visible=false;
  live.light.visible=false;live.blink.intensity=0
 }
 function idle(ts){
  if(shown)exit();
  if(ts-prevTime<45)return;prevTime=ts;
  updateDisplay({wave:-9999,stage:'idle'},ts)
 }
 function hit(ray){
  const list=[service,device,modelTray.group];
  return list.some(g=>g.visible&&ray.intersectObjects(g.children,true).length>0)
 }
 exit();
 return {move,exit,idle,hit}
  function makeTray(){
   const g=group(live.tray);g.name='四格识别盘';
   // Four drawn stainless wells, their rims and top sheet move as one prop.
   const wall=mat(0xc5c8be,.29,.71),wells=[[-.101,-.067],[.101,-.067],[-.101,.067],[.101,.067]];
   const surface=round(.422,.282,.041);
   for(const [x,y] of wells){
    const hole=round(.192,.123,.031);
    const pts=hole.getPoints(8).map(v=>new T.Vector2(v.x+x,v.y+y));
    surface.holes.push(new T.Path(pts));
    const m=solid(g,x,y,.019,.187,.118,.033,.024,wall,.0025);
    const bottom=mesh(g,new T.ShapeGeometry(round(.174,.106,.021)),wall,x,y,.005);
    // A lofted sidewall is needed from all overhead and eye-level angles.
    const pos=[],faces=[];
    const loops=[[.171,.102,.02,.005],[.183,.114,.024,.012],[.190,.121,.03,.033],[.192,.123,.031,.037]];
    let count=0;
    for(let j=0;j<loops.length;j++){
     const [w,h,r,z]=loops[j],ring=round(w,h,r).getPoints(8);ring.pop();count=ring.length;
     for(const p of ring)pos.push(p.x,p.y,z);
     if(j)for(let i=0;i<count;i++){
      const u=(j-1)*count+i,v=(j-1)*count+(i+1)%count;
      faces.push(u,v,u+count,v,v+count,u+count)
     }
    }
    const skin=new T.BufferGeometry();skin.setAttribute('position',new T.Float32BufferAttribute(pos,3));skin.setIndex(faces);skin.computeVertexNormals();
    const side=mesh(g,skin,wall,x,y,0);wall.side=T.DoubleSide;
    m.scale.z=.09;m.position.z=.003
   }
   const lid=new T.ExtrudeGeometry(surface,{depth:.0017,bevelEnabled:true,bevelSegments:3,bevelThickness:.0017,bevelSize:.00145,curveSegments:8});
   mesh(g,lid,trim,0,0,.0363);
   const tag=tex(340,38,(c,w,h,id='HL · 0311')=>{rect(c,0,0,w,h,4,'#114736');txt(c,id,w/2,h/2,31,'#e6fff4')});
   printed(g,0,-.134,.0402,.088,.0099,tag);
   let current='',seed=4217;
   const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
   const sample=(a,b)=>a+random()*(b-a),choose=a=>a[Math.floor(random()*a.length)];
   const smooth=new T.SphereGeometry(1,9,6);
   const rough=new T.IcosahedronGeometry(1,1);
   const lo=new T.IcosahedronGeometry(1,0);
   const blocky=new T.BoxGeometry(1.7,1.7,1.7,4,4,4);
   const bp=blocky.getAttribute('position');
   for(let i=0;i<bp.count;i++){
    const v=vec().fromBufferAttribute(bp,i),u=v.clone().clampScalar(-.52,.52);
    u.add(v.sub(u).normalize().multiplyScalar(.36));bp.setXYZ(i,u.x,u.y,u.z)
   }
   blocky.computeVertexNormals();
   const clumps=[];
   function portion(index,fill,kind){
    const [x,y]=wells[index],part=group(g,x,y,.0065);
    const shapes=new Map();
    function addFood(geo,c,x,y,z,rx,ry,rz,rot,tilt=0){
     const m=new T.Matrix4().compose(vec(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(tilt,0,rot,'ZXY')),vec(rx,ry,rz));
     if(!shapes.has(geo))shapes.set(geo,[]);
     shapes.get(geo).push({m,c:new T.Color(c).multiplyScalar(sample(.83,1.09))})
    }
    const spread=fill?1:.48;
    if(index===0){
     const count=fill?390:107;
     addFood(smooth,0xf9f4df,0,0,.003,.085*spread,.051*spread,fill?.046:.02,0);
     for(let j=0;j<count;j++){
      const r=Math.sqrt(random()),theta=sample(0,pi*2);
      const dx=.083*r*cos(theta)*spread,dy=.05*r*sin(theta)*spread;
      addFood(smooth,choose([0xfff6df,0xfef9ee,0xf9edcf]),dx,dy,(fill?.046:.019)*Math.sqrt(1-r*r)+.004,.0059,.0027,.0027,sample(0,pi),sample(-.5,.5))
     }
    }else if(index===1){
     for(let j=0;j<(fill?78:17);j++){
      const theta=sample(0,pi*2),r=Math.sqrt(random());
      addFood(rough,choose([0xffda5a,0xffce4a,0xffea70,0xfeb62e]),.074*spread*r*cos(theta),.042*spread*r*sin(theta),.009+sample(.002,fill?.034:.016)*(1-r*.5),sample(.008,.023),.011,.009,sample(0,pi),sample(-.94,.94))
     }
    }else if(index===2){
     for(let j=0;j<(fill?14:4);j++){
      const t=j*2.38,r=Math.sqrt(j/(fill?14:4)),x=.064*r*spread*cos(t),y=.033*r*spread*sin(t),z=.021+(1-r)*(fill?.019:.004),a=random()*pi*2;
      addFood(smooth,0x96c843,x-.014*cos(a),y-.014*sin(a),z-.007,.016,.006,.006,a);
      addFood(rough,0x4a922e,x,y,z,.019,.017,.015,a);
      for(let k=0;k<15;k++){
       const u=k*2.4,r=.014*Math.sqrt(k/15);
       addFood(lo,choose([0x296a19,0x418a24,0x599927]),x+r*cos(u),y+r*sin(u),z+.014-r*.42,.0078,.0072,.007,sample(0,pi))
      }
     }
    }else{
     addFood(smooth,0x8b3b12,0,0,.002,.081*spread,.048*spread,.0017,.1);
     for(let j=0;j<(fill?13:4);j++){
      const a=sample(-.64,.64),x=fill?(j%4-1.5)*.036+sample(-.004,.004):(j%2-.5)*.031,
       y=fill?(Math.floor(j/4)%3-1)*.03+sample(-.006,.006):(Math.floor(j/2)-.5)*.026,z=j>=12?.043:.019;
      addFood(blocky,choose([0x9f3912,0x853512,0xc15918]),x,y,z,.021,.017,.016,a,.16);
      addFood(blocky,choose([0xa94416,0x893418,0xba531f,0xbc5e2e,0x893616]),x,y,z+.014,sample(.014,.02),sample(.011,.015),.003,a,.16)
     }
    }
    for(const [geo,items] of shapes){
     const food=new T.InstancedMesh(geo,mat(0xffffff,index===3?.26:.54),items.length);
     items.forEach(({m,c},i)=>{food.setMatrixAt(i,m);food.setColorAt(i,c)});
     food.castShadow=food.receiveShadow=true;part.add(food)
    }
    clumps.push({part,index,fill})
   }
   for(let i=0;i<4;i++){portion(i,true);portion(i,false)}
   const idMark=new T.MeshBasicMaterial({color:0x1e382b});
   block(g,.134,-.134,.04,.011,.008,.0007,idMark);
   return {group:g,hide(){g.visible=false},show(s){
    if(current!==s.id){current=s.id;tag.refresh(current)}
    g.visible=true;
    for(const {part,fill,index} of clumps){
     const start=[39.86,43.81,40.18,42.65][index],transition=range(s.t,start,start+.86);
     const k=s.simulated===false?0:fill?1-transition:s.clear?0:transition;
     const serve=s.t>18.2?1:range(s.t,[14,15.4,16.5,17.4][index],[14.58,16,17.1,18.21][index]);
     part.visible=k*serve>.002;part.scale.z=Math.max(.006,k*serve);
     part.scale.x=part.scale.y=.7+.3*k
    }
   }}
 }

};
})();

