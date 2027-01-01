/* Local navigation and cafeteria FAQ, plus an optional on-device model. */
;(()=>{
 const answers={
  "hello": "你好呀，我是小穗！想了解食堂，还是聊聊今天吃什么？",
  "me": "我是小穗，稻穗的穗。我能带你逛食堂，帮你看懂餐盘里剩下了什么。",
  "tray": "点左上角的餐盘识别，选一张餐盘照片，就能看到剩下的食物和标注啦。",
  "tour": "点食堂上方的进入漫游，就可以跟着大家从选餐、用餐，一路走到餐盘回收台。",
  "policy": "点我头顶的翻页书，就能查政策、看调研报告，还能了解我们为什么做这个项目。",
  "rice": "先取小半碗米饭，吃完觉得不够再添。这样既能吃饱，也不容易剩下。",
  "thanks": "不客气，随时都可以来找我呀！",
  "food": "要不试试番茄炒蛋，配一份清炒时蔬和小碗米饭？你喜欢清淡的，还是香辣的？",
  "project": "智眼识余把餐盘图像和称重结合起来，看看哪些食物经常被剩下，帮助食堂调整分量和做法。",
  "goodbye": "再见啦，记得按需取餐，我们下次见！",
  "analysis": "我们在回收台清盘前抽样，用图像辨认食物，再称整盘剩余。这样能看出什么经常被剩下，帮食堂改进供餐。",
  "report": "北京四所高校的调研里，每人每餐平均剩下七十四点八三克可食用食物。蔬菜和主食占了八成多。这是调研样本的数据。",
  "broc": "卖出二十四公斤西兰花，只能说明卖了多少。还要看看餐盘里剩了多少，再问问大家是口味不合，还是分量太大。",
  "model": "我先用图像分割找出剩余食物的位置，再识别米饭、蔬菜、肉类和鸡蛋。图片能显示面积，具体重量还要靠秤。",
  "mealRoute": "打好菜后先到餐前识别台建档。吃完带原盘去餐后识别台，看到识别完成再取回餐盘，倒净残食，最后归还空盘。",
  "recovery": "先分开筷勺和纸巾，把原盘放上左边的识别台，松手等称量完成。再取回餐盘，倒净残食，把空盘送上右边的传送带。",
  "emptyPlate": "光盘也要先识别。确认餐后净重为零，再取回餐盘，跳过残食口，直接放到空盘传送带上。",
  "stations": "一层自选厅和二层风味厅都有餐前、餐后识别台。打开三维模型，选好楼层，点识别台的标记就能体验。",
  "menu": "我还没有接入食堂的实时菜单。告诉我你喜欢什么口味，我可以帮你想个搭配。",
  "visit": "按住背景拖动就能转动校园，滚轮可以缩放，双击背景就能回到原来的视角。"
}
;
 const destinations={tray:['打开餐盘识别','tray'],tour:['进入三维漫游','tour'],policy:['查看解读','policy'],model:['打开餐盘识别','tray'],report:['查看调研原文','policy'],broc:['阅读案例','policy'],mealRoute:['查看就餐路线','tour'],recovery:['体验餐盘回收','tour'],emptyPlate:['体验光盘回收','tour'],stations:['查看两层餐厅','tour']};
 function common(text){
   let q=text.toLowerCase().replace(/[\s，。？！,.!？、~～…：:]/g,'').replace(/^(?:你好[啊呀]?|嗨|哈喽|hi|hello)?(?:小[穗碎岁睡遂惠])?/,'').replace(/(?:呀|吗|呢|啊|吧|啦|嘛|哦|呗)+$/,'');
   if(!q||/^(你好|您好|在|在不在|早上好|中午好|下午好|晚上好|早安|嗨|小穗你好)$/.test(q))return 'hello';
   if(/^(你是谁|你叫什么(名字)?|请?你?介绍(一下)?你?自己|自我介绍(一下)?|你(能|可以|会)(做|干)?(点|些)?(什么|啥)|你是小穗|你有(什么|哪些)功能)$/.test(q))return 'me';
   if(/^(谢谢你?|好的谢谢你?|多谢|感谢你?|辛苦了|谢谢小穗)$/.test(q))return 'thanks';
   if(/^(再见|拜拜|回头见|下次见|再会|再见小穗)$/.test(q))return 'goodbye';
   if(/^(请问|那)?(我|你说|我们)?(今天|中午|晚上|早上|午餐|午饭|晚餐|晚饭|现在|明天)?(中午|晚上|午餐|晚餐|午饭|晚饭)?(想|可以|该|要|应该)?吃(什么|啥)(好|比较好)?$/.test(q)&&!/(早上)/.test(q))return 'food';
   if(/(今天|今日|现在|食堂|明天|中午|晚上).{0,5}(供应什么|卖什么|有什么菜|菜单|还有菜|供应哪些|菜价)|^菜单$/.test(q))return 'menu';
   if(/^(带我逛逛|带我参观(一下)?食堂|逛逛食堂|带我逛(一逛|逛)?食堂|怎么(去|进|进入)?(食堂|三维|校园)?漫游|进入(三维)?漫游|我想(看看|逛逛|参观)食堂)$/.test(q))return 'tour';
   if(/^(请问)?(餐盘识别|怎么(用|打开|进行)?餐盘识别|怎么识别餐盘|怎么(用|进行|开始)识别|餐盘(识别)?(怎么|如何)(使用|识别|用|打开)|打开餐盘识别|识别一下餐盘|我想识别餐盘)$/.test(q))return 'tray';
   if(/^(怎么(看|查)|在哪(里)?看|打开|查看)?(政策|文献|相关文献|政策文件|政策及相关文献解读|政策解读|政策和文献)(在哪(里)?|怎么看)?$/.test(q))return 'policy';
   if(/^(介绍(一下)?)?(你们的)?(这个)?(项目|智眼识余|这个平台)(是(什么|做什么的|干什么的)|介绍|有什么用|有什么作用)?$|^什么是智眼识余$/.test(q))return 'project';
   if(/^(米饭(多了|太多了|吃不完|打多了|要打多少)|怎么(少剩|节约)米饭)(怎么办)?$/.test(q))return 'rice';
   if(q.length<27&&/(识别(哪些|什么)食物|识别(的)?原理|餐盘识别.*(技术|模型|原理)|能识别什么|怎么识别剩余食物|能识别哪几类)/.test(q))return 'model';
   if(q.length<30&&/(识别(台|机|装置)|回收(区|台|机))/.test(q)&&/(几楼|哪(儿|里|层)|位置|风味|自选厅|层有|楼有)/.test(q))return 'stations';
   if(q.length<30&&/(光盘|吃(光|完)了|没(有)?剩)/.test(q)&&/(识别|怎么|还盘|回收|倒菜)/.test(q))return 'emptyPlate';
   if(q.length<34&&/(餐后识别|回收(流程|顺序|餐盘|区|台)|餐盘.{0,6}回收|倒(剩)?饭|倒(剩)?菜|倒净|先识别|还盘|传送带)/.test(q))return 'recovery';
   if(q.length<24&&/(就餐流程|用餐流程|就餐动线|就餐路线|怎么(就餐|取餐|用餐)|选餐到回收|用餐路线)/.test(q))return 'mealRoute';
   if(q.length<30&&/西兰花/.test(q)&&/(销量|24公斤|二十四公斤|备餐|备货|要多备|卖出)/.test(q))return 'broc';
   if(q.length<26&&/(调研(结果|报告|数据)|四所高校|人均每餐|北京高校|平均剩多少)/.test(q))return 'report';
   if(q.length<25&&/(为什么(要)?(做|建|识别|统计).*?(项目|餐盘|剩|平台|智眼识余)|怎么统计剩菜|怎样统计剩下|项目的?必要性)/.test(q))return 'analysis';
   if(q.length<20&&/(怎么|如何|能否)/.test(q)&&/(旋转|转动|缩放|放大|缩小|拖动|复位|恢复视角)/.test(q))return 'visit';
   return null
 }
 const toUrl=(array,type)=>URL.createObjectURL(new Blob([array],{type}));
 let model,loading,progress=0,enabled=suiModels.has('chat');
 async function start(){
   const compat=typeof WebAssembly.Suspending!=='function';
   let [js,wasm,weights]=await Promise.all([suiFile('chat/js'),suiFile(compat?'chat/compat':'chat/wasm'),suiFile('chat/model',fraction=>progress=Math.round(fraction*88))]);
   const jsUrl=toUrl(js,'text/javascript'),wasmUrl=toUrl(wasm,'application/wasm');
   try{
     const {Wllama}=await import(jsUrl);
     // Use the local bytes as a random-access file. Creating one enormous disk-backed
     // Blob can exceed Chromium's quota in private windows.
     class LocalWeights extends File{
       constructor(data){super([],'Qwen3-1.7B-Q4_K_M.gguf');this.data=data}
       get size(){return this.data.byteLength}
       slice(begin,end){return {arrayBuffer:async()=>this.data.slice(begin,end),size:Math.min(end??this.size,this.size)-(begin??0)}}
     }
     const file=new LocalWeights(weights);
     weights=js=wasm=null; progress=91;
     const useGPU=!!navigator.gpu&&!compat;
     for(const gpu of useGPU?[true,false]:[false]){
       const llm=new Wllama({default:wasmUrl},{suppressNativeLog:true,logger:{debug(){},log(){},warn:console.warn,error:console.error}});
       llm.setCompat(compat?{wasm:wasmUrl}:null);
       try{
         await llm.loadModel([file],{n_ctx:2048,n_batch:256,n_ubatch:128,n_threads:window.crossOriginIsolated?Math.min(5,navigator.hardwareConcurrency||2):1,n_gpu_layers:gpu?99:0,reasoning:false,warmup:true});
         model=llm;progress=100;return llm
       }catch(err){try{await llm.exit()}catch{}if(!gpu)throw err}
     }
   }finally{URL.revokeObjectURL(jsUrl);URL.revokeObjectURL(wasmUrl)}
 }
 const prepare=()=>{
   if(!enabled)return Promise.resolve(null);
   return loading??=start().catch(()=>{
     enabled=false;
     progress=0;
     return null;
   });
 };
 const sys='你是智眼识余项目的数字人小穗，在禾里智慧食堂担任助手。用自然、亲切的中文回答当前问题。给一个具体有用的建议，用一到两句短句，不超过65字，不用分号、冒号或列表，不展示思考过程。能和用户日常聊天。没有接入真实菜单、营业时间、价格、就餐人数或实时统计，不能编造这些信息，也不能替用户下单。你给出的菜名仅是建议。';
 function facts(q){
   let info='';
   if(/项目|识别|餐盘|回收|浪费|智眼|食堂|模型|统计|调研|数据|政策|参观|校园|导览|路线/.test(q)) info='项目资料：一层自选厅和二层风味厅均设餐前识别台和餐盘回收区。餐后先称重识别，再从识别台取回原盘，倒净残食，最后将空盘放上传送带。首页左上角做餐盘识别，食堂上方进入漫游，右边书本看政策。';
   if(/模型|识别|秤|回收|餐盘|重量|克|统计/.test(q))info+='项目在清盘前抽样，用U-Net标注剩余区域，YOLO识别米饭、蔬菜、肉类和鸡蛋。核对具体菜名后需要手动填入分称净重，面积占比不能换算克数。';
   if(/调研|政策|浪费|案例|试行|省了|节约/.test(q))info+='《中华人民共和国反食品浪费法》第九条要求学校按需供餐、提供多种规格并听取意见。北京四所高校调研中人均每餐可食用剩余74.83克，蔬菜占44%，主食39%，并非本校实测。小份米饭试行后每盘少剩7克是模拟案例中的整盘变化，需另称米饭。';
   return info
 }
 async function answer(text,history,signal,onText){
   const llm=await prepare();signal.throwIfAborted();
   if(!llm){
     if(/采购|明日备餐|明天备餐|库存/.test(text))
       return '打开右上角的采购后台，登录后可按日均销量规划明日备餐，核对配方和库存后保存采购草稿。';
     if(/同步|称重|净重|录重|多少克/.test(text))
       return '识别后点击“录重并同步”，核实菜名并填写每道菜的剩余克数。示例盘会单独统计。';
     if(/清淡/.test(text))return '可以搭配清蒸鱼、时蔬和一小碗米饭。实际菜品以窗口公示为准。';
     if(/香辣/.test(text))return '可以搭配辣子鸡、时蔬和一小碗米饭。实际菜品以窗口公示为准。';
     return '当前使用内置问答。我可以带你逛食堂、解读餐盘识别结果，或查看当前碳排放。';
   }
   const messages=[{role:'system',content:sys+facts(text)},...history.slice(-8).map(m=>({role:m.role,content:m.content.slice(0,140)})),{role:'user',content:text}];
   const streaming=await llm.createChatCompletion({messages,stream:true,abortSignal:signal,chat_template_kwargs:{enable_thinking:false},temperature:.48,top_p:.86,top_k:25,repeat_penalty:1.09,max_tokens:126,cache_prompt:true});
   let raw='',result='';
   for await(const packet of streaming){
     signal.throwIfAborted();
     const delta=packet.choices[0]?.delta?.content;if(!delta)continue;
     raw+=delta;
     if(raw.startsWith('<think>')&&!raw.includes('</think>'))continue;
     result=raw.replace(/^[\s\S]*?<\/think>/,'').replace(/[*#\x60]/g,'').replace(/^\s*小穗[：:]\s*/,'').trim();
     if(result)onText(result);
     if((result.length>55&&/[。！？!?]$/.test(result))||result.length>=130)break
   }
   if(!result)throw Error('没有收到回答');
   if(!/[。！？!?”」~…]$/.test(result)&&result.length>65){
     const end=Math.max(...['。','！','？','!','?'].map(c=>result.lastIndexOf(c)));
     if(end>10)result=result.slice(0,end+1)
   }
   return result
 }
 window.suiDialogue={prepare,common,answer,answers,destinations,get progress(){return progress},get enabled(){return enabled},get ready(){return !!model}};
})();

;
