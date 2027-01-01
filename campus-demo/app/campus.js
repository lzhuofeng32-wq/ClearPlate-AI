'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], el=id=>document.getElementById(id), on=(id,fn)=>el(id).addEventListener('click',fn);
const icon=id=>'<svg aria-hidden="true"><use href="#i-'+id+'"/></svg>';
const sleep=ms=>new Promise(r=>setTimeout(r,ms)), nextFrame=()=>new Promise(r=>requestAnimationFrame(r));
const setPress=(o,x)=>o.setAttribute('aria-pressed',!!x);
let notifyTimer;
function toast(str){clearTimeout(notifyTimer);el('toast').textContent=str;el('toast').hidden=false;notifyTimer=setTimeout(()=>el('toast').hidden=true,3500)}
if(!document.fullscreenEnabled) el('fullscreen').hidden=true;
on('fullscreen',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('当前浏览器不支持全屏显示')}});
document.addEventListener('fullscreenchange',()=>{const f=!!document.fullscreenElement,o=el('fullscreen');o.innerHTML=icon(f?'unfull':'fullscreen');o.title=f?'退出全屏':'全屏';o.setAttribute('aria-label',o.title)});
const views=$$('.shot');let view=0;
function setView(i){
 view=(i+views.length)%views.length;
 views.forEach((o,j)=>setPress(o,view===j));$$('#scenes img').forEach((o,j)=>o.classList.toggle('active',view===j));
 el('sceneName').textContent=views[view].title;$('.sceneNo').textContent='0'+(view+1);
 el('home').dataset.view=view;campusView.reset()
}
views.forEach((o,i)=>o.onclick=()=>setView(i));on('prev',()=>setView(view-1));on('next',()=>setView(view+1));
function bytes(id){
 const s=el(id).textContent.trim();if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
 const raw=atob(s),v=new Uint8Array(raw.length);for(let i=0;i<v.length;i++)v[i]=raw.charCodeAt(i);return v
}
let page='',roamURL,roamFrame,roamSeq=0;
async function showTour(){
 const seq=++roamSeq;
 el('tourLoading').innerHTML=icon('cube')+' 正在打开三维漫游…';el('tourBack').hidden=false;
 try{
  if(!roamURL){
   if(document.readyState==='loading')await new Promise(r=>document.addEventListener('DOMContentLoaded',r,{once:true}));
   if(seq!==roamSeq)return;
   const binary=bytes('roam');
   if(!binary.length)throw Error('empty');
   const decoded=await new Response(new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
   if(seq!==roamSeq)return;
   roamURL=location.protocol==='file:'?{markup:await decoded.text()}:URL.createObjectURL(new Blob([decoded],{type:'text/html;charset=utf-8'}));el('roam').remove()
  }
  const frame=roamFrame=document.createElement('iframe');
  frame.allowFullscreen=true;frame.title='禾里智慧食堂 · 三维漫游';if(typeof roamURL==='string')frame.src=roamURL;
  frame.onload=()=>{if(seq===roamSeq){el('tourBack').hidden=true;if(frame.contentDocument)window.stationTour?.(frame.contentWindow)}};el('tour').append(frame)
  if(typeof roamURL!=='string'){
   const doc=frame.contentDocument;
   doc.open();doc.write(roamURL.markup);doc.close()
  }
 }catch(err){el('tourLoading').textContent='无法打开漫游，请使用支持 WebGL 的新版浏览器。'}
}
function leaveTour(){window.stationTour?.(null);roamSeq++;roamFrame?.remove();roamFrame=null}
on('tourBack',()=>location.hash='home');
window.addEventListener('message',e=>{if(roamFrame&&e.source===roamFrame.contentWindow&&e.data==='HELI_HOME')location.hash='home'});
function navigate(){
 const dest=['home','tray','tour'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
 if(page===dest)return;
 if(page==='tour')leaveTour();window.suiChat?.close();
 for(const d of $$('dialog[open]'))d.close()
 page=dest;document.body.dataset.page=page;
 for(const k of ['tray','home','tour'])el(k).hidden=k!==page;
 document.title='智眼识余 · '+({home:'禾里智慧食堂',tray:'餐盘识别',tour:'三维漫游'})[page];
 window.scrollTo(0,0);el('toast').hidden=true;campusView.pageChanged();
 if(page==='tour')showTour();if(page==='tray')requestAnimationFrame(paint)
}
addEventListener('hashchange',navigate);
addEventListener('keydown',e=>{
 if(e.target?.closest?.('#suiPanel')||document.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey)return;
 if(page==='home'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setView(view+(e.key==='ArrowRight'?1:-1))}
 if(page==='tray'&&e.key==='Escape'&&!document.fullscreenElement)location.hash='home'
});
for(const b of $$('[data-close]'))b.onclick=()=>b.closest('dialog').close();
for(const dlg of $$('dialog'))dlg.addEventListener('click',e=>{const r=dlg.getBoundingClientRect();if(e.target===dlg&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dlg.close()});
on('policyWidget',()=>{window.suiChat?.close();el('policyDlg').showModal();el('policyBody').scrollTop=0});
on('help',()=>el('infoDlg').showModal());
const palette={'蔬菜':'#adf77d','米饭':'#80defc','肉类':'#ff9e81','鸡蛋':'#ffe073'};
const tint=d=>palette[d.label]||'#bef497';
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const pixels=canvas(224,224),pixelCtx=pixels.getContext('2d',{willReadFrequently:true});
const frame=el('frame'),samples=$$('[data-sample]');el('first').src=el('previewPic').src;
let engine=null,photo=null,result=null,activeSample=-1,highlight=-1,run=0,loading=false,sourceName='',viewMode='both',fileRequest=0;
async function createSession(){
 const ort=await window.loadORT();
 const opts={executionProviders:['wasm'],graphOptimizationLevel:'all'};
 const u=await ort.InferenceSession.create(bytes('net1'),opts);
 const y=await ort.InferenceSession.create(bytes('net2'),opts);
 return {ort,u,y}
}
async function predict(image){
 const {ort,u,y}=await (engine??=createSession().catch(err=>{engine=null;throw err}));
 const start=performance.now(),size=224,N=size*size;
 pixelCtx.fillStyle='#777';pixelCtx.fillRect(0,0,size,size);pixelCtx.imageSmoothingQuality='high';pixelCtx.drawImage(image,0,0,size,size);
 const data=pixelCtx.getImageData(0,0,size,size).data,channels=new Float32Array(N*3);
 for(let i=0;i<N;i++){channels[i]=data[i*4]/255;channels[N+i]=data[i*4+1]/255;channels[N*2+i]=data[i*4+2]/255}
 const input=new ort.Tensor('float32',channels,[1,3,size,size]);
 const seg=await u.run({[u.inputNames[0]]:input}),det=await y.run({[y.inputNames[0]]:input});
 const parsed=decodeTray(seg[u.outputNames[0]].data,det[y.outputNames[0]].data,channels);
 for(const t of [input,...Object.values(seg),...Object.values(det)])t.dispose?.();
 parsed.elapsed=Math.max(1,Math.round(performance.now()-start));
 return parsed
}
function displayDemo(dets){
 el('demoMarks').replaceChildren();
 for(const d of dets){
  const box=document.createElement('span'),label=document.createElement('b');label.textContent=d.label;
  Object.assign(box.style,{left:100*d.x+'%',top:100*d.y+'%',width:100*d.w+'%',height:100*d.h+'%'});
  box.style.setProperty('--tint',tint(d));box.append(label);el('demoMarks').append(box)
 }
}
const selected=i=>highlight===-1||i===highlight;
function paint(){
 if(!photo)return;
 const W=frame.width,H=frame.height,c=frame.getContext('2d');
 c.clearRect(0,0,W,H);c.drawImage(photo,0,0,W,H);
 if(!result||viewMode==='raw')return;
 const boxes=result.detections,scale=Math.max(.72,W/(frame.clientWidth||720));
 if(viewMode!=='boxes'){
  const m=canvas(224,224),ct=m.getContext('2d'),buf=ct.createImageData(224,224),rgba=buf.data;
  const mask=result.mask,only=boxes[highlight];
  for(let i=0;i<mask.length;i++){
   if(!mask[i])continue;
   const x=i%224,y=(i/224)|0;
   if(only&&(x/224<only.x||x/224>only.x+only.w||y/224<only.y||y/224>only.y+only.h))continue;
   const edge=!mask[i-1]||!mask[i+1]||!mask[i-224]||!mask[i+224];
   rgba[4*i]=edge?195:82;rgba[4*i+1]=255;rgba[4*i+2]=edge?167:150;rgba[4*i+3]=edge?238:(viewMode==='mask'?126:62)
  }
  ct.putImageData(buf,0,0);c.drawImage(m,0,0,W,H)
 }
 if(viewMode==='mask')return;
 const drawLabels=[];
 boxes.forEach((d,i)=>{
  if(!selected(i))return;
  const x=d.x*W,y=d.y*H,w=d.w*W,h=d.h*H,s=scale;
  const t=d.label+' '+(100*d.score).toFixed(1)+'%';
  c.save();c.shadowColor='#0b261f88';c.shadowBlur=3*s;c.lineWidth=2*s;c.strokeStyle=tint(d);
  c.beginPath();c.roundRect(x,y,w,h,5*s);c.stroke();
  c.font='600 '+(13*s)+'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const width=c.measureText(t).width+17*s,height=24*s,l=Math.min(Math.max(0,x-s),Math.max(0,W-width));
  let top=y-height;
  if(top<0||boxes.some((d,j)=>j!==i&&selected(j)&&d.x*W<l+width&&(d.x+d.w)*W>l&&d.y*H<y&&(d.y+d.h)*H>top))top=y;
  top=Math.max(0,Math.min(H-height,top));
  const font=c.font;
  c.restore();
  drawLabels.push(()=>{
    c.save();c.font=font;c.fillStyle=tint(d);c.beginPath();c.roundRect(l,top,width,height+1*s,4*s);c.fill();
    c.textBaseline='middle';c.fillStyle='#12221b';c.fillText(t,l+8.5*s,top+height*.51);c.restore()
  })
 });
 drawLabels.forEach(draw=>draw());
}
function showMode(mode){viewMode=mode;for(const b of $$('#modes button'))setPress(b,b.dataset.mode===mode);if(mode==='raw')select(-1);else paint()}
for(const b of $$('#modes button'))b.onclick=()=>showMode(b.dataset.mode);
function select(idx){
 highlight=idx;
 $$('.foodRow').forEach((b,i)=>setPress(b,idx===i));
 if(viewMode==='raw'&&highlight>=0)showMode('both');else paint()
}
frame.addEventListener('click',e=>{
 if(!result||viewMode==='raw')return;
 const r=frame.getBoundingClientRect(),k=Math.min(r.width/frame.width,r.height/frame.height);
 const x=(e.clientX-r.left-r.width/2)/(frame.width*k)+.5,y=(e.clientY-r.top-r.height/2)/(frame.height*k)+.5;
 const i=result.detections.findIndex(d=>x>=d.x&&x<=d.x+d.w&&y>=d.y&&y<=d.y+d.h);
 select(i===highlight?-1:i)
});
new ResizeObserver(()=>{if(page==='tray')paint()}).observe(el('preview'));
function row(d,i){
 const button=document.createElement('button'),swatch=canvas(132,116),ctx=swatch.getContext('2d');
 const w=photo.naturalWidth,h=photo.naturalHeight;
 const size=Math.max(d.w*w,d.h*h*132/116)*1.17,sh=size*116/132;
 ctx.drawImage(photo,(d.x+d.w/2)*w-size*.5,(d.y+d.h/2)*h-sh*.5,size,sh,0,0,132,116);
 button.className='foodRow';button.style.setProperty('--tint',tint(d));
 button.title='单独查看'+d.label+'，再次点击恢复全部';setPress(button,false);
 button.innerHTML='<span class="dot"></span><b></b><div class="bar"><span class="fill"></span></div><span></span>';
 button.querySelector('b').textContent=d.label;button.querySelector('.fill').style.width=d.score*100+'%';
 button.lastElementChild.textContent=(100*d.score).toFixed(1)+'%';button.prepend(swatch);
 button.onclick=()=>select(i===highlight?-1:i);return button
}
function refresh(status,err=''){
 const food=el('foods'),dets=result?.detections||[];
 el('trayToLive').disabled=loading||!photo||!result;window.syncButton?.();el('wait').hidden=!loading;el('analyze').disabled=loading||!photo;el('download').disabled=el('json').disabled=!result;
 el('state').classList.toggle('bad',!!err);$('#state span').textContent=status;
 el('percent').textContent=result?(result.coverage*100).toFixed(1):'—';
 el('classes').textContent=result?new Set(dets.map(d=>d.label)).size:'—';
 el('latency').textContent=result?result.elapsed+' ms':'';
 food.replaceChildren();if(!loading&&dets.length)food.append(...dets.map(row));else{
  const message=document.createElement('p');message.className='empty';
  message.textContent=loading?'正在分割和识别食物…':err||(result?.coverage?'分割出了候选区域，暂未可靠识别类别。':'未检出剩余食物，可换一张清晰的俯拍图。');food.append(message)
 }
}
async function inspect(image,name,sample=-1){
 fileRequest++;const seq=++run;highlight=-1;activeSample=sample;
 loading=true;result=null;photo=null;frame.getContext('2d').clearRect(0,0,frame.width,frame.height);refresh('识别中');
 samples.forEach((b,i)=>setPress(b,i===sample));el('srcName').textContent=sourceName=name;
 try{
  await image.decode();if(seq!==run)return;
  photo=image;
  const r=Math.min(1,2048/Math.max(photo.naturalWidth,photo.naturalHeight));
  frame.width=Math.max(1,Math.round(photo.naturalWidth*r));frame.height=Math.max(1,Math.round(photo.naturalHeight*r));
  showMode('both');await nextFrame();if(seq!==run)return;
  const output=await predict(photo);
  if(sample===0){displayDemo(output.detections)}
  if(seq!==run)return;
  result=output;loading=false;refresh('识别完成');paint()
 }catch(err){
  if(seq!==run)return;
  console.error('Recognition:',String(err).slice(0,280));loading=false;
  refresh('识别失败',photo?'本地模型未能运行，请使用支持 WebAssembly 的新版浏览器后重试。':'无法读取图片，请更换文件后重试。')
 }
}
function example(i){inspect(samples[i].querySelector('img'),'示例 0'+(i+1),i)}
samples.forEach((b,i)=>b.onclick=()=>example(i));
on('analyze',()=>{if(photo)inspect(photo,sourceName,activeSample)});

const formats=['image/jpeg','image/png','image/webp'];
async function imageFile(blob){
 if(!formats.includes(blob.type.split(';')[0].toLowerCase()))throw Error('请选择 JPG、PNG 或 WebP 格式的图片。');
 if(!blob.size||blob.size>16777216)throw Error('图片为空或超过 16 MB，请更换文件。');
 const url=URL.createObjectURL(blob),im=new Image();
 try{im.src=url;await im.decode();if(im.naturalWidth*im.naturalHeight>48000000)throw Error();return im}
 catch{throw Error('图片无法读取或尺寸过大，请换一张图片。')}
 finally{URL.revokeObjectURL(url)}
}
async function uploadFile(file){
 if(!file)return;const id=++fileRequest;
 try{const image=await imageFile(file);if(id!==fileRequest||page!=='tray')return;inspect(image,file.name)}
 catch(err){toast(err.message)}
}
on('upload',()=>el('file').click());el('file').onchange=e=>{uploadFile(e.target.files[0]);e.target.value=''};
for(const type of ['dragover','drop'])document.addEventListener(type,e=>{
 if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();if(page!=='tray'||$('dialog[open]'))return;
 el('dragHint').hidden=type==='drop';
 if(type==='drop')uploadFile(e.dataTransfer.files[0])
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)el('dragHint').hidden=true});
function save(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='禾里餐盘-'+name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
on('download',()=>{
 if(!result)return;const old=viewMode;if(old==='raw'){viewMode='both';paint()}
 frame.toBlob(blob=>{if(blob)save(blob,'食物标注.png')},'image/png');viewMode=old;paint()
});
on('json',()=>{
 if(!result)return;
 const data={source:sourceName,pixels:{width:photo.naturalWidth,height:photo.naturalHeight},segmentation:{model:'U-Net',coverage:result.coverage,width:224,height:224,mask:Array.from(result.mask)},detector:{model:'Lightweight YOLO',coordinateSystem:'normalized top left x,y,width w,height h',detections:result.detections}};
 save(new Blob([JSON.stringify(data)],{type:'application/json'}),'识别结果.json')
});

async function makeExterior(T,renderer,data){
 const size=new DataView(data).getUint32(0,true),start=4+size;
 const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,size)));
 const tex={},mat={},layers={},world=new T.Scene();
 const sky=new T.TextureLoader().loadAsync("data:image/jpeg;base64,"+el('campusSky').textContent.trim());
 const build=new T.Group();world.add(build);
 await Promise.all(Object.entries(meta.tex).map(async([id,[p,len,jpeg]])=>{
   const url=URL.createObjectURL(new Blob([new Uint8Array(data,start+p,len)],{type:jpeg?'image/jpeg':'image/png'}));
   try{
    const m=await new T.TextureLoader().loadAsync(url);
    m.flipY=false;m.colorSpace=T.SRGBColorSpace;m.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    m.wrapS=m.wrapT=T.RepeatWrapping;tex[id]=m
   }finally{URL.revokeObjectURL(url)}
 }));
 const double=T.DoubleSide;
 for(const [id,[rgba,r,m,t,em,name]] of Object.entries(meta.mat)){
  const a=rgba[3],map=tex[t]||null;
  const surface=mat[id]=new T.MeshStandardMaterial({name,side:double,map,color:new T.Color().fromArray(rgba),metalness:m,roughness:r,transparent:a<1,depthWrite:a>.98,opacity:name.includes('幕墙')?.32:a});
  if(em){surface.emissive.fromArray(em);surface.emissiveIntensity=map?.5:.72;surface.emissiveMap=map}
  if(name.includes('草坪'))surface.color.setRGB(.47,.75,.35);
  surface.forceSinglePass=true
 }
 for(const [s,r,m] of [['steel',.34,.74],['wall',.72,0],['soft',.345,.09],['leaf',.9,0]]){
  mat[s]=s==='leaf'?new T.MeshLambertMaterial({vertexColors:true,side:double}):new T.MeshStandardMaterial({side:double,vertexColors:true,roughness:r,metalness:m})
 }
 const q=new T.Quaternion(),p=new T.Vector3(),v=new T.Vector3(),matrix=new T.Matrix4();
 const cache=new Map();let then=performance.now();
 for(const {nodes,t,runs} of meta.groups){
   if(!layers[t]){layers[t]=new T.Group();layers[t].name=t;build.add(layers[t])}
   const N=nodes.length;
   for(const [id,n,count,vo,no,fo,uo,co,min,step] of runs){
     let geom=cache.get(vo);
     if(!geom){
       geom=new T.BufferGeometry();const pos=new Float32Array(n*3),raw=new Uint16Array(data,start+vo,n*3);
       for(let j=0;j<pos.length;j+=3){
         pos[j]=min[0]+raw[j]*step[0];pos[j+1]=min[1]+raw[j+1]*step[1];pos[j+2]=min[2]+raw[j+2]*step[2]
       }
       geom.setAttribute('position',new T.BufferAttribute(pos,3));
       geom.setAttribute('normal',new T.BufferAttribute(new Int8Array(data,start+no,n*3),3,true));
       geom.setIndex(new T.BufferAttribute(n>65535?new Uint32Array(data,start+fo,count):new Uint16Array(data,start+fo,count),1));
       if(uo>=0)geom.setAttribute('uv',new T.Float16BufferAttribute(new Uint16Array(data,start+uo,n*2),2));
       if(co>=0){
         const rgb=new Uint8Array(data,start+co,n*3),c=new Float32Array(n*3);
         for(let j=0;j<c.length;j++)c[j]=rgb[j]*rgb[j]/65025;
         geom.setAttribute('color',new T.BufferAttribute(c,3))
       }
       geom.computeBoundingSphere();
       cache.set(vo,geom)
     }
     const ob=N>1?new T.InstancedMesh(geom,mat[id],N):new T.Mesh(geom,mat[id]);
     if(N>1){
       nodes.forEach((a,i)=>ob.setMatrixAt(i,matrix.compose(p.fromArray(a),q.fromArray(a,3),v.fromArray(a,7))));
       ob.computeBoundingSphere()
     }else{
       const a=nodes[0];ob.position.fromArray(a);ob.quaternion.fromArray(a,3);ob.scale.fromArray(a,7)
     }
     ob.castShadow=ob.receiveShadow=!mat[id].transparent;
     ob.matrixAutoUpdate=false;ob.updateMatrix();layers[t].add(ob)
   }
   if(performance.now()-then>9){await new Promise(r=>setTimeout(r,0));then=performance.now()}
 }

 // Static sunlight and shadow atlas: only the camera changes during interaction.
 const surroundings=await sky;
 surroundings.colorSpace=T.SRGBColorSpace;
 surroundings.mapping=T.EquirectangularReflectionMapping;
 world.environment=surroundings;
 world.environmentIntensity=.62;
 world.environmentRotation.y=1.1;
 const domeGeo=new T.SphereGeometry(410,48,26);
 domeGeo.scale(-1,1,1);
 const uv=domeGeo.attributes.uv;
 for(let i=0;i<uv.count;i++)uv.setY(i,.602+Math.max(0,uv.getY(i)-.5)*.79);
 const dome=new T.Mesh(domeGeo,new T.MeshBasicMaterial({map:surroundings,fog:false,toneMapped:false,color:0xf5fbff}));
 world.add(dome);
 for(const layer of ['low','mid','high','steps']){
   const indoors=new Map();
   layers[layer]?.traverse(ob=>{
     if(!ob.isMesh||ob.material.transparent||ob.material.emissiveMap)return;
     if(!indoors.has(ob.material)){
       const m=ob.material.clone();
       m.color.multiplyScalar(.55);
       indoors.set(ob.material,m)
     }
     ob.material=indoors.get(ob.material)
   });
 }
 const curtain=mat['68'];
 if(curtain){
   curtain.envMap=surroundings;curtain.envMapIntensity=1.7;
   curtain.envMapRotation.y=1.1;curtain.roughness=.075;curtain.metalness=.66
 }
 mat.leaf.color.multiplyScalar(1.22);
 world.add(new T.HemisphereLight(0xe4efff,0xffebc8,.69));
 const sun=new T.DirectionalLight(0xffefd9,3.15);
 sun.position.set(34.5,69.55,41);
 sun.castShadow=true;
 const shadow=sun.shadow;
 const small=innerWidth<750;
 shadow.mapSize.setScalar(Math.min(renderer.capabilities.maxTextureSize,small?2048:3072));
 Object.assign(shadow.camera,{left:-41,right:41,top:41,bottom:-41,near:.2,far:175});
 shadow.camera.updateProjectionMatrix();shadow.normalBias=.016;shadow.bias=-.00011;shadow.radius=2;
 world.add(sun,sun.target);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.85;
 world.background=new T.Color(0xcbdce0);
 const horizon=new T.Mesh(new T.PlaneGeometry(1500,1500),new T.MeshLambertMaterial({color:0x7c975c}));
 horizon.rotation.x=-Math.PI/2;horizon.position.y=-.38;world.add(horizon);
 world.fog=new T.Fog(0xcbdce0,79,147);
 const camera=new T.PerspectiveCamera(39,1,.18,550);
 const rad=Math.PI/180,target=new T.Vector3(),vector=new T.Vector3(),roof=new T.Vector3();
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const smooth=x=>(x=clamp(x,0,1),x*x*(3-2*x));
 // Blender source poses converted from Z-up to Y-up. Focal lengths use the full image width.
 const shots=[
  [[15.96,19.3,44.13],[2.23,3.52,1.17],[33.5,-.023,.002],[48.5,-.031,.001]],
  [[-33,44,69],[1.4,3.41,-1.67],[36.7,.027,-.01],[65,.049,-.015]],
  [[-20,24.8,52],[2,3.22,1.17],[39.5,.011,-.003],[54.5,.015,-.01]]
 ];
 function pose(s,v,w,h){
  const portrait=w/h<=1.1,[pos,aim,wide,tall]=shots[v];
  const [focal,sx,sy]=portrait?tall:wide;
  const size=Math.max(w,h*(portrait?1152/2112:1.6));
  target.fromArray(aim);vector.fromArray(pos).sub(target);
  const base=vector.length(),yaw=Math.atan2(vector.x,vector.z)+s.turn;
  const zoom=s.zoom, dist=clamp(base/zoom,20,122);
  const baseAngle=Math.asin(vector.y/base);
  const orbit=Math.acos(clamp(Math.cos(yaw),-1,1))/rad;
  // Lift the camera as it passes behind the taller buildings on the sides of the courtyard.
  const rim=clamp(orbit-16,0,75);
  const minFront=10+11*smooth((dist-46)/14)+4*smooth((dist-60)/16);
  const elevation=Math.max(minFront,10+24*smooth(rim/27)+14*smooth(rim/63))*rad;
  const lift=Math.max(0,1-zoom)*.94;
  const closest=Math.max(.129,elevation*.66);
  const floor=closest+(elevation-closest)*smooth((dist-16)/18);
  const normal=Math.max(baseAngle+lift,floor);
  s.tilt=clamp(s.tilt,floor-normal,1.49-normal);
  const pitch=normal+s.tilt;
  const cos=Math.cos(yaw),sin=Math.sin(yaw),up=Math.sin(pitch),flat=Math.cos(pitch);
  const span=36/focal*base/zoom, shift=clamp(zoom,1,3);
  const X=clamp(s.panX*span*w/size,-12,12), Y=clamp(s.panY*span*h/size,-3.6,6);
  s.panX=X*size/(span*w);s.panY=Y*size/(span*h);
  target.x+=cos*X-sin*up*Y;target.y+=flat*Y;target.z-=sin*X+cos*up*Y;
  camera.position.set(sin*flat,up,cos*flat).multiplyScalar(dist).add(target);
  camera.position.y=Math.max(2.2,camera.position.y);
  camera.lookAt(target);
  camera.near=Math.max(.23,dist-80,dist*.077);
  camera.aspect=w/h;camera.fov=2*Math.atan(span*.5*h/(size*dist))/rad;
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8]=2*sx*size/w*shift;
  camera.projectionMatrix.elements[9]=2*sy*size/h*shift;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
  world.fog.near=dist+40;world.fog.far=dist+124;dome.position.copy(camera.position);
  roof.set(1.6,9.25,0).project(camera);
  return {x:(roof.x+1)*w*.5,y:(1-roof.y)*h*.5}
 }
 function render(s,v,moving){
   const w=innerWidth,h=innerHeight;
   const ratio=Math.min(devicePixelRatio||1,moving?1:1.7,Math.sqrt((moving?1130000:3180000)/(w*h)));
   const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
   if(renderer.domElement.width!==W||renderer.domElement.height!==H)renderer.setSize(W,H,false);
   const point=pose(s,v,w,h);
   renderer.render(world,camera);
   return point
 }
 return {render}
}


