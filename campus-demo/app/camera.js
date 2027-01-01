const camDlg=el('camDlg'),snap=el('snapUrl'),remember=el('remember'),snapKey='heli.snapshot.v1';
let running=false,session=0,timer=0,controller=null,lastFrame=null,endpoint='';
try{endpoint=localStorage.getItem(snapKey)||'';remember.checked=!!endpoint}catch{}
function camMsg(s,error=false){el('camMsg').textContent=s;el('camMsg').classList.toggle('error',error)}
function setCameraFrame(image){
 lastFrame=image;el('take').disabled=!lastFrame;el('camIdle').hidden=!!image;
 const holder=el('camView');el('snapPreview')?.remove();
 if(image){image.id='snapPreview';image.alt='树莓派相机预览';holder.append(image)}
}
function stopCam(clear=true){
 running=false;session++;controller?.abort();controller=null;clearTimeout(timer);
 el('startCam').innerHTML=icon('video')+' 开始预览';
 if(clear)setCameraFrame(null)
}
function forgetURL(){try{localStorage.removeItem(snapKey)}catch{}}
function endpointURL(){
 let u;try{u=new URL(snap.value.trim())}catch{}
 if(!u||!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('请填写不含用户名或密码的 HTTP 或 HTTPS 快照地址。');
 u.hash='';return u.href
}
async function loadFrame(seq){
 if(seq!==session||!running||!camDlg.open)return;
 const c=controller=new AbortController(),limit=setTimeout(()=>c.abort(),5500);
 try{
  const r=await fetch(endpoint,{method:'GET',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',headers:{Accept:'image/jpeg,image/png,image/webp'},signal:c.signal});
  if(!r.ok)throw Error('接口返回 HTTP '+r.status+'，请检查快照路径。');
  if(!formats.includes((r.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()))throw Error('接口应返回 JPEG、PNG 或 WebP 单帧图片，请核对快照地址和响应类型。');
  if(+(r.headers.get('Content-Length')||0)>16777216)throw Error('单帧超过 16 MB。');
  const reader=r.body.getReader(),chunks=[];let total=0;
  while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>16777216){await reader.cancel();throw Error('单帧超过 16 MB。')}chunks.push(value)}
  const im=await imageFile(new Blob(chunks,{type:r.headers.get('Content-Type')}));
  if(seq!==session||!running||!camDlg.open)return;
  setCameraFrame(im);camMsg('预览中 · '+im.naturalWidth+' × '+im.naturalHeight+' · '+new Date().toLocaleTimeString('zh-CN',{hour12:false}));
  timer=setTimeout(()=>loadFrame(seq),1000)
 }catch(e){
  if(seq!==session)return;
  const msg=e.name==='AbortError'?'连接超时，请确认摄像头服务已启动。':e instanceof TypeError?'无法读取相机。请检查网络、快照地址和跨域读取权限。':e.message;
  stopCam();camMsg(msg,true)
 }finally{clearTimeout(limit)}
}
on('camera',()=>{
 stopCam();snap.value=endpoint;camMsg('支持 JPEG、PNG、WebP，预览约每秒刷新一次。');
 camDlg.showModal()
});
snap.oninput=()=>{stopCam();camMsg('点击开始预览，检查当前地址。')};
remember.onchange=()=>{if(!remember.checked)forgetURL();else if(running)try{localStorage.setItem(snapKey,endpoint)}catch{remember.checked=false}};
on('forget',()=>{stopCam();forgetURL();endpoint=snap.value='';remember.checked=false;camMsg('地址已清除。');snap.focus()});
on('startCam',()=>{
 if(running){stopCam(false);camMsg('预览已停止，可采集最后一帧。');return}
 try{endpoint=endpointURL()}catch(e){camMsg(e.message,true);snap.focus();return}
 if(remember.checked)try{localStorage.setItem(snapKey,endpoint)}catch{remember.checked=false}else forgetURL();
 stopCam();running=true;el('startCam').innerHTML=icon('pause')+' 停止预览';
 camMsg('正在连接相机…');loadFrame(session)
});
snap.onkeydown=e=>{if(e.key==='Enter'&&!running){e.preventDefault();el('startCam').click()}};
on('take',()=>{
 if(!lastFrame||!camDlg.open)return;
 const im=lastFrame;stopCam();camDlg.close();inspect(im,'树莓派快照 · '+new Date().toLocaleTimeString('zh-CN',{hour12:false}))
});
camDlg.addEventListener('close',()=>stopCam());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running){stopCam();camMsg('页面转入后台，预览已停止。')}});
window.addEventListener('pagehide',()=>stopCam());
navigate();example(0);
