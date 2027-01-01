;(()=>{
 const enabled=window.suiModels.has('asr');
 let ctx,worklet;
 function unlock(){
   if(!enabled)return;
   if(!ctx||ctx.state==='closed'){
     ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
     worklet=null
   }
   if(ctx.state!=='running')ctx.resume().catch(()=>{});
   return ctx
 }
// Use only voices the browser marks as local. Do not send plate or menu data
// to an online synthesizer. A missing Chinese voice leaves text chat usable.
const tts = window.speechSynthesis;
function chineseVoice() {
  return tts?.getVoices().filter(v => v.localService && /^zh(?:[-_]|$)/i.test(v.lang))
    .sort((a,b) => Number(/CN|Hans/i.test(b.lang))-Number(/CN|Hans/i.test(a.lang)))[0];
}
async function speak(text, _clip, signal, started) {
  if (!tts || !window.SpeechSynthesisUtterance) throw Error('请使用文字对话');
  signal.throwIfAborted();
  if (!tts.getVoices().length) {
    await new Promise(resolve => {
      const timer = setTimeout(done, 900);
      function done() {
        clearTimeout(timer);
        tts.removeEventListener('voiceschanged', done);
        signal.removeEventListener('abort', done);
        resolve();
      }
      signal.addEventListener('abort', done, {once:true});
      tts.addEventListener('voiceschanged', done, {once:true});
    });
  }
  signal.throwIfAborted();
  const voice = chineseVoice();
  if (!voice) throw Error('系统未提供本机中文语音');
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  await new Promise((resolve, reject) => {
    let pending=true;
    function finish(error,stop) {
      if(!pending)return;
      pending=false;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      utterance.onstart=utterance.onend=utterance.onerror=utterance.onboundary=null;
      if(stop)tts.cancel();
      suiAvatar.setLevel(0);
      if(error)reject(error);else resolve();
    }
    const abort=()=>finish(signal.reason,true);
    const timer=setTimeout(()=>finish(Error('系统语音超时'),true),Math.max(12000,10000+text.length*420));
    signal.addEventListener('abort',abort,{once:true});
    utterance.onstart=()=>{started();suiAvatar.setLevel(.45)};
    utterance.onboundary=e=>suiAvatar.setLevel(e.charIndex%2?.62:.26);
    utterance.onend=()=>finish();
    utterance.onerror=()=>finish(Error('本机语音不可用'));
    try{tts.speak(utterance)}catch(err){finish(err,true)}
  });
}
 function recorder(c){
   if(worklet)return worklet;
   const source='class SuiCapture extends AudioWorkletProcessor { constructor(){super();this.packet=new Float32Array(1024);this.n=0}process(input){const src=input[0][0];if(src){this.packet.set(src,this.n);this.n+=src.length;if(this.n===this.packet.length){this.port.postMessage(this.packet);this.n=0}}return true}}registerProcessor("sui-capture",SuiCapture)';
   const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
   return worklet=c.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url))
 }
 async function capture(signal,onReady,onLevel,handle){
   if(!navigator.mediaDevices?.getUserMedia)throw Error('请用 Chrome 打开本机网页');
   const c=unlock();
   let stream,input,tap,zero,watch,flush;
   const stopStream=()=>{for(const track of stream?.getTracks()||[])track.stop()};
   signal.addEventListener('abort',stopStream,{once:true});
   try{
     stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
     signal.throwIfAborted();
     if(c.state!=='running')await c.resume();
     input=c.createMediaStreamSource(stream);
     const rate=c.sampleRate;
     let audio=[],count=0,last=0,activity=0,onset=-1;
     const received=new Promise((resolve,reject)=>{
       const finish=()=>{
         if(activity<rate*.095)return resolve(null);
         const samples=new Float32Array(count);
         let pos=0;for(const a of audio){samples.set(a,pos);pos+=a.length}
         resolve(samples.slice(Math.max(0,onset-Math.round(.27*rate)),last+Math.round(rate*.29)))
       };
       handle.finish=finish;
       signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
       stream.getAudioTracks()[0].onended=()=>reject(Error('麦克风已断开'));
       flush=a=>{
         if(signal.aborted)return;
         audio.push(a);count+=a.length;
         let v=0;for(let x of a)v+=x*x;
         const rms=Math.sqrt(v/a.length);onLevel(Math.min(1,rms*11));
         if(rms>.012){
           if(onset<0)onset=count-a.length;
           activity+=a.length;last=count
         }
         if(activity>=rate*.095&&count-last>rate*.87||count>rate*24||count>rate*9&&activity<rate*.095)finish()
       };
       watch=setTimeout(finish,26000)
     });
     received.catch(()=>{});
     try{
       await recorder(c);signal.throwIfAborted();
       tap=new AudioWorkletNode(c,'sui-capture');
       tap.port.onmessage=e=>flush(e.data)
     }catch(err){
       signal.throwIfAborted();
       tap=c.createScriptProcessor(2048,1,1);
       tap.onaudioprocess=e=>flush(new Float32Array(e.inputBuffer.getChannelData(0)))
     }
     zero=c.createGain();zero.gain.value=0;
     input.connect(tap);tap.connect(zero);zero.connect(c.destination);
     onReady();
     const data=await received;
     if(!data)return null;
     stopStream();
     if(rate===16000)return data;
     const offline=new OfflineAudioContext(1,Math.ceil(data.length*16000/rate),16000);
     const node=offline.createBufferSource(),b=offline.createBuffer(1,data.length,rate);
     b.copyToChannel(data,0);node.buffer=b;node.connect(offline.destination);node.start();
     return (await offline.startRendering()).getChannelData(0)
   }finally{
     clearTimeout(watch);handle.finish=null;stopStream();input?.disconnect();zero?.disconnect();
     if(tap){if(tap.port)tap.port.close();else tap.onaudioprocess=null;tap.disconnect()}
     signal.removeEventListener('abort',stopStream)
   }
 }
 window.suiAudio={unlock,speak,capture,enabled}
})();

;
