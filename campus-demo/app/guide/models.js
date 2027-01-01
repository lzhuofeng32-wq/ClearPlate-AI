/* Model chunks are stored beside the HTML; the same loader works from disk and loopback. */
;(()=>{
 const manifest={"asr/model.int8.onnx":["asr-model-int8-onnx",239233841,26],"asr/cmvn.json":["asr-cmvn-json",11110,1],"asr/tokens.txt":["asr-tokens-txt",315894,1],"asr/ort.wasm.min.mjs":["asr-ort-wasm-min-mjs",49856,1],"asr/ort-wasm-simd-threaded.mjs":["asr-ort-wasm-simd-threaded-mjs",20321,1],"asr/ort-wasm-simd-threaded.wasm":["asr-ort-wasm-simd-threaded-wasm",11905541,2],"chat/js":["chat-js",117768,1],"chat/wasm":["chat-wasm",10126184,2],"chat/compat":["chat-compat",16841276,2],"chat/model":["chat-model",1107409472,118]}, receivers=new Map(),folder=new URL('./小穗资源/',document.baseURI);
 const fill=(dest,data)=>{
   if(dest.setFromBase64){const {written}=dest.setFromBase64(data);return written}
   const raw=atob(data);for(let i=0;i<raw.length;i++)dest[i]=raw.charCodeAt(i);return raw.length
 };
 // Only enable model chunks if the local deployment opts in.
 window.suiModels=new Set((document.querySelector('meta[name="sui-models"]')?.content||'').split(/\s+/).filter(Boolean));
 window.suiPart=(tag,i,data)=>receivers.get(tag+'-'+i)?.(data);
 window.suiFile=async function(name,progress){
   if(!suiModels.has(name.split('/')[0]))throw Error('未配置本机模型资源');
   const [tag,size,count]=manifest[name],buf=new Uint8Array(size);
   let loaded=0;
   for(let i=0;i<count;i++){
     const key=tag+'-'+i,script=document.createElement('script'); let timer;
     try{
       await new Promise((resolve,reject)=>{
         let ok=false;
         receivers.set(key,data=>{
           try{
             const offset=i*9437184,n=fill(buf.subarray(offset),data);
             if(n!==Math.min(9437184,size-offset))throw Error('资源不完整');
             loaded+=n;ok=true
           }catch(e){reject(e)}
         });
         timer=setTimeout(()=>reject(Error('本机模型资源超时')),15000);
         script.src=new URL(key+'.js',folder).href;
         script.onerror=()=>reject(Error('请将「小穗资源」文件夹与网页放在一起。'));
         script.onload=()=>ok?resolve():reject(Error('模型数据缺失，请检查小穗资源。'));
         document.head.appendChild(script)
       });
       progress?.(loaded/size)
     }finally{clearTimeout(timer);receivers.delete(key);script.remove()}
   }
   return buf.buffer
 };
})();

;
