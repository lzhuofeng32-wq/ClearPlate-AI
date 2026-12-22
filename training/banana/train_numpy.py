from pathlib import Path
import numpy as np, random,json,yaml,shutil,onnxruntime as ort
from PIL import Image,ImageOps,ImageEnhance
from onnx_ml_pb2 import ModelProto
rng=np.random.default_rng(42)
random.seed(42)
root=Path('yolo')
names=['rice','noodles','vegetable','meat','mixed','banana']
im=Image.open('banana.jpg').convert('RGB')
# Single original, tight rectangle on the unpadded photo
mask=np.array(im).min(2)<190
y,x=np.where(mask)
rect=np.array([x.min(),y.min(),x.max()+1,y.max()+1])/np.array(im.size*2)
print('box',rect,flush=True)
shutil.copy2('banana.jpg',root/'images/train/banana.jpg')
xywh=np.r_[(rect[:2]+rect[2:])/2,rect[2:]-rect[:2]]
(root/'labels/train/banana.txt').write_text('5 '+' '.join(f'{v:.7f}' for v in xywh)+'\n')
(root/'data.yaml').write_text(yaml.safe_dump(dict(path=str(root.resolve()),train='images/train',val='images/val',test='images/test',names=names)))

model=ModelProto.FromString(Path('../../models/tray-baseline.onnx').read_bytes())
g=model.graph
for i,n in enumerate((52,26,13)):
 node=next(v for v in g.node if v.name==f'/model.23/cv3.{i}/cv3.{i}.2/Conv')
 f=g.output.add();f.name=node.input[0]
 f.type.tensor_type.elem_type=1
 for k in [1,80,n,n]: f.type.tensor_type.shape.dim.add().dim_value=k
op=ort.SessionOptions();op.intra_op_num_threads=3
session=ort.InferenceSession(model.SerializeToString(),op)
del g.output[1:]
def letterbox(image):
 canvas=Image.new('RGB',(416,416),(114,)*3)
 size=tuple(round(v*416/max(image.size)) for v in image.size)
 canvas.paste(image.resize(size,Image.Resampling.BILINEAR),tuple((416-v)//2 for v in size))
 return canvas
samples=[[],[],[]]

def extract(canvas,box=None):
 t=np.array(canvas,dtype='f').transpose(2,0,1)[None]/255
 out,*features=session.run(None,{'images':t})
 raw=out[0].T
 ious=np.zeros(len(raw))
 if box is not None:
  a=raw[:,:2]-raw[:,2:4]*.5;z=a+raw[:,2:4]
  inter=np.maximum(np.minimum(box[2:],z)-np.maximum(box[:2],a),0).prod(1)
  ious=inter/((box[2:]-box[:2]).prod()+raw[:,2:4].prod(1)-inter+1e-6)
 k=0
 for i,x in enumerate(features):
  f=x[0].reshape(80,-1).T
  v=ious[k:k+len(f)];k+=len(f)
  pos=(v>.55)&(v>=ious.max()-.12)
  if pos.sum()>8:pos=v>=np.sort(v)[-8]
  samples[i].append((f[pos],f[v<.32]))
for path in sorted((root/'images/train').glob('tray*.jpg')):
 extract(letterbox(Image.open(path).convert('RGB')))
small=im.resize((832,733),Image.Resampling.LANCZOS)
for j in range(48):
 size=416 if j==0 else random.randint(144,416)
 img=small
 box=rect.copy()
 if j%2:
  img=ImageOps.mirror(img);box[[0,2]]=1-box[[2,0]]
 if j%4>=2:
  img=ImageOps.flip(img);box[[1,3]]=1-box[[3,1]]
 if j%8>=4:
  img=img.transpose(Image.Transpose.TRANSPOSE);box=box[[1,0,3,2]]
 if j: img=ImageEnhance.Brightness(img).enhance(random.uniform(.68,1.14))
 wh=np.round(np.array(img.size)*size/max(img.size)).astype(int)
 offset=(416-wh)//2 if j==0 else np.array([random.randint(0,416-s) for s in wh])
 canvas=Image.new('RGB',(416,416),(114,)*3)
 canvas.paste(img.resize(tuple(wh),Image.Resampling.BILINEAR),tuple(offset))
 extract(canvas,box*np.tile(wh,2)+np.tile(offset,2))

stats=[]
for i,data in enumerate(samples):
 pos,neg=[np.concatenate(x) for x in zip(*data)]
 print(i,len(pos),len(neg),flush=True)
 w=np.zeros(81,dtype='f');w[-1]=-9
 if len(pos):
  mom=var=0
  for step in range(1,261):
   if step%10==1:
    hard=neg[np.argpartition(neg@w[:-1],-128)[-128:]]
   x=np.concatenate([pos,hard,neg[rng.integers(len(neg),size=384)]])
   score=x@w[:-1]+w[-1]
   grad=1/(1+np.exp(-np.clip(score,-60,60)))
   grad[:len(pos)]=(grad[:len(pos)]-1)/len(pos)
   grad[len(pos):]*=3/512
   dw=np.r_[grad@x+.02*w[:-1],grad.sum()]
   mom=.9*mom+.1*dw;var=.999*var+.001*dw*dw
   w-=.035*mom/(1-.9**step)/(np.sqrt(var/(1-.999**step))+1e-8)
  stats.append(dict(scale=i,positives=len(pos),background=len(neg),steps=step,mean_logit=float(score[:len(pos)].mean())))
 w[-1]-=4.5  # conservative banana-only logit offset for single-image training
 for key,values in [('weight',w[:-1]),('bias',w[-1:])]:
  p=next(v for v in g.initializer if v.name==f'model.23.cv3.{i}.2.'+key)
  assert p.dims[0]==5
  p.dims[0]=6;p.raw_data+=values.tobytes()
 node=next(n for n in g.node if n.name==f'/model.23/Constant_{3+i}')
 p=node.attribute[0].t
 assert np.frombuffer(p.raw_data,'int64').tolist()==[1,5,-1]
 p.raw_data=np.array([1,6,-1],dtype='int64').tobytes()
g.output[0].type.tensor_type.shape.dim[1].dim_value=10
next(p for p in model.metadata_props if p.key=='names').value=str(dict(enumerate(names)))
Path('training.json').write_text(json.dumps(stats,indent=2))
Path('tray-banana.onnx').write_bytes(model.SerializeToString())
print(stats)