// Direct manipulation of the campus. The original renders remain visible at rest.
const campusView=(()=>{
 const home=el('home'),surface=el('orbitInput'),stage=el('campus'),canvas=el('campus3d');
 const shots=el('scenes'),marker=$('.beacon'),tools=el('orbitTools'),caption=el('currentView');
 const originalTip=surface.title;
 const pts=new Map(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const initial=()=>({turn:0,tilt:0,zoom:1,panX:0,panY:0});
 let state=initial(),scene,renderer,task,failed=false,changed=false,frame=0,refine=0,busy=0;
 let tap=null,gesture=null,restoring=false;
 const inHome=()=>page==='home'&&!$('dialog[open]');
 const inflate=id=>new Response(new Blob([bytes(id)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 async function load(){
   if(!window.DecompressionStream||!window.WebGL2RenderingContext)throw Error('3D unavailable');
   const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'});
   if(!gl)throw Error('WebGL 2 unavailable');
   const [code,data]=await Promise.all([inflate('campusEngine'),inflate('campusModel')]);
   const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
   try{
     const T=await (window.suiAvatar?.engine?.() || import(url));
     renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false});
     scene=await makeExterior(T,renderer,data);
     if(page==='home')scene.render(state,view,false);
     if(changed)draw(false);
   }finally{URL.revokeObjectURL(url)}
 }
 function prepare(){
   if(task||failed||scene||page!=='home')return;
   if(!el('campusModel')?.firstChild)return;
   task=load().catch(fallback)
 }
 function fallback(error){
   if(!failed)console.warn('校园三维视图不可用，改用渲染图浏览。',error);
   failed=true;scene=null;
   surface.title='拖动查看 · 滚轮或双指缩放 · 双击复位';
   if(!changed)return;
   stage.removeAttribute('data-live');home.dataset.orbit='photo';
   clearTimeout(busy);home.removeAttribute('aria-busy');
   toast('三维加速不可用，已切换到图片缩放与平移');
   draw(false)
 }
 canvas.addEventListener('webglcontextlost',e=>{
   e.preventDefault();restoring=true;fallback('WebGL context lost')
 });
 canvas.addEventListener('webglcontextrestored',()=>{
   if(!restoring)return;
   restoring=false;task=null;failed=false;renderer?.dispose();renderer=null;surface.title=originalTip;prepare()
 });
 function moveMarker(x,y){
   // Keep the tour shortcut usable even when the roof is outside the crop.
   const r=marker.offsetWidth/2+8, h=marker.offsetHeight+8;
   const top=el('brandTitle').getBoundingClientRect().bottom+8;
   const tray=el('widget').getBoundingClientRect(),policy=el('policyWidget').getBoundingClientRect();
   const bottom=tools.getBoundingClientRect().top-12;
   const dock=x<r||x>innerWidth-r||y-h<top||y>bottom||
     (x-r<tray.right&&y-h<tray.bottom)||(x+r>policy.left&&y>policy.top);
   marker.classList.toggle('docked',dock);
   if(dock){
     x=clamp(Math.max(innerWidth/2,tray.right+r),r,innerWidth-r);
     y=top+h
   }
   marker.style.left=x.toFixed(1)+'px';marker.style.top=y.toFixed(1)+'px'
 }
 function photo(){
   // A bounded fallback for devices with no WebGL 2.
   const z=clamp(state.zoom,1,4),span=(z-1)/2;
   const x=clamp(-state.panX-state.turn*.34,-span,span);
   const y=clamp(state.panY+state.tilt*.72,-span,span);
   shots.style.transform='translate('+(x*100)+'%,'+(y*100)+'%) scale('+z+')';
   moveMarker((.5+x)*innerWidth,(.5+(.36-.5)*z+y)*innerHeight)
 }
 function draw(moving){
   if(!changed||page!=='home'||document.hidden)return;
   if(failed){home.dataset.orbit='photo';photo();return}
   if(!scene){prepare();return}
   let point;
   try{point=scene.render(state,view,moving)}catch(e){fallback(e);return}
   if(!stage.hasAttribute('data-live')){
     home.dataset.orbit='live';stage.setAttribute('data-live','');shots.style.transform='';
     home.removeAttribute('aria-busy');clearTimeout(busy);
     if(el('toast').textContent.includes('正在加载校园'))el('toast').hidden=true
   }
   moveMarker(point.x,point.y)
 }
 function redraw(){
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw(true)});
   clearTimeout(refine);refine=setTimeout(()=>{draw(false)},155)
 }
 function activate(){
   if(changed)return;
   changed=true;tools.hidden=false;caption.hidden=true;
   if(failed)toast('三维加速不可用，已切换到图片缩放与平移');
   else if(!scene){
     home.dataset.orbit='loading';home.setAttribute('aria-busy','true');
     busy=setTimeout(()=>{if(changed&&!scene&&!failed)toast('正在加载校园三维模型…')},350);
     prepare()
   }
 }
 function clearPointers(){
   for(const id of pts.keys())if(surface.hasPointerCapture(id))surface.releasePointerCapture(id);
   pts.clear();gesture=null;delete home.dataset.dragging
 }
 function reset(){
   clearPointers();tap=null;changed=false;state=initial();cancelAnimationFrame(frame);frame=0;
   clearTimeout(refine);clearTimeout(busy);
   stage.removeAttribute('data-live');delete home.dataset.orbit;home.removeAttribute('aria-busy');
   shots.style.transform='';marker.style.left='';marker.style.top='';marker.classList.remove('docked');
   caption.hidden=false;tools.hidden=true;
   if(el('toast').textContent.includes('三维模型'))el('toast').hidden=true
 }
 function bound(){
   const z=state.zoom;
   state.panX=clamp(state.panX,-.34*z,.34*z);
   state.panY=clamp(state.panY,-.28*z,.24*z);
   state.tilt=clamp(state.tilt,-.27,1.14)
 }
 function zoom(factor,x=innerWidth/2,y=innerHeight/2){
   if(!inHome())return;
   activate();
   const z=state.zoom;
   state.zoom=clamp(z*factor,failed?1:[.5,.69,.55][view],failed?4:[3.7,5.4,4.2][view]);
   const delta=state.zoom/z-1;
   state.panX+=(state.panX+x/innerWidth-.5)*delta;
   state.panY+=(state.panY+.5-y/innerHeight)*delta;
   bound();redraw()
 }
 function pan(dx,dy){
   state.panX-=dx/innerWidth;state.panY+=dy/innerHeight
 }
 function snapshot(){
   const [a,b]=pts.values();
   if(!a)return null;
   return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(5,Math.hypot(b.x-a.x,b.y-a.y)),moved:true}:
     {x:a.x,y:a.y,d:0,moved:!!a.multiple,pan:a.pan}
 }
 surface.addEventListener('pointerdown',e=>{
   if(!inHome()||e.button>2||pts.has(e.pointerId)||pts.size>=2)return;
   const first=pts.size===0;
   if(!first)for(const p of pts.values())p.multiple=true;
   pts.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button!==0,multiple:!first});
   surface.setPointerCapture(e.pointerId);gesture=snapshot()
 });
 surface.addEventListener('pointermove',e=>{
   if(!gesture||!pts.has(e.pointerId)||!inHome())return;
   const p=pts.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
   const next=snapshot(),dx=next.x-gesture.x,dy=next.y-gesture.y;
   if(!gesture.moved&&dx*dx+dy*dy<10)return;
   if(!dx&&!dy&&gesture.d===next.d)return;
   activate();home.dataset.dragging='';tap=null;
   if(next.d&&gesture.d){
     zoom(next.d/gesture.d,gesture.x,gesture.y);pan(dx,dy)
   }else if(gesture.pan||e.shiftKey||failed){
     if(failed&&state.zoom===1)state.zoom=1.23;
     pan(dx,dy)
   }else{
     state.turn-=dx*3.65/Math.max(460,Math.min(innerWidth,innerHeight*1.45));
     state.tilt+=dy*1.65/Math.max(innerHeight,380)
   }
   next.moved=true;gesture=next;bound();redraw()
 });
 function endPointer(e){
   if(!pts.has(e.pointerId))return;
   const quick=e.type==='pointerup'&&e.pointerType==='touch'&&!gesture.moved;
   pts.delete(e.pointerId);gesture=snapshot();
   if(!pts.size)delete home.dataset.dragging;
   if(!quick)return;
   const time=performance.now(),x=e.clientX,y=e.clientY;
   if(tap&&time-tap.time<335&&Math.hypot(x-tap.x,y-tap.y)<22){reset();return}
   tap={time,x,y}
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,endPointer);
 surface.addEventListener('contextmenu',e=>e.preventDefault());
 surface.addEventListener('dblclick',e=>{e.preventDefault();reset()});
 surface.addEventListener('wheel',e=>{
   if(!inHome())return;
   e.preventDefault();
   const units=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;
   zoom(Math.exp(-clamp(e.deltaY*units*(e.ctrlKey?.011:.00138),-.65,.65)),e.clientX,e.clientY)
 },{passive:false});
 let lastScale=1;
 surface.addEventListener('gesturestart',e=>{e.preventDefault();lastScale=1},{passive:false});
 surface.addEventListener('gesturechange',e=>{
   e.preventDefault();if(pts.size<2&&e.scale>0)zoom(e.scale/lastScale,e.clientX,e.clientY);
   lastScale=e.scale||1
 },{passive:false});
 on('resetCampus',reset);on('zoomCampusIn',()=>zoom(1.25));on('zoomCampusOut',()=>zoom(.8));
 window.addEventListener('keydown',e=>{
   if(e.target?.closest?.("#suiPanel")||!inHome()||e.ctrlKey||e.altKey||e.metaKey)return;
   if(['=','+','-','_','Home','0'].includes(e.key)){
     e.preventDefault();
     if(e.key==='Home'||e.key==='0')reset();
     else zoom('=+'.includes(e.key)?1.22:1/1.22)
   }
 });
 window.addEventListener('resize',()=>{if(changed)redraw()});
 window.addEventListener('blur',clearPointers);
 window.addEventListener('pageshow',()=>{if(changed)redraw()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&changed)redraw()});
 const warm=()=>{if('requestIdleCallback' in window)requestIdleCallback(prepare,{timeout:1100});else setTimeout(prepare,220)};
 window.addEventListener('DOMContentLoaded',warm,{once:true});
 function pageChanged(){
   clearPointers();
   if(page==='home'){if(changed)redraw();else if(document.readyState!=='loading')warm()}
 }
 return {reset,pageChanged}
})();


;
