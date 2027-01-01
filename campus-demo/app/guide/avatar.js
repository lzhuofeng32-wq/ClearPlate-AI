;(()=>{
'use strict';
// Xiaosui's original parametric rig, with a deformable smile and a conversational pose controller.
function createModel(THREE,canvas,worldRig=false){
 const C={skin:'#ffcca9',jade:'#238578',deep:'#125955',mint:'#81d8bb',cream:'#fff2d6',gold:'#efae42',lightgold:'#ffdc82',coral:'#ee7052',
 hair:'#3c252b',lock:'#4d3032',cocoa:'#442931',shine:'#754339',brown:'#572f33',ink:'#311b24'};
const pi=Math.PI, tau=pi*2, {sin,cos,sqrt,pow,abs,max,min,exp}=Math;
const mix=(a,b,t)=>a+(b-a)*t, sat=t=>max(0,min(1,t)), sm=t=>sat(t)*sat(t)*(3-2*sat(t)), gauss=(x,y=0)=>exp(-x*x-y*y);
const v3=(x,y,z)=>new THREE.Vector3(x,y,z), rgb=hex=>new THREE.Color(hex);
const materialCache=new Map();
function mat(hex,roughness=.55,metalness=0){
 if(hex?.isMaterial)return hex;
 const key=[hex,roughness,metalness].join('-');
 if(!materialCache.has(key)){
  let material=new THREE.MeshStandardMaterial({color:hex,roughness,metalness});
  material.name=(Object.keys(C).find(k=>C[k]===hex)||'Tone')+' '+material.color.getHexString();
  materialCache.set(key,material);
 }
 return materialCache.get(key)
}
function put(parent,geometry,materialOrHex,name='Detail'){
 const obj=new THREE.Mesh(geometry,mat(materialOrHex));obj.name=name;
 obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;
}
function group3(parent,name,x=0,y=0,z=0){
 const g=new THREE.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g
}
const sphereCache={};
function ball(parent,p,r,m,name='Bead'){
 const k=Math.max(...r), steps=k<.04?8:k<.105?10:k<.4?16:24;
 const g=sphereCache[steps]??=new THREE.SphereGeometry(1,steps,Math.round(steps*.70));
 const obj=put(parent,g,m,name);obj.position.set(...p);obj.scale.set(...r);return obj
}
function line3(parent,pts,radius,m,name='Thread',closed=false){
 const path=new THREE.CatmullRomCurve3(pts.map(p=>v3(...p)),closed);
 return put(parent,new THREE.TubeGeometry(path,Math.max(10,pts.length*3),radius,radius>=.03?10:7,closed),m,name)
}
function paintmat(rough=.64,metal=0){
 const m=mat('#ffffff',rough,metal).clone();m.name='Pigment';m.vertexColors=true;return m
}
function grid3(parent,nu,nv,fn,m,name,reverse=false,seam=false){
 const P=[],K=[],I=[];
 for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
  const p=fn(i/nu,j/nv);P.push(p[0],p[1],p[2]);if(p[3]?.isColor)K.push(p[3].r,p[3].g,p[3].b);
  if(i<nu&&j<nv){let a=i+j*(nu+1),b=a+1,c=a+nu+1,d=c+1;
    if(reverse)I.push(a,c,b,c,d,b);else I.push(a,b,c,c,b,d)}
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(P,3));
 if(K.length)geo.setAttribute('color',new THREE.Float32BufferAttribute(K,3));
 geo.setIndex(I);geo.computeVertexNormals();
 if(seam){
 const N=geo.attributes.normal;
 for(let j=0;j<=nv;j++){let a=j*(nu+1),b=a+nu;
 const n=new THREE.Vector3().fromBufferAttribute(N,a).add(new THREE.Vector3().fromBufferAttribute(N,b)).normalize();
 N.setXYZ(a,n.x,n.y,n.z);N.setXYZ(b,n.x,n.y,n.z)}
 }
 return put(parent,geo,m,name)
}
// Shape-preserving interpolant for cross-sections
function profile(keys,t){
 let n=keys.length-1,i=0;while(i<n-1&&keys[i+1][0]<t)i++;
 let a=keys[i],b=keys[i+1],d=b[0]-a[0],u=sat((t-a[0])/d);
 function slope(j,k){if(j===0||j===n){let h=j===0?0:n-1;return (keys[h+1][k]-keys[h][k])/(keys[h+1][0]-keys[h][0])}
 let l=keys[j-1],p=keys[j],r=keys[j+1],s1=(p[k]-l[k])/(p[0]-l[0]),s2=(r[k]-p[k])/(r[0]-p[0]);
 return s1*s2>0?2*s1*s2/(s1+s2):0}
 let vals=[];for(let k=1;k<a.length;k++)vals.push(mix(a[k],b[k],sm(u))+u*(1-u)*d*((1-u)*slope(i,k)-u*slope(i+1,k)));return vals
}
function weave(g,pts,m,name,front=[0,0,1],steps=0,div=12,decor=null){
 const curve=new THREE.CatmullRomCurve3(pts.map(a=>v3(...a.slice(0,3))),false,'catmullrom',.48);
 const dims=pts.map((a,i)=>[i/(pts.length-1),a[3],a[4]??a[3]]);
 let record;
 function frame(t){
 if(record?.t===t)return record;
 const [w,d]=profile(dims,t),p=curve.getPoint(t),T=curve.getTangent(t);
 const F=typeof front==='function'?front(p,t):v3(...front);
 const X=T.clone().cross(F).normalize(),Z=X.clone().cross(T).normalize();
 record={p,X,Z,t,w,d};return record
 }
 function surf(t,a,extra=0){
 const f=frame(t),k=decor?decor(t,a):1;
 return f.p.clone().addScaledVector(f.X,(f.w*k+extra)*sin(a)).addScaledVector(f.Z,(f.d*k+extra)*cos(a)).toArray()
 }
 const obj=grid3(g,max(8,Math.ceil(div*.62)),Math.ceil((steps||max(16,pts.length*5))*.67),(u,v)=>surf(v,tau*u),m,name,false,true);
 return {obj,surf,frame}
}
function enamel(hex){return mat(hex,.31,.13)}
const gild=mat(C.gold,.32,.52),glint=mat(C.lightgold,.28,.42),pearl=mat('#fff5d9',.28,.09);

function qhead(g){
 const cocoa=mat('#743924',.78),swirl=mat('#82412b',.72),cinnamon=mat('#7d3e2a',.76),espresso=mat('#402016',.42),base=rgb('#ffcca4'),blush=rgb('#ff6f52'),warm=rgb('#ffaf81'),bean=mat('#94b65e',.63);
 const rows=[[3.905,.002,.002,.838],[3.942,.53,.592,.795],[4.018,.924,.824,.76],[4.15,1.254,1.035,.702],[4.33,1.488,1.234,.586],[4.58,1.626,1.373,.534],[4.88,1.647,1.391,.517],[5.24,1.634,1.386,.503],[5.56,1.659,1.365,.471],[6.04,1.659,1.328,.387],[6.49,1.477,1.188,.289],[6.85,1.04,.894,.198],[7.12,.012,.01,.09]];
 function depth(x,y,row=profile(rows,y)){
  const [w,d,z]=row;return z+d*pow(sat(1-pow(abs(x)/w,2.34)),1/2.34)+.055*gauss((abs(x)-.974)/.434,(y-4.674)/.398)
 }
 const skin=paintmat(.76);skin.name='Apricot';
 grid3(g,114,82,(u,v)=>{
  const y=3.905+3.215*(1-cos(v*pi))/2,a=(u-.5)*tau,r=profile(rows,y),x=r[0]*sin(a),k=sm(cos(a)*5);
  let z=cos(a)>0?depth(x,y,r):r[2]+cos(a)*r[1];
  const f=Math.hypot((abs(x)-1.071)/.362,(y-4.703)/.346);
  const color=base.clone().lerp(warm,.37*pow(abs(sin(a)),2)+.36*sm((4.44-y)*2.35)).lerp(blush,k*(.35*gauss(f/1.13)+.54*sm((1.092-f)*5.34)));
  return [x,y,z,color]
 },skin,'Peach cheeks',false,true);
 for(let s of [-1,1]){
  ball(g,[s*1.722,4.681,.66],[.368,.391,.263],'#ffba8e','Ear');
  ball(g,[s*1.775,4.362,.859],[.115,.119,.109],bean,'Jade stud');
  const x=s*.697,y=5.116;
  const eye=group3(g,'Cocoa eyes',x,y,depth(x,y)+.019);eye.rotation.y=.322*s;
  ball(eye,[0,0,0],[.235,.34,.084],espresso,'Chocolate');
  const shine=mat('#fff8d6',.55);shine.emissive.set('#ffedc3');shine.emissiveIntensity=.22;
  ball(eye,[-.055,.101,.078],[.071,.083,.019],shine,'Starlight');
  ball(eye,[.067,-.053,.081],[.024,.023,.011],'#b3815a','Bounce');
  weave(eye,[[s*.123,.159,0,.018],[s*.194,.143,.014,.051],[s*.266,.149,.014,.043],[s*.307,.192,.007,.029],[s*.322,.246,.001,.001]],espresso,'Little lash',[0,0,1],24,12);
  for(let i=0;i<2;i++){
    let X=(1.024+.148*i)*s,Y=4.762+.01*i;
    ball(g,[X,Y,depth(X,Y)+.007],[.038,.04,.015],'#ffe5b9','Peach dot').rotation.y=s*.44
  }
  const brow=[[.505,5.706,.004],[.539,5.741,.044],[.637,5.779,.057],[.731,5.779,.049],[.801,5.744,.03],[.817,5.725,.001]];
  weave(g,brow.map(([x,y,r])=>[x*s,y,depth(x,y)+.014,r,.72*r]),'#603422','Little brow',[0,0,1],27,10);
 }
 ball(g,[0,4.966,depth(0,4.966)-.006],[.082,.064,.053],'#ffc39b','Button nose');
 function smile(u,v){
   const x=.253*u, y=4.793+.043*pow(abs(u),2.44)-.378*(1-v)*sqrt(max(.00001,1-u*u))-.035*pow(abs(u),16);
   return [x,y,depth(x,y)+.014+.028*(1-u*u)*sin(v*pi)]
 }
 const mouth=paintmat(.73);mouth.name='Small smile';
 // Reproject the corners and lower lip onto the sculpted cheeks as the jaw opens.
 const smileObj=grid3(g,30,14,(a,b)=>{
   const u=sin((a-.5)*pi),p=smile(u,b);
   const c=rgb('#812220').lerp(rgb('#bd3b31'),1-b).lerp(rgb('#ff8068'),.99*sm(14*(.54-b-u*u*.36)));
   return [...p,c]
 },mouth,'Smile');
 let lastW=-1, lastH=-1;
 g.userData.talk=(w,h)=>{
   if(abs(w-lastW)+abs(h-lastH)<.004)return;
   lastW=w;lastH=h;
   const geo=smileObj.geometry,pos=geo.attributes.position;
   for(let i=0;i<pos.count;i++){
     const u=sin(((i%31)/30-.5)*pi),v=Math.floor(i/31)/14;
     const x=w*.28*u,y=4.75+.077*pow(abs(u),2.7)-.362*h*(1-v)*sqrt(max(.00001,1-u*u))+.05*h-.035*pow(abs(u),16);
     pos.setXYZ(i,x,y,depth(x,y)+.022+.028*(1-u*u)*sin(v*pi))
   }
   pos.needsUpdate=true;geo.computeVertexNormals();
 }
 // Smooth waves, rolled into one continuous scalloped volume at the nape.
 let wave=[[3.151,.23,.148,-.622],[3.198,1.294,.666,-.575],[3.395,2.045,1.24,-.564],[3.659,2.427,1.585,-.517],[4.045,2.623,1.756,-.496],[4.276,2.584,1.793,-.464],[4.858,2.322,1.741,-.409],[5.491,2.265,1.787,-.366],[6.13,2.142,1.671,-.335],[6.646,1.831,1.432,-.292],[7.073,1.397,1.114,-.221],[7.408,.805,.665,-.137],[7.55,.003,.002,-.087]];
 const hairMat=paintmat(.74);hairMat.name='Chestnut';
 grid3(g,88,53,(u,v)=>{
   let t=tau*u,y=3.151+4.399*(1-cos(pi*v))*.5;
   let [w,d,z0]=profile(wave,y);
   const k=sm((y-3.15)*2.9)*sm((7.44-y)*.44), a=t+.065*sin(t*3)*cos(2.54*y);
   let ripple=.056*cos(8*a)+.018*cos(13*a);
   let x=w*sin(t)*(1+k*ripple);
   let z=z0+cos(t)*d*(1+k*(.087*cos(8*a)+.029*cos(14*a)));
   z-=(.722+.245*sm((5-y)*1.7))*sm(cos(t)*1.5)*sm((6.2-y)*.81);
   y+=.13*(1-sm((y-3.3)*1.45))*(1-cos(8*a))*sm((y-3.15)*8);
   const color=rgb('#763824').lerp(rgb('#86422a'),.42+.23*cos(8*a)*k+.29*sm((y-4)*.45));
   return [x,y,z,color]
 },hairMat,'Toffee waves',false,true);
 ball(g,[0,5.81,-.018],[2.061,1.691,1.635],cocoa,'Crown');
 // Soft outer curls
 for(let s of [-1,1]){
  const knots=[[1.296,3.426,-.22,.01,.013],[1.598,3.497,-.324,.267,.448],[1.964,3.751,-.345,.519,.763],[2.174,4.106,-.367,.586,.916],[2.19,4.426,-.341,.592,.916],[1.977,4.9,-.299,.498,.875],[1.853,5.482,-.275,.446,.767],[1.732,5.995,-.192,.371,.64],[1.448,6.62,-.027,.162,.328],[1.126,6.93,.026,.014,.034]];
  weave(g,knots.map(([x,...p])=>[x*s,...p]),cinnamon,'Curls',[0,0,1],60,36);
  const locks=[[1.514,4.651,1.047,.003,.003],[1.588,4.794,1.029,.11,.139],[1.677,5.153,.808,.216,.281],[1.628,5.539,.787,.228,.245],[1.521,5.911,.785,.021,.065]];
  weave(g,locks.map(([x,...p])=>[x*s,...p]),cocoa,'Temple curls',[0,0,1],32,22);
 }
 // Pillow-like divided curtain fringe
 for(let s of [-1,1]){
  const fringe=[[-.02,6.759,1.262,.001,.001],[.109,6.898,1.268,.259,.319],[.296,6.932,1.235,.446,.531],[.585,6.89,1.265,.472,.622],[.892,6.581,1.316,.516,.646],[1.18,6.158,1.329,.517,.631],[1.493,5.767,1.245,.477,.583],[1.809,5.549,1.085,.428,.541],[2.016,5.561,.982,.337,.408],[2.187,5.655,.857,.247,.308],[2.261,5.752,.793,.174,.214],[2.292,5.807,.764,.117,.145],[2.305,5.843,.742,.059,.069],[2.308,5.853,.736,.002,.002]];
  weave(g,fringe.map(([x,y,z,w,d],i)=>[x*s,y+(s===1?.06:0)*sm(i/7),z+(s<0?.038:0),w,d]),s===1?cinnamon:swirl,'Caramel fringe',[0,0,1],75,36);
 }
 // Sprout
 for(let s of [-1,1]){
   let path=[[.02,7.283,0,.018,.02],[.012,7.474,-.009,.086,.087],[.109,7.685,.014,.113,.11],[.315,7.836,.07,.219,.185],[.569,7.936,.076,.296,.218],[.801,7.991,.061,.268,.183],[.958,8.023,.025,.164,.116],[1.015,8.04,.014,.002,.001]];
   weave(g,path.map(([x,y,z,w,d],i)=>[x*s,y+.099*s*sm(i/7),z,w,d]),s===1?'#abcc6a':'#99bc5e','Sprout',[0,0,1],50,28);
 }
 const pin=group3(g,'Wheat hairpin',1.51,6.116,1.824);
 pin.rotation.y=.463;pin.rotation.z=.329;pin.rotation.x=-.328;
 const honey=mat('#ffae22',.49,.09),sun=mat('#ffc13a',.49,.06);
 ball(pin,[0,.257,0],[.042,.413,.047],honey,'Stem');
 for(let i=0;i<3;i++){
   for(let s of [-1,1]){
    let grain=ball(pin,[.111*s,.091+.201*i+s*.016,.038],[.106,.201,.102],s===1?honey:sun,'Grain');
    grain.rotation.z=-s*(.61-.065*i)
   }
 }
 ball(pin,[0,.686,.017],[.112,.169,.098],sun,'Crown');
 ball(pin,[.212,-.073,.016],[.211,.124,.086],bean,'Leaf').rotation.z=.516;
}
function createXS(){
 const g=new THREE.Group();g.name='小穗 · 萌芽';
 if(typeof qlegs==='function')qlegs(group3(g,'Shoes'));
 if(typeof qoutfit==='function')qoutfit(group3(g,'Pleats'));
 if(typeof qarms==='function')qarms(group3(g,'Hello'));
 const pivot=group3(g,'小穗',0,4,0),h=group3(pivot,'Sprout',0,-4,0);
 qhead(h);pivot.rotation.z=.061;return g
}

function qoutfit(parent){
  const {sin,cos,PI,pow,abs,exp}=Math,turn=2*PI;
  const cream=mat('#fff0cc',.78),green=mat('#81ab6c',.72),pale=mat('#bed88e',.74),yellow=mat('#ffb131',.64),sun=mat('#ffc044',.63);
  const b=(p,r,m,n)=>ball(parent,p,r,m,n);
  function loft(rows,n,m,name,modify){
    grid3(parent,n,rows.length-1,(u,v)=>{
      const a=u*turn,[y,w,d]=rows[Math.round(v*(rows.length-1))];
      if(modify)return modify(a,y,w,d,v);
      return [w*sin(a),y,d*cos(a)];
    },m,name,false,true);
  }
  b([0,3.882,0],[.428,.527,.409],'#ffbf91','Neck');
  const hem=(a,y,w,d,v)=>{
    const gap=.29*exp(-17*abs(sin(a)))+.072*pow(abs(sin(a)),5);
    return [w*sin(a),y+gap*pow(Math.max(0,1-Math.max(0,y-2.35)/.69),1.53),d*cos(a)];
  };
  loft([[2.37,.38,.35],[2.27,.936,.746],[2.263,1.017,.788],[2.278,1.08,.84],[2.31,1.106,.854],
    [2.35,1.109,.853],[2.4,1.085,.834],[2.475,1.028,.803],[2.57,.963,.771],[2.683,.916,.741],
    [2.823,.872,.719],[3.007,.844,.696],[3.213,.843,.667],[3.397,.861,.637],[3.506,.867,.592],
    [3.58,.832,.563],[3.65,.739,.531],[3.704,.587,.481],[3.759,.418,.382],[3.766,.15,.16]],112,cream,'Cloud tunic',hem);
  const collar=(a,y,w,d)=>[w*sin(a),y-.144*exp(-6*abs(sin(a)))*Math.max(0,cos(a)),d*cos(a)];
  loft([[3.689,.481,.463],[3.756,.495,.485],[3.85,.494,.482],[3.885,.485,.474],[3.907,.451,.441],[3.91,.346,.338]],80,cream,'Mandarin collar',collar);
  loft([[3.823,.488,.479],[3.846,.503,.495],[3.902,.502,.494],[3.934,.488,.478],[3.95,.461,.449],[3.93,.363,.355]],80,green,'Leaf green neckline',collar);
  line3(parent,[[0,2.621,.853],[0,2.68,.811],[0,2.73,.777],[0,2.799,.751],[0,2.875,.723],[0,3.01,.695],[0,3.22,.666],[0,3.4,.636],[0,3.565,.574],[0,3.668,.517]],.009,'#efdab1','Tunic seam');
  for(const [y,z] of [[3.49,.613],[3.263,.666]]){
    for(const s of [-1,1])b([.178*s,y,z],[.083,.081,.074],yellow,'Knot');
    b([0,y,z+.033],[.184,.042,.043],yellow,'Frog closure');
  }
  function badge(x,y,h=0){
    const w=.859+.14*Math.max(0,2.9-y)+.45*Math.max(0,2.65-y),d=.711+.14*(2.866-y)+.19*Math.max(0,2.65-y);
    return [x,y,d*Math.sqrt(1-(x/w)**2)+h];
  }
  function pod(x,y,rx,ry,ang,m,n){
    const o=b(badge(x,y,.017),[rx,ry,.051],m,n);
    o.rotation.order='YXZ';o.rotation.y=.604;o.rotation.x=-.18;o.rotation.z=ang;
  }
  line3(parent,[[.489,2.403],[.545,2.526],[.582,2.69],[.617,2.902]].map(p=>badge(...p,.025)),.027,yellow,'Wheat stalk');
  pod(.44,2.538,.064,.127,.726,green,'Wheat leaf');
  pod(.678,2.547,.074,.14,-.801,green,'Wheat leaf');
  for(let i=0;i<3;i++){
    const x=.55+.026*i,y=2.582+.121*i;
    pod(x-.049,y,.067,.106,.63,sun,'Wheat kernel');
    pod(x+.057,y+.024,.072,.11,-.601,yellow,'Wheat kernel');
  }
  pod(.626,2.935,.062,.107,-.077,sun,'Wheat tip');
  function flutes(a,y,w,d) {
    const f=pow((1+cos(16*a))*.5,3.9),s=(.055*f-.018*cos(16*a+PI))*(w/1.5);
    return [(w-s)*sin(a),y+Math.min(w,1)*(.055*pow(abs(sin(a)),2)+.031*f*Math.max(0,1-(y-1.27)*5)),(d-.82*s)*cos(a)];
  }
  b([0,1.49,0],[.31,.083,.35],green,"Skirt base");
  const edge=[1.571,1.464,1.191];
  loft([[1.403,.001,.001],[1.404,.794,.632],[1.35,1.173,.909],[1.278,1.394,1.122],[1.26,1.474,1.189],[1.279,1.525,1.224],[1.32,1.55,1.243],[1.381,1.55,1.245],[1.466,1.52,1.229],edge],128,green,'Scalloped hem',flutes);
  loft([edge,[1.694,1.397,1.136],[1.818,1.323,1.075],[1.954,1.227,.986],[2.09,1.122,.901],[2.227,.99,.796],[2.35,.858,.693],[2.506,.703,.566],[2.546,.005,.005]],128,pale,'Pleated skirt',flutes);
  for(const s of [-1,1]){
    weave(parent,[[.031*s,2.805,-.763,.118,.116],[.21*s,2.825,-.786,.183,.139],[.427*s,2.848,-.783,.237,.161],[.535*s,2.85,-.769,.228,.143],[.591*s,2.858,-.756,.163,.094],[.612*s,2.86,-.751,.003,.003]],green,'Bow loop',[0,0,-1],28,24);
    weave(parent,[[.061*s,2.768,-.781,.102,.066],[.205*s,2.556,-.845,.142,.075],[.317*s,2.321,-.91,.181,.086],[.363*s,2.218,-.935,.183,.076],[.384*s,2.173,-.94,.156,.059],[.395*s,2.147,-.941,.003,.003]],green,'Bow ribbon',[0,0,-1],26,22);
  }
  b([0,2.812,-.853],[.139,.163,.143],green,'Bow tie');
}

function qlegs(parent) {
 const skin=mat('#ffbf91',.73),cream=mat('#fff0cc',.78),green=mat('#81ab6c',.74);
 for(const side of [-1,1]){
  const foot=group3(parent,side>0?'Left bootie':'Right bootie',side*.47,0,side*.014);
  foot.rotation.y=side*.057;
  function loft(name,material,rows,round=0){
   const keys=rows.map((row,i)=>[i,...row]);
   return grid3(foot,26,(rows.length-1)*3,(u,v)=>{
    const [y,w,d,z]=profile(keys,(rows.length-1)*v);
    const c=cos(tau*u),s=sin(tau*u);
    return [s*w*(1+round*c*c),y,z+c*d];
   },material,name,false,true)
  }
  loft('Peach leg',skin,[
    [.63,0,0,0],[.7,.315,.31,0],[.835,.39,.385,0],
    [.93,.404,.41,0],[1.1,.414,.429,.001],[1.29,.412,.425,0],
    [1.6,.418,.418,0],[1.81,.407,.407,0],[1.85,0,0,0]
  ]);
  loft('Cream sock',cream,[
    [.33,0,0,0],[.384,.33,.34,0],[.46,.374,.395,0],
    [.633,.388,.398,0],[.8,.402,.405,0],[.87,.41,.412,0],
    [.898,.417,.42,0],[.918,.415,.418,0],[.931,.402,.405,0],[.93,.37,.37,0],[.91,0,0,0]
  ]);
  loft('Folded edge',mat('#ffebc5',.75),[
    [.83,0,0,0],[.835,.39,.398,0],[.842,.412,.418,0],
    [.858,.418,.423,0],[.917,.424,.426,0],[.931,.416,.418,0],[.936,.398,.4,0],[.932,0,0,0]
  ]);
  loft('Soft sole',mat('#f6d69e',.76),[
    [0,0,0,.245],[0,.299,.548,.245],[.004,.354,.615,.245],
    [.024,.397,.661,.245],[.065,.431,.689,.245],[.119,.445,.702,.245],
    [.141,.443,.7,.245],[.152,.431,.688,.245],[.155,0,0,.245]
  ],.19);
  loft('Marshmallow boot',cream,[
    [.134,0,0,.245],[.138,.427,.678,.245],[.15,.447,.702,.245],
    [.185,.462,.714,.245],[.277,.464,.715,.245],[.368,.454,.699,.236],
    [.451,.432,.655,.216],[.505,.414,.583,.165],[.546,.403,.526,.113],
    [.584,.391,.458,.053],[.618,.37,.391,.009],[.624,.345,.346,.002],
    [.604,0,0,0]
  ],.19);
  const bow=group3(foot,'Leaf bow',0,.557,.682);
  bow.rotation.x=-.91;
  for(const k of [-1,1]){
   weave(bow,[
    [0,0,0,.033,.039],[k*.045,0,0,.082,.06],
    [k*.144,0,0,.126,.081],[k*.207,0,-.008,.131,.08],
    [k*.25,0,-.013,.097,.063],[k*.269,0,-.016,.038,.027],
    [k*.271,0,-.018,0,0]
   ],green,'Leaf loop',[0,0,1],28,24,(t,a)=>1-.08*gauss((t-.27)/.2)*cos(4*a));
  }
  ball(bow,[0,0,.023],[.075,.096,.083],green,'Leaf knot');
 }
}

// Motion rig. All joint tracks are shared by the renderer and glTF.
function makeShow(){
 const root=group3(new THREE.Group(),'Xiaosui');root.removeFromParent();
 const leap=group3(root,'JumpRoot'),legs=group3(leap,'Feet');qlegs(legs);
 const hips=group3(leap,'Hips',0,2.42,0),body=group3(hips,'Jacket',0,-2.42,0);qoutfit(body);
 const skirt=group3(leap,'Skirt',0,2.42,0),skirtMesh=group3(skirt,'Fold',0,-2.42,0);
 for(let item of [...body.children])if(['Skirt base','Scalloped hem','Pleated skirt'].includes(item.name))skirtMesh.add(item);
 const neck=group3(body,'Nod',0,4,0),head=group3(neck,'Head',0,-4,0);qhead(head);
 const rad=pi/180,down=v3(0,-1,0);
 function swivel(p,items,label,x,y,z){
   const node=group3(p,label,x,y,z),inside=group3(node,label+'Parts',-x,-y,-z);
   inside.add(...items);return node
 }
 const mouth=swivel(head,head.children.filter(o=>o.name.startsWith('Smile')),'Grin',0,4.79,1.925);
 const sides=[-1,1].map((s,i)=>{
  const end=i?'L':'R';
  const tip=swivel(head,[head.children.filter(n=>n.name==='Sprout')[0]],'Shoot'+end,0,7.46,0);
  const curl=swivel(head,[head.children.filter(n=>n.name==='Curls')[0]],'Locks'+end,1.83*s,5.52,-.3);
  const eye=head.children.filter(n=>n.name==='Cocoa eyes')[0];
  eye.name='Eye'+end;
  const brow=swivel(head,[head.children.filter(n=>n.name==='Little brow')[0]],'Brow'+end,s*.68,5.75,1.68);
  const lid=group3(head,'Lid'+end,...eye.position.toArray());lid.rotation.y=eye.rotation.y;
  weave(lid,[[-.241,-.031,.002,.002],[-.215,.016,.007,.028],[-.138,.081,.009,.038],[.001,.119,.012,.044],[.14,.081,.009,.038],[.219,.009,.006,.029],[.24,-.031,.001,.002]],'#4b2419','Joy',[0,0,1],26,10);
  const foot=legs.children[0],step=group3(legs,'Ankle'+end,.47*s,1.57,.014*s);
  foot.position.set(0,-1.57,0);step.add(foot);
  const shoulder=group3(body,'Sleeve'+end,s*.722,3.395,.019),elbow=group3(body,'Hand'+end);
  const cotton=mat('#fff0cc',.7),peach=mat('#ffbf91',.68);
  weave(shoulder,[[0,.319,0,.001],[0,.3,0,.123],[0,.245,0,.237],[0,.119,0,.346],[0,-.034,0,.433],[0,-.212,0,.472],[0,-.365,0,.468],[0,-.512,0,.433],[0,-.588,0,.386],[0,-.617,0,.316],[0,-.586,0,.261],[0,-.53,0,.001]],cotton,'Puff',[0,0,1],41,30);
  weave(elbow,[[0,.278,0,.001],[0,.227,0,.153],[0,.146,0,.237],[0,.022,0,.276],[0,-.197,0,.28],[0,-.405,0,.291],[0,-.629,0,.315],[0,-.762,0,.325],[0,-.886,0,.3],[0,-.994,0,.239],[0,-1.067,0,.161],[0,-1.101,0,.074],[0,-1.11,0,.001]],peach,'Mitten',[0,0,1],48,32);
  function aim(upper,lower,ext){
    elbow.scale.y=1+ext;shoulder.scale.y=1+ext*.5;
    let v=v3(upper[0]*s,upper[1],upper[2]).normalize();
    shoulder.quaternion.setFromUnitVectors(down,v);
    elbow.position.copy(shoulder.position).addScaledVector(v,.505+ext*.32);
    elbow.quaternion.setFromUnitVectors(down,v3(lower[0]*s,lower[1],lower[2]).normalize())
  }
  return {s,end,eye,lid,tip,curl,step,aim,brow}
 });
 const sparkles=[];
 for(let i=0;i<4;i++){
   const geo=new THREE.Shape();
   geo.moveTo(0,1);geo.bezierCurveTo(.18,.31,.17,.26,.71,0);geo.bezierCurveTo(.17,-.24,.16,-.31,0,-1);
   geo.bezierCurveTo(-.16,-.31,-.17,-.24,-.71,0);geo.bezierCurveTo(-.17,.26,-.18,.31,0,1);
   const p=put(root,new THREE.ExtrudeGeometry(geo,{depth:.1,bevelEnabled:true,bevelThickness:.085,bevelSize:.046,bevelSegments:3,curveSegments:12}),mat(i%2?'#ffc752':'#ffac26',.4,.1),'Twinkle');sparkles.push(p);
 }
 const heartPath=new THREE.Shape();heartPath.moveTo(0,-.86);heartPath.bezierCurveTo(-.21,-.68,-1,.01,-1,.49);heartPath.bezierCurveTo(-1,1.1,-.28,1.24,0,.69);heartPath.bezierCurveTo(.28,1.24,1,1.1,1,.49);heartPath.bezierCurveTo(1,.01,.21,-.68,0,-.86);
 const heart=put(root,new THREE.ExtrudeGeometry(heartPath,{depth:.06,bevelEnabled:true,bevelSize:.123,bevelThickness:.175,bevelSegments:7,curveSegments:28}),mat('#ff685b',.46),'Love');
 const vecMix=(a,b,u)=>a.map((v,i)=>mix(v,b[i],u));
 function sample(id,t){
   t=Math.max(0,Math.min(3,t));
   const ramp=(a,b)=>sm((t-a)/(b-a)),win=(a,b,c,d)=>ramp(a,b)*(1-ramp(c,d)),bump=(a,b,c)=>win(a,b,b,c);
   const pulse=(a,d)=>{const u=sat((t-a)/d);return 4*u*(1-u)};
   const cycle=(start,dur)=>sin(tau*(t-start)/dur);
   const W=id===0,J=id===1,B=id===2;
   const life=pow(sin(pi*t/3),2);
   const wave=W?win(.15,.70,2.19,2.82):0;
   const wag=W?win(.46,.73,2.12,2.49)*cycle(.64,.58):0;
   const lean=W?win(.13,.8,1.85,2.81):0;
   const bow=B?win(.55,1.31,1.72,2.44):0;
   const hold=B?win(.07,.63,2.15,2.84):0;
   const fly1=J?pulse(.57,.53):0,fly2=J?pulse(1.48,.65):0;
   const air=fly1+fly2,up=fly1*.76+fly2*1.19;
   const rise=J?win(.345,.7,.952,1.28)+win(1.226,1.588,2.03,2.334):0;
   const compress=J?bump(.105,.399,.57)*.237+bump(1.099,1.243,1.48)*.293+bump(2.13,2.28,2.535)*.252-bump(2.52,2.63,2.85)*.042:0;
   const bounce=W?-.095*bump(.076,.271,.468)+.065*bump(.4,.605,.889)+.051*sin(tau*(t-.55)/.584)*lean-.05*bump(2.418,2.639,2.94):B?.061*bump(.1,.437,.74)-.117*bow+.048*bump(2.29,2.49,2.72):0;
   const bob=.028*(1-cos(t*tau/3))+bounce-compress;
   const roll=W?(-3.5*lean+.86*wag):J?(2*fly1-3.1*fly2):0;
   const pitch=B?22*bow-2.2*bump(.14,.417,.76)-1.75*bump(2.25,2.46,2.72):J?19*compress-2.4*air:1.9*lean;
   leap.position.y=up;
   hips.position.set((W?.038*lean:0),2.42+bob,-.135*bow);
   hips.rotation.set(pitch*rad,(W?4.1*lean:J?-6*fly1+7*fly2:0)*rad,roll*rad,'YXZ');
   skirt.position.set(hips.position.x,2.42+bob,-.119*bow);
   skirt.rotation.set((pitch*.37)*rad,hips.rotation.y*.63,roll*rad*.56,'YXZ');
   const f=.052*air+.15*compress;
   skirt.scale.set(1+f,1-f*.68,1+f);
   const follow=B?win(.656,1.386,1.835,2.455):0;
   const nod=W?(-3.8*lean+5.6*bump(.1,.3,.52)+3.5*bump(1.52,1.75,2.04)):J?(16*compress-3.2*air):12.5*follow-4*bump(2.28,2.56,2.9);
   neck.rotation.set(nod*rad,(W?-7.2*lean:J?7*fly1-9*fly2:0)*rad,(3.48+W*(-9*lean-1.36*wag)+J*(3.5*fly1-8*fly2-11*compress)+B*(-3.48*hold+5*bump(2.34,2.59,2.97)))*rad,'YXZ');
   neck.position.y=4+.057*(bow+rise)+.029*lean;
   const bigSmile=J?win(.50,.66,1.052,1.206)+win(1.4,1.53,2.12,2.29):0;
   const blink=W?win(.141,.225,.262,.375)+win(2.164,2.252,2.289,2.403):B?win(.799,.943,1.948,2.136):win(2.685,2.763,2.789,2.909);
   const squeeze=max(blink,bigSmile);
   const leafMotion=J?(bump(.22,.433,.67)*-18+bump(.62,.885,1.12)*13-23*bump(1.083,1.247,1.493)+17*bump(1.5,1.796,2.15)-25*bump(2.12,2.285,2.506)+11*bump(2.451,2.586,2.732)-5*bump(2.71,2.822,3)):W?7*cycle(.27,.596)*lean:9*cycle(.612,.88)*life;
   mouth.scale.set(1+.114*bigSmile,.975+.025*cos(t*tau/3)+.035*wave+.035*bigSmile-.115*bow,1);
   for(const {s,eye,lid,tip,step,curl,brow,aim} of sides){
     const wink=W&&s===1?win(1.125,1.224,1.485,1.602):0;
     let close=max(squeeze,wink);
     eye.scale.set(1-.142*close,max(.001,1-close*1.50),max(.001,1-close*1.50));
     eye.position.y=5.116-.036*close;
     lid.scale.setScalar(max(.00015,sm((close-.60)/.40)));
     brow.position.y=5.75+.046*rise-.075*close+.045*lean+.044*hold;
     tip.rotation.set((8*cycle(.23,1.25)*life-14*follow+11*bow)*rad,0,rad*(s*leafMotion+(W?5.1*wag:0)));
     curl.rotation.z=s*rad*(leafMotion*.256-1.8*air)+(W?-.022*wag:0);
     step.rotation.set(rad*((s<0?10:2)*fly1+(s<0?1:13)*fly2),0,s*rad*((s>0?6:11)*fly1+(s>0?14:7)*fly2));
     step.position.y=1.57+(s>0?.115*fly2:.088*fly1);
     let upper=[.598,-.85,.127],lower=[.527,-.851,.208];
     if(W){
       if(s<0){
        upper=vecMix(upper,[.929-.139*wag,.127+.054*wag,.716+.106*wag],wave);
        lower=vecMix(lower,[.738-.435*wag,.498+.154*wag,.706+.193*wag],wave);
        upper[2]+=.34*sin(pi*wave);lower[2]+=.392*sin(pi*wave);
       }else{
        upper=vecMix(upper,[.84,-.64,.07],lean);lower=vecMix(lower,[.62,-.772+.122*wag,.24],lean)
       }
     }else if(J){
       upper=vecMix(upper,[.82,.06+.069*fly2,.648],rise);
       lower=vecMix(lower,[.765,.586+.194*fly2,.671],rise);
       lower[2]+=.359*sin(pi*rise);lower[1]-=.42*compress;
     }else{
       upper=vecMix(upper,[.073,-.584,.862],hold);
       lower=vecMix(lower,[-.662,.102+.082*bow,.794],hold);
       lower[2]+=.37*sin(pi*hold)
     }
     aim(upper,lower,W&&s<0?.183*wave:J?.077*rise:0)
   }
   const extra=(obj,x,y,z,size,rot)=>{const vis=win(0,.197,2.782,3);obj.position.set(x*vis,y*vis,z*vis);obj.rotation.z=rot*vis;obj.scale.setScalar(max(.0001,size))};
   const star=(n,x,y,start,len,r,sgn)=>{
     let q=sat((t-start)/len),a=sm(q/.29)*(1-sm((q-.555)/.445));extra(sparkles[n],x+.27*sgn*q,y+.48*q,1.61,r*a,(q-.5)*.98*sgn)
   };
   if(W){
    star(0,-3.01,4.28,.412,.78,.32,-1);star(1,-2.934,5.004,.576,.59,.161,1);
    star(2,-3.24,4.457,1.488,.734,.21,1);star(3,-2.91,4.982,1.78,.568,.135,-1)
   }else if(J){
    star(0,3.09,5.33,.45,.81,.338,1);star(1,-3.05,4.88,.57,.703,.226,-1);
    star(2,-3.033,5.62,1.347,.92,.372,-1);star(3,3.08,5.08,1.552,.823,.266,1)
   }else{
    star(0,3.72,5.42,1.346,.766,.192,1);star(1,2.642,6.511,1.495,.684,.137,-1);
    star(2,-2.907,4.112,1.297,.756,0,-1);star(3,3.117,4.18,1.565,.719,0,1)
   }
   const love=B?win(.784,1.206,1.928,2.421):0;
   extra(heart,3.09+.109*life,4.607+1.922*ramp(.785,2.476),1.36,love*(.364+.051*cycle(.97,.502)),-.185+.112*cycle(.87,1.344)*love)
 }
 const clips=['Wave','HappyHop','ThankYou'].map((name,i)=>({name,duration:3,sample:t=>sample(i,t)}));
 let counter=0;root.traverse(o=>o.name='XS'+String(counter++).padStart(3,'0')+'_'+o.name.replace(/[^a-zA-Z0-9]/g,''));
 clips[0].sample(0);
 return {root,clips,hips,neck,sides,mouth,skirt,sparkles,head}
}

 const gl=worldRig?null:new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
 if(gl){
 gl.outputColorSpace=THREE.SRGBColorSpace;
 gl.shadowMap.enabled=true;gl.shadowMap.type=THREE.PCFSoftShadowMap;
 }
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-4,4,4,-4,.1,80);
 const rig=makeShow(),{root,hips,neck,sides,skirt,head,mouth}=rig;
 scene.add(root);
 scene.add(new THREE.HemisphereLight(0xfff8ee,0xffdcc4,1.67));
 function key(col,intensity,p){
   const lamp=new THREE.DirectionalLight(col,intensity);lamp.position.set(...p);lamp.target.position.set(0,4.1,0);
   scene.add(lamp,lamp.target);return lamp
 }
 const sun=key(0xfff4e8,1.72,[-4.2,11.5,7.2]);
 sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-4.9,right:4.9,top:4.9,bottom:-4.9,near:.1,far:23});
 sun.shadow.mapSize.set(512,512);sun.shadow.bias=-.00065;sun.shadow.normalBias=.02;
 key(0xe6f5ff,.73,[5,6.1,6.5]);
 key(0xffebc9,3.4,[3,9.7,-6]);
 key(0xffebc9,1.45,[-4,8,-6]);
 const matShadow=new THREE.ShaderMaterial({
   vertexShader:'varying vec2 coord; void main(){coord=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 coord; void main(){float d=dot(coord,coord);gl_FragColor=vec4(.04,.09,.01,.28*exp(-d*22.)+.26*exp(-d*72.));}',
   transparent:true,depthWrite:false,side:THREE.DoubleSide
 });
 const shadow=new THREE.Mesh(new THREE.PlaneGeometry(9,4.7),matShadow);
 shadow.rotation.x=-pi*.5;shadow.position.set(0,-.012,.18);root.add(shadow);
 function fit(w,h,snap=0){
   const a=w/h;
   gl.setSize(w,h,false);
   const span=snap?6.7:max(8.78,6.55/a);
   camera.left=-span*a/2;camera.right=-camera.left;camera.bottom=-span/2;camera.top=-camera.bottom;
   camera.updateProjectionMatrix();
   const focus=snap?5.29:4.185;
   camera.position.set(0,focus+1.6,21);
   camera.lookAt(0,focus,0)
 }
 const down=[.598,-.85,.127],fore=[.527,-.851,.208];
 function paint(t,wave,listen,think,say,jaw){
   const saluting=wave>=0 && wave<3;
   rig.clips[0].sample(saluting?wave:0);
   if(saluting)for(const sparkle of rig.sparkles)sparkle.position.x= Math.max(sparkle.position.x,-3.08);
   const neutral=saluting?sm((wave-2.66)/.34):1;
   const flow=sin(1.86*t), tilt=sin(1.24*t),breathe=.041*(1+flow)*neutral;
   const glance=sin(.91*t);
   root.rotation.y=-.13+.051*glance-.15*listen+.055*think;
   hips.position.y+=breathe;
   hips.rotation.z+=neutral*(.021*tilt+.059*listen-.03*think);
   hips.rotation.x+=neutral*(.025*flow+.082*listen);
   skirt.position.y+=breathe*.84;
   skirt.rotation.z+=neutral*(.012*tilt+.028*listen-.018*think);
   neck.rotation.x+=neutral*(-.036+.038*sin(t*2.03)+.057*say*sin(t*6.07)-.13*think-.05*listen);
   neck.rotation.z+=neutral*(-.015+.038*sin(t*1.57)+.102*listen-.134*think-.048*say);
   neck.rotation.y+=neutral*(.059*tilt-.125*think+.087*listen+.05*say*sin(t*2.76));
   const blinkAt=(t+2.68)%4.28, close=sm((.119-abs(blinkAt-.128))/.072);
   const emphasis=.5+.5*sin(3.7*t+.32*flow);
   for(const {s,eye,lid,tip,curl,brow,aim} of sides){
     tip.rotation.x+=.078*sin(3.11*t+.1*s);
     tip.rotation.z+=.053*s*sin(t*2.46+.21*s)+.06*say*sin(5*t);
     curl.rotation.z+=s*(.022*sin(t*2.47)+.01*say*sin(4*t));
     if(saluting)continue;
     eye.scale.set(1-.143*close,max(.001,1-close*1.5),max(.001,1-close*1.5));
     eye.position.y=5.116-.036*close+.037*think;
     lid.scale.setScalar(max(.00015,sm((close-.58)/.42)));
     brow.position.y=5.75-.07*close+.035*listen+.045*say*jaw+.056*s*think;
     const p=down.slice(),q=fore.slice();
     p[0]+=.055*flow;q[0]+=.076*sin(1.86*t-.54);
     const left=s<0;
     const reach=left?listen*.6+say*(.5+.39*emphasis):think*.86+say*.1;
     for(let k=0;k<3;k++){
       p[k]=mix(p[k],left?[.92,-.23,.67][k]:[.5,-.49,1][k],reach);
       q[k]=mix(q[k],left?[.65,.27,.91][k]:[-.43,.41,.94][k],reach)
     }
     aim(p,q,.057*reach);
   }
   mouth.scale.setScalar(1);
   head.userData.talk(.985-.235*say*(.57+.43*sin(t*19))-.31*think+.061*jaw,max(.16,.8+.08*Number(saluting)-.46*listen-.5*think-.63*say+1.04*jaw));
   if(gl)gl.render(scene,camera)
 }
 if(worldRig)return {root,paint};
 return {fit,paint,dispose:()=>{scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();o.shadow?.dispose()});gl.dispose()}}
}
const fallbackFrames=__POSES__;
let imports,mode='idle',since=0,level=0,lastLevel=-1e4,mounted=null;
function engine(){
 return imports??=(async()=>{
   if(!document.getElementById('campusEngine')?.firstChild && document.readyState==='loading')
     await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
   const base64=document.getElementById('campusEngine').textContent.trim();
   const data=Uint8Array.fromBase64?Uint8Array.fromBase64(base64):Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
   const src=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
   try{return await import(url)}finally{URL.revokeObjectURL(url)}
 })()
}
function setState(value){
 if(!['wave','idle','thinking','listening','speaking'].includes(value))return;
 if(mode===value && value!=='wave')return;
 mode=value;since=performance.now();
 if(mode!=='speaking'){level=0;lastLevel=-1e4}
 mounted?.wake()
}
function setLevel(x){
 level=Math.max(0,Math.min(1,Number(x)||0));
 lastLevel=performance.now()
}
async function mount(host){
 if(!host)return;
 if(mounted?.host===host)return;
 mounted?.dispose();
 const lowMotion=matchMedia('(prefers-reduced-motion:reduce)');
 const poster=document.createElement('img'),canvas=document.createElement('canvas');
 poster.alt='';poster.draggable=false;
 for(const item of [poster,canvas]){
   item.setAttribute('aria-hidden','true');
   item.style.cssText='display:block;width:100%;height:100%;pointer-events:none;object-fit:contain;user-select:none'
 }
 const setPoster=name=>{if(poster.dataset.pose!==name){poster.dataset.pose=name;poster.src=new URL(fallbackFrames[name],document.baseURI).href}};
 setPoster('still');host.replaceChildren(poster);
 let gl,observer,resizer,raf=0,timer=0,visible=true,gone=false,last=0,loading=true,dirty=true;
 let listen=0,think=0,say=0,jaw=0,start=performance.now();
 const fit=()=>{dirty=true;wake()};
 function tick(now){
   raf=0;if(gone||loading||!visible||document.hidden)return;
   const dt=last?Math.min(.16,(now-last)/1e3):.1;
   last=now;
   const reduced=lowMotion.matches,elapsed=(now-since)/1000;
   if(mode==='wave' && (elapsed>=3 || reduced))mode='idle';
   const t=reduced?.5:(now-start)/1e3;
   const select=key=>Number(mode===key);
   const smooth=Math.min(1,dt*7.5);
   listen+=(select('listening')-listen)*smooth;
   think+=(select('thinking')-think)*smooth;
   say+=(select('speaking')-say)*smooth;
   const oral=now-lastLevel<190?Math.sqrt(level):(.46+.32*Math.sin(27*t)+.15*Math.cos(17*t));
   jaw+=(select('speaking')*oral-jaw)*Math.min(1,dt*20);
   const wave=mode==='wave'?elapsed:-1;
   if(gl){
     if(dirty){
       const r=host,dpr=Math.min(2.25,Math.max(1.5,devicePixelRatio||1),640/Math.max(r.clientHeight,r.clientWidth,1));
       const w=Math.round(r.clientWidth*dpr),h=Math.round(r.clientHeight*dpr);
       if(!w||!h)return;
       gl.fit(w,h);
       dirty=false
     }
     gl.paint(t,wave,listen,think,say,jaw)
   }else{
     const pose=wave>=0?(wave>1.06&&wave<1.56?'wink':'wave'):listen>.5?'listen':think>.5?'think':say>.35?(jaw>.52?'wide':'say'):t%4.2>4.01?'blink':'still';
     setPoster(pose)
   }
   if(reduced&&mode!=='speaking'&&elapsed>.55)return;
   timer=setTimeout(()=>{timer=0;wake()},mode==='idle'?(gl?46:95):24)
 }
 function wake(){
   if(gone||loading||!visible||document.hidden)return;
   if(timer){clearTimeout(timer);timer=0}
   if(!raf)raf=requestAnimationFrame(tick)
 }
 function lost(){
   gl?.dispose();gl=null;host.replaceChildren(poster);wake()
 }
 function dispose(){
   gone=true;cancelAnimationFrame(raf);clearTimeout(timer);resizer?.disconnect();observer?.disconnect();
   gl?.dispose();
   canvas.removeEventListener('webglcontextlost',lost);
   document.removeEventListener('visibilitychange',wake);
   lowMotion.removeEventListener('change',wake);
   host.replaceChildren()
 }
 mounted={host,wake,dispose};
 try{
   if(!window.WebGL2RenderingContext||!window.DecompressionStream)throw Error('WebGL 2 unavailable');
   const THREE=await engine();
   if(gone)return;
   gl=createModel(THREE,canvas);
   canvas.addEventListener('webglcontextlost',lost);
   host.replaceChildren(canvas)
 }catch(e){console.warn('小穗使用预渲染动作',e)}
 if(gone)return;
 loading=false;
 resizer=new ResizeObserver(fit);resizer.observe(host);
 observer=new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(visible)wake()});observer.observe(host);
 document.addEventListener('visibilitychange',wake);
 lowMotion.addEventListener('change',wake);
 if(!since)setState('wave');
 start=performance.now();
 wake()
}
window.suiAvatar={voiceLevel:()=>level,poster:k=>new URL(fallbackFrames[k],document.baseURI).href,makeRig:T=>createModel(T,null,true),mount,setLevel,setState,engine,unmount(){mounted?.dispose();mounted=null}};
})();

;
