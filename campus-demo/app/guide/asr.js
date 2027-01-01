/* Local Chinese speech recognition. SenseVoiceSmall by FunAudioLLM / FunASR, Alibaba Group.
 * https://huggingface.co/FunAudioLLM/SenseVoiceSmall · https://github.com/QwenAudio/SenseVoice/blob/main/MODEL_LICENSE.md
 * The microphone never enters this module. All it receives is one 16 kHz mono recording. */
(() => {
 'use strict';
 const tag=document.currentScript;
 const base=new URL(tag?.dataset.asrRoot||'.',tag?.src||location.href).href;
 function asrThread(){
  let session,ort,tokens,mean,inv;
  const mel=f=>1127*Math.log(1+f/700);
  const low=mel(20),step=(mel(8000)-low)/81;
  const bank=Array.from({length:80},(_,m)=>{
    const bins=[];
    for(let f=1;f<256;f++){
      const weight=1-Math.abs((mel(f*16000/512)-low)/step-(m+1));
      if(weight>0)bins.push(f,weight);
    }
    return bins;
  });
  const win=Float64Array.from({length:400},(_,i)=>.54-.46*Math.cos(2*Math.PI*i/399));
  const rev=Uint16Array.from({length:512},(_,i)=>{
    let j=0;for(let b=0;b<9;b++){j=(j<<1)|(i&1);i>>=1}return j;
  });
  const cs=Float64Array.from({length:256},(_,i)=>Math.cos(-2*Math.PI*i/512));
  const sn=Float64Array.from({length:256},(_,i)=>Math.sin(-2*Math.PI*i/512));

  // 25 ms Hamming windows, DC removal, pre-emphasis, power spectrum and 80 mel banks.
  function features(pcm){
    const frames=Math.floor((pcm.length-400)/160)+1;
    const raw=new Float32Array(frames*80),real=new Float64Array(512),imag=new Float64Array(512);
    for(let j=0;j<frames;j++){
      const start=j*160;
      real.fill(0);imag.fill(0);
      let avg=0;
      for(let i=0;i<400;i++)avg+=pcm[start+i];
      avg/=400;
      let prev=pcm[start]-avg;
      for(let i=0;i<400;i++){
        const val=pcm[start+i]-avg;
        real[rev[i]]=32768*(val-.97*prev)*win[i];prev=val;
      }
      for(let h=1;h<512;h*=2){
        const stride=256/h;
        for(let a=0;a<512;a+=2*h){
          for(let i=a,k=0;i<a+h;i++,k+=stride){
            const b=i+h,dx=cs[k]*real[b]-sn[k]*imag[b],dy=cs[k]*imag[b]+sn[k]*real[b];
            real[b]=real[i]-dx;imag[b]=imag[i]-dy;real[i]+=dx;imag[i]+=dy;
          }
        }
      }
      for(let b=0;b<256;b++)real[b]=real[b]*real[b]+imag[b]*imag[b];
      for(let b=0;b<80;b++){
        const weights=bank[b];let energy=0;
        for(let k=0;k<weights.length;k+=2)energy+=real[weights[k]]*weights[k+1];
        raw[j*80+b]=Math.log(Math.max(1.1920928955078125e-7,energy));
      }
    }
    // Stack seven neighboring windows with stride six, then normalize using the model metadata.
    const n=Math.ceil(frames/6), x=new Float32Array(n*560);
    for(let t=0;t<n;t++)for(let j=0;j<7;j++){
      const p=Math.max(0,Math.min(frames-1,t*6+j-3))*80,q=j*80;
      for(let m=0;m<80;m++)x[t*560+q+m]=(raw[p+m]+mean[q+m])*inv[q+m];
    }
    return x;
  }

  async function prepare(data){
    const [model,dict,stats,js,factory,wasm]=data;
    const url=(part,type='text/javascript')=>URL.createObjectURL(new Blob([part],{type}));
    const main=url(js),mjs=url(factory),binary=url(wasm,'application/wasm');
    try{
      ort=await import(main);
      ort.env.wasm.wasmPaths={mjs,wasm:binary};
      ort.env.wasm.numThreads=self.crossOriginIsolated?Math.min(3,navigator.hardwareConcurrency||1):1;
      ort.env.wasm.proxy=false;
      const dictionary=new TextDecoder().decode(dict),cmvn=JSON.parse(new TextDecoder().decode(stats));
      tokens=dictionary.trimEnd().split(/\r?\n/).map(l=>l.slice(0,l.lastIndexOf(' ')).replaceAll('▁',' '));
      mean=cmvn.neg_mean;inv=cmvn.inv_stddev;
      if(model.byteLength!==239233841||tokens.length!==25055||mean.length!==560||inv.length!==560)throw Error('语音模型或词表文件不完整');
      session=await ort.InferenceSession.create(new Uint8Array(model),{executionProviders:['wasm'],graphOptimizationLevel:'all'});
    }finally{[main,mjs,binary].forEach(u=>URL.revokeObjectURL(u))}
  }

  const i32=value=>new ort.Tensor('int32',Int32Array.of(value),[1]);
  async function decode(pcm){
    if(pcm.length<3200)return '';
    if(pcm.length>16000*45)throw Error('录音过长，请分几次说。');
    let peak=0;
    for(let i=0;i<pcm.length;i++)peak=Math.max(peak,Math.abs(pcm[i]));
    if(!Number.isFinite(peak)||peak<.003)return '';
    const x=features(pcm),n=x.length/560;
    const {logits}=await session.run({x:new ort.Tensor('float32',x,[1,n,560]),x_length:i32(n),language:i32(3),text_norm:i32(14)});
    try{
      const a=logits.data,v=logits.dims[2],steps=logits.dims[1];
      let last=-1,s='';
      for(let t=0;t<steps;t++){
        const p=t*v;
        let id=0;
        for(let k=1;k<v;k++)if(a[p+k]>a[p+id])id=k;
        if(t>=4&&id>2&&id!==last&&!tokens[id].startsWith('<|'))s+=tokens[id];
        last=id;
      }
      if(!/[\p{L}\p{N}]/u.test(s))return '';
      return s.replace(/\s+/g,' ').trim()
       .replace(/[智致志质][眼演言颜研][食识时十][余鱼于语]/g,'智眼识余')
       .replace(/(^|你好[呀啊，, ]*|我是|我叫|找)小[碎岁睡遂穗惠](?=[，。？！,!? ]|$|你|帮|请|我|是|的)/g,'$1小穗')
       .replace(/([哪每各这那一两三]个?)[参餐]次/g,'$1餐次');
    }finally{logits.dispose()}
  }
  self.onmessage=async e=>{
    const {id,op,data,pcm}=e.data;
    try{const result=op==='init'?await prepare(data):await decode(pcm);postMessage({id,result})}
    catch(err){postMessage({id,err:String(err?.message||err)})}
  };
 }
 let worker,ready,serial=0,generation=0;
 const clients=new Map();
 function close(reason=new Error('语音识别已停止')){
   generation++;worker?.terminate();worker=null;ready=null;
   for(const task of clients.values())task.reject(reason);
   clients.clear();
 }
 function ask(payload,transfer=[]){
   return new Promise((resolve,reject)=>{
     const id=++serial;
     clients.set(id,{resolve,reject});
     try{worker.postMessage({id,...payload},transfer)}
     catch(e){clients.delete(id);reject(e)}
   });
 }
 async function init(epoch){
   const files=['model.int8.onnx','tokens.txt','cmvn.json','ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'];
   const data=await Promise.all(files.map(async name=>{
     const value=window.suiFile?await window.suiFile('asr/'+name):await fetch(new URL(name,base)).then(r=>r.arrayBuffer());
     return value instanceof ArrayBuffer?value:new Uint8Array(value).buffer;
   }));
   if(epoch!==generation)throw new Error('语音识别已停止');
   const url=URL.createObjectURL(new Blob(['(',asrThread.toString(),')()'],{type:'text/javascript'}));
   try{worker=new Worker(url,{name:'xiaosui-speech'})}
   finally{URL.revokeObjectURL(url)}
   worker.onmessage=({data})=>{
     const c=clients.get(data.id);
     if(!c)return;
     clients.delete(data.id);
     if(data.err)c.reject(new Error(data.err));else c.resolve(data.result);
   };
   worker.onerror=e=>{if(epoch===generation)close(new Error(e.message||'语音识别工作线程加载失败'))};
   await ask({op:'init',data},data);
 }
 function prepare(){
   const epoch=generation;
   return ready??=init(epoch).catch(err=>{if(epoch===generation)close(err);throw err});
 }
 async function transcribe(pcm){
   if(!(pcm instanceof Float32Array))throw TypeError('请传入 16 kHz 单声道 Float32Array');
   await prepare();
   const copy=new Float32Array(pcm);
   return ask({op:'recognize',pcm:copy},[copy.buffer]);
 }
 window.suiASR={prepare,transcribe,dispose:()=>close()};
})();

;
