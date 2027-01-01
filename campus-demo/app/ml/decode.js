/* Heli: U-Net probability map + compact one-stage YOLO grid.
   Input sizes: 224x224 binary probability, NCHW 1x9x14x14 detector output.
   Boxes are expressed as fractions of the uncropped input, x/y at top left. */
function decodeTray(maskData,yoloData,inputData){
 const S=224,N=S*S,G=14,K=G*G;
 if(maskData.length!==N||yoloData.length!==K*9)throw new Error('模型输出尺寸不匹配');
 const values=yoloData,clamp=x=>Math.max(0,Math.min(1,x)),labels=['米饭','蔬菜','肉类','鸡蛋'];
 const mask=new Uint8Array(N),seen=new Uint8Array(N),queue=new Int32Array(N);
 // Optional input is RGB CHW in [0,1]. Raise the pixel threshold on dark,
 // desaturated steel highlights without adding any foreground from color.
 const foreground=new Uint8Array(N);
 for(let k=0;k<N;k++){
  let threshold=.78;
  if(inputData&&inputData.length===N*3){
   const r=inputData[k],g=inputData[k+N],b=inputData[k+N*2],hi=Math.max(r,g,b),lo=Math.min(r,g,b);
   if(hi-lo<.11 && hi<.69)threshold=.989;
   else if(hi-lo<.11 && hi<.745)threshold=.891;
   else if(hi-lo>.22 || (hi>.765&&r>=b))threshold=.71;
  }
  foreground[k]=maskData[k]>=threshold?1:0;
 }
 // Reject speckles while keeping the shape of each food patch.
 let count=0;
 for(let n=0;n<N;n++){
  if(seen[n]||!foreground[n])continue;
  let end=1;queue[0]=n;seen[n]=1;
  for(let i=0;i<end;i++){
   const p=queue[i],x=p%S,y=(p/S)|0;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    if(x+dx<0||x+dx>=S||y+dy<0||y+dy>=S)continue;
    const k=p+dy*S+dx;
    if(!seen[k]&&foreground[k]){queue[end++]=k;seen[k]=1}
   }
  }
  if(end>=34){count+=end;for(let i=0;i<end;i++)mask[queue[i]]=1}
 }
 const proposals=[];
 for(let i=0;i<K;i++){
  const obj=1/(1+Math.exp(-values[i]));
  if(obj<.38)continue;
  const logits=labels.map((_,k)=>values[(5+k)*K+i]);
  const max=Math.max(...logits),den=logits.reduce((z,v)=>z+Math.exp(v-max),0);
  const conf=1/den,score=conf*obj;
  if(score<.32)continue;
  const cx=(i%G+.5+values[K+i])/G,cy=(Math.floor(i/G)+.5+values[2*K+i])/G;
  const w=values[3*K+i]/4,h=values[4*K+i]/4;
  if(w<.041||h<.041||w>.9||h>.9)continue;
  proposals.push({left:clamp(cx-w/2),top:clamp(cy-h/2),right:clamp(cx+w/2),bottom:clamp(cy+h/2),score,label:labels[logits.indexOf(max)]})
 }
 const area=b=>(b.right-b.left)*(b.bottom-b.top);
 const overlap=(a,b)=>{
  const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
  if(w<=0||h<=0)return 0;return w*h/(area(a)+area(b)-w*h)
 };
 // Class-agnostic center suppression; average boxes only when neighbors agree.
 const detections=[];
 proposals.sort((a,b)=>b.score-a.score);
 while(proposals.length&&detections.length<14){
  const box=proposals.shift();
  if(box.score<.625)break;
  const nearby=[box];
  for(let j=proposals.length-1;j>=0;j--){
   const r=proposals[j];
   if(overlap(box,r)>.28){proposals.splice(j,1);nearby.push(r)}
  }
  // A single object may activate adjacent grid centers. Vote their labels
  // jointly so a single high-scoring metallic edge does not decide the class.
  const votes=labels.map(c=>nearby.reduce((sum,p)=>sum+(p.label===c?p.score**2:0),0));
  const winner=labels[votes.indexOf(Math.max(...votes))];
  const score=Math.max(...nearby.filter(p=>p.label===winner).map(p=>p.score));
  if(score<.58)continue;
  const mean=k=>nearby.reduce((a,p)=>a+p[k]*p.score,0)/nearby.reduce((a,p)=>a+p.score,0);
  const l=clamp(mean('left')-.012),t=clamp(mean('top')-.012),r=clamp(mean('right')+.012),b=clamp(mean('bottom')+.012);
  let support=0;
  for(let y=Math.floor(t*S);y<Math.ceil(b*S);y++)for(let x=Math.floor(l*S);x<Math.ceil(r*S);x++)support+=mask[y*S+x];
  if(support<40||support<(r-l)*(b-t)*N*.22)continue;
  detections.push({label:winner,score:score,x:l,y:t,w:r-l,h:b-t})
 }
 return {mask,detections,coverage:count/N};
}
