/* The floating guide owns the microphone only during an explicit listening turn. */
;(()=>{
 const by=id=>document.getElementById(id),home=by('home'),panel=by('suiPanel'),launch=by('suiLaunch'),log=by('suiMessages');
 const stage=by('suiStage'),mic=by('suiMic'),live=by('suiLive'),sound=by('suiSound'),notice=by('suiNotice');
 const send=by('suiSend'),input=by('suiInput'),suggestions=by('suiSuggestions'),brain=window.suiDialogue;
 const history=[];
 let active=null,continuous=false,voiced=!!(window.speechSynthesis&&window.SpeechSynthesisUtterance),listenTimer=0,recording={},mode='idle',opened=false,player=null,first;
 const show=()=>!panel.hidden;
 const attr=(node,name)=>{node.title=name;node.setAttribute('aria-label',name)};
 const avatar=window.suiAvatar;
 const noMic='未启用本机语音识别，请打字提问';
 const idleLabel=()=>suiAudio.enabled?'点击麦克风说话':(brain.enabled?'文字对话':'内置问答 · 请打字提问');
 function disableMic(){
   suiAudio.enabled=false;
   mic.disabled=live.disabled=true;
   attr(mic,noMic);attr(live,noMic);
   mic.hidden=live.hidden=true;
   input.style.paddingLeft='10px';
 }
 if(!suiAudio.enabled||!navigator.mediaDevices?.getUserMedia)disableMic();
 if(!voiced){
   sound.setAttribute('aria-pressed','false');
   sound.hidden=sound.disabled=true;
 }

 const mount=()=>avatar.mount(stage).catch(()=>{});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
 function setLive(on){
   continuous=on;
   clearTimeout(listenTimer);
   live.setAttribute('aria-pressed',String(on));
   live.querySelector('span').textContent=on?'结束对话':'连续对话';
   live.title=!suiAudio.enabled?noMic:on?'停止使用麦克风':'小穗回答后自动继续聆听'
 }
 function update(){
   const entry=!!input.value.trim(),stop=!entry&&mode!=='idle';
   send.disabled=!entry&&!stop;
   send.innerHTML=icon(stop?'suistop':'suisend');attr(send,stop?'停止':'发送');
   mic.setAttribute('aria-pressed',String(mode==='listening'));
   mic.innerHTML=icon(mode==='listening'?'check':'suimic');
   attr(mic,!suiAudio.enabled?noMic:mode==='listening'?'结束录音并发送':'点击说话')
 }
 function state(which,copy){
   mode=which;panel.dataset.state=which;
   notice.textContent=copy||idleLabel();
   avatar.setState(which==='request'?'listening':which);
   update()
 }
 function halt(){
   clearTimeout(listenTimer);
   if(active){active.abort();active=null}
   recording={};
   if(player){player.setAttribute('aria-pressed','false');player=null}
   state('idle')
 }
 function begin(){halt();active=new AbortController();return active.signal}
 function end(signal,note){
   if(signal.aborted)return;
   active=null;
   if(player){player.setAttribute('aria-pressed','false');player=null}
   if(continuous&&show()&&!document.hidden){
     state('idle','准备继续聆听…');
     listenTimer=setTimeout(listen,360)
   }else state('idle',note)
 }
 function scroll(){log.scrollTop=log.scrollHeight}
 function resize(){input.style.height='auto';input.style.height=Math.min(77,input.scrollHeight)+'px';update()}
 function message(mine,text){
   const row=document.createElement('div'),bubble=document.createElement('div'),line=document.createElement('span');
   row.className='suiMsg'+(mine?' mine':'');
   row.setAttribute('aria-label',mine?'我':'小穗');bubble.className='suiBubble';
   line.textContent=text;bubble.append(line);row.append(bubble);log.append(row);
   if(log.childElementCount>80)log.firstElementChild.remove();
   scroll();return {row,bubble,line}
 }
 function decorate(m,clip,insight){
   const link=insight?[insight.target==='recipeWidget'?'查看菜谱推荐':'查看数据分析',insight.target]:brain.destinations[clip];
   if(link){
     const b=document.createElement('button');b.type='button';b.className='suiAct';
     b.append(link[0]);b.insertAdjacentHTML('beforeend',icon('diagonal'));
     b.onclick=()=>{close();if(insight)by(insight.target).click();else if(link[1]==='policy')by('policyWidget').click();else location.hash=link[1]};
     m.bubble.append(b)
   }
   const b=document.createElement('button');b.type='button';b.className='icon replay';b.innerHTML=icon('suiloud');
   if(sound.hidden)b.hidden=true;attr(b,'朗读这条回复');b.setAttribute('aria-pressed','false');
   b.onclick=()=>{suiAudio.unlock();if(player===b){setLive(false);halt();return}replay(m)};
   m.row.append(b);m.button=b;m.clip=clip;scroll();return m
 }
 async function play(m,signal){
   signal.throwIfAborted();
   state('thinking','准备朗读…');
   player=m.button;player.setAttribute('aria-pressed','true');
   try{
     await suiAudio.speak(m.line.textContent,m.clip,signal,()=>state('speaking','小穗正在说话'));
     end(signal)
   }catch(err){
     if(signal.aborted)return;
     setLive(false);voiced=false;sound.innerHTML=icon('suiquiet');sound.setAttribute('aria-pressed','false');attr(sound,'开启朗读');
     end(signal,'本机中文朗读不可用，可继续打字')
   }
 }
 function replay(m){const signal=begin();return play(m,signal)}
 function recordedFact(q){
   if(/(刚刚|刚才|这张|这一盘|这个盘|这盘|示例|照片里|图中|刚识别|这次识别).{0,18}(识别|看见|有[些什哪]|剩|什么|结果|占比|多少)/.test(q)){
     if(!result)return '目前还没有可用的识别结果。点左上角的餐盘识别，选好照片再来问我吧。';
     const names=[...new Set(result.detections.map(d=>d.label))];
     const label=activeSample>=0?'示例餐盘'+(activeSample+1)+'中':'刚才的餐盘图中';
     if(!names.length)return label+'暂时没有可靠识别出的食物类别。可以换一张正上方拍摄的清晰照片。';
     return label+'识别到了'+names.join('、')+'。剩余区域约占图片的 '+(result.coverage*100).toFixed(1)+'%，实际重量还要靠秤来测。'
   }
   if(/(餐次|早中晚|几顿|哪顿)/.test(q)&&/(最[多高少低]|更[多少]|排名|第一|排第)/.test(q)&&!/(模拟|案例|调研)/.test(q))
     return '我还没接入本校的餐次统计。把每餐的剩余总重除以回收餐盘数，就能比较早、中、晚餐平均每盘剩了多少。';
   if(/(哪个|哪一|哪个时间|哪天|哪顿|哪个时段|早餐|午餐|晚餐|餐次|今天|昨日|昨天|这周|本周|本校|最近|实际|现在|实时|今天的|人均|每盘|一共|总共|学校).{0,20}(最[多少]|剩下|剩[饭菜余]|浪费|就餐|排名|节约|卖出|销量|多少[克斤人份盘]|数据|统计|客流|达标率|用餐人数)|(剩饭|剩菜|剩余量|浪费|销量|节约|剩餐).{0,18}(最多|最少|排名|最高|哪个餐次|今天|多少[千公克斤]|多少人|多少份|哪天)|哪.{0,9}(剩|卖).{0,6}(最多|最少)/.test(q)&&!/(模拟|案例|调研|研究|北京|什么是|为什么|如何|怎么|克米饭|西兰花)/.test(q))
     return '我还没接入本校的实际统计，暂时没法给出这个结果。可以按早、中、晚餐分别记录回收餐盘数和剩余总重，再比较每盘平均剩了多少。';
   if(/(几点|营业|开放时间|什么时候开门|什么时候关门|价格|多少[元钱]|多少钱|能预订|帮我下单|帮我点餐)/.test(q)&&!/(推荐|预算|搭配|方案)/.test(q))
     return '我还没有接入食堂的营业和点餐系统，具体时间、价格请以窗口公示为准。';
   return ''
 }
 function localRule(text){
   if(/^(?:小穗[，, ]*)?(?:怎么|如何|怎样)(?:才能|做到|更好地)?(?:节约粮食|节省粮食|减少食物浪费|避免浪费粮食)[?？。！!]*$/.test(text))
     return '先按自己的饭量取一小份，吃完不够再添。要是某道菜总吃不完，也可以把分量和口味建议告诉食堂。';
   return recordedFact(text)
 }
 async function submit(raw){
   const text=raw.trim().slice(0,240);if(!text||!show())return;
   const signal=begin();
   message(true,text);suggestions.hidden=true;
   state('thinking','小穗在想…');
   const insight=window.foodInsightsReply?.(text),fixed=insight?.text||localRule(text),code=fixed?null:brain.common(text);
   let m,progress,finished=false;
   try{
     let reply=fixed||brain.answers[code];
     if(!reply){
       if(brain.enabled&&!brain.ready)progress=setInterval(()=>{if(!signal.aborted)notice.textContent=brain.ready?'小穗在想…':'正在加载本机模型 '+brain.progress+'%'},180);
       reply=await brain.answer(text,history,signal,part=>{
         if(signal.aborted)return;
         const near=log.scrollHeight-log.scrollTop-log.clientHeight<67;
         m??=message(false,'');m.line.textContent=part;if(near)scroll()
       })
     }
     signal.throwIfAborted();clearInterval(progress);
     m??=message(false,reply);m.line.textContent=reply;decorate(m,code,insight);finished=true;
     history.push({role:'user',content:text},{role:'assistant',content:reply});
     if(history.length>12)history.splice(0,2);
     if(code==='goodbye')setLive(false);
     if(voiced)await play(m,signal);else end(signal)
   }catch(err){
     if(!finished&&m)m.row.remove();
     if(signal.aborted)return;
     setLive(false);
     console.warn('本机对话未就绪',err);
     message(false,/资源/.test(err.message)?'找不到模型文件，请将「小穗资源」放在网页旁边，再试一次。':'这次没能生成回答。请用新版 Chrome 打开网页，再试一次。');
     end(signal,'可以重新提问')
   }finally{clearInterval(progress)}
 }
 async function listen(){
   if(!show()||document.hidden||!suiAudio.enabled)return;
   const signal=begin(),handle=recording={};
   state('request','等待麦克风授权…');
   try{
     const pcm=await suiAudio.capture(signal,()=>{state('listening','请说话，停顿后发送');suiASR.prepare().catch(()=>{})},
       v=>panel.style.setProperty('--level',v),handle);
     signal.throwIfAborted();
     if(!pcm){setLive(false);end(signal,'没有听清，点麦克风再试');return}
     state('thinking','正在识别语音…');
     const q=await suiASR.transcribe(pcm);
     signal.throwIfAborted();
     if(!q){setLive(false);end(signal,'没有听清，点麦克风再试');return}
     await submit(q)
   }catch(e){
     if(signal.aborted)return;
     setLive(false);
     const reason=({NotAllowedError:'未获麦克风权限，仍可打字',NotFoundError:'未找到麦克风，仍可打字',NotReadableError:'麦克风被占用，请稍后再试'})[e.name];
     if(/资源/.test(e.message)){disableMic();end(signal,noMic)}
     else end(signal,reason||'请检查麦克风或改用打字')
   }
 }
 function open(){
   if(show())return;
   panel.hidden=false;home.classList.add('suiOpen');launch.setAttribute('aria-expanded','true');
   launch.querySelector('.suiTalkPill span').textContent='收起对话';launch.setAttribute('aria-label','收起小穗对话');
   state('idle');suiAudio.unlock();
   if(!first)first=decorate(message(false,brain.answers.hello),'hello');
   if(!opened&&voiced)replay(first);else avatar.setState('wave');
   opened=true;setLive(false);scroll();resize();
   if(matchMedia('(min-width:850px) and (pointer:fine)').matches)input.focus({preventScroll:true});
   if(brain.enabled)brain.prepare().then(()=>{if(show()&&mode==='idle')notice.textContent=idleLabel()})
 }
 function close(){
   if(!show())return;
   setLive(false);halt();panel.hidden=true;home.classList.remove('suiOpen');
   launch.setAttribute('aria-expanded','false');launch.querySelector('.suiTalkPill span').textContent='和小穗聊聊';
   launch.setAttribute('aria-label','与小穗对话');
   if(home.offsetWidth)launch.focus({preventScroll:true})
 }
 launch.onclick=()=>show()?close():open();
 by('suiClose').onclick=close;
 live.onclick=()=>{
   if(continuous){setLive(false);halt();return}
   suiAudio.unlock();setLive(true);listen()
 };
 mic.onclick=()=>{
   suiAudio.unlock();
   if(mode==='listening'&&recording.finish){recording.finish();return}
   if(mode==='request'){setLive(false);halt();return}
   listen()
 };
 sound.onclick=()=>{
   voiced=!voiced;sound.innerHTML=icon(voiced?'suiloud':'suiquiet');sound.setAttribute('aria-pressed',String(voiced));attr(sound,voiced?'关闭朗读':'开启朗读');
   if(!voiced&&player){halt();if(continuous)listen()}else if(voiced)suiAudio.unlock()
 };
 input.addEventListener('input',resize);
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(input.value.trim())by('suiForm').requestSubmit()}});
 by('suiForm').onsubmit=e=>{
   e.preventDefault();suiAudio.unlock();
   if(!input.value.trim()){setLive(false);halt();return}
   const text=input.value;input.value='';resize();submit(text)
 };
 suggestions.onclick=e=>{const b=e.target.closest('button');if(!b)return;suiAudio.unlock();submit(b.textContent)};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&show()&&!e.isComposing&&!document.querySelector('dialog[open]')){e.preventDefault();close()}});
 function suspend(){if(show()){setLive(false);halt()}}
 document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()});
 window.addEventListener('pagehide',suspend);
 window.suiChat={close}
})();

;
