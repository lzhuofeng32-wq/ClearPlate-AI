from pathlib import Path
import torch, numpy as np, random, json, yaml, shutil
from PIL import Image, ImageEnhance, ImageOps
from ultralytics import YOLO
from torch import nn
import torch.nn.functional as F
torch.set_num_threads(3)
torch.manual_seed(42)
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
model=YOLO('../../models/tray-baseline.pt')
net=model.model.float().eval()
head=net.model[-1]
assert list(net.names.values())==names[:5] and head.nc==5
features={}
def hook(i):
 def store(module,inputs,output):
  features[i]=inputs[0].detach().flatten(2)[0].T.contiguous()
 return store
handles=[layer[-1].register_forward_hook(hook(i)) for i,layer in enumerate(head.cv3)]
def letterbox(image):
 canvas=Image.new('RGB',(416,416),(114,)*3)
 size=tuple(round(v*416/max(image.size)) for v in image.size)
 canvas.paste(image.resize(size,Image.Resampling.BILINEAR),tuple((416-v)//2 for v in size))
 return canvas
samples=[[],[],[]]
@torch.no_grad()
def extract(canvas,box=None):
 t=torch.from_numpy(np.array(canvas)).permute(2,0,1)[None].float()/255
 raw=net(t)[0][0].T
 ious=torch.zeros(len(raw))
 if box is not None:
  b=torch.tensor(box,dtype=torch.float32)
  a=raw[:,:2]-raw[:,2:4]*.5
  z=a+raw[:,2:4]
  inter=(torch.minimum(b[2:],z)-torch.maximum(b[:2],a)).clamp(min=0).prod(1)
  ious=inter/((b[2:]-b[:2]).prod()+raw[:,2:4].prod(1)-inter+1e-6)
 k=0
 for i in range(3):
  f=features[i]
  v=ious[k:k+len(f)]
  k+=len(f)
  pos=(v>.55)&(v>=ious.max()-.12)
  if pos.sum()>8: pos=v>=v.topk(8).values[-1]
  neg=v<.32
  samples[i].append((f[pos],f[neg]))
 assert k==len(ious)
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
for h in handles:h.remove()
stats=[]
for i,layer in enumerate(head.cv3):
 old=layer[-1]
 pos,neg=[torch.cat(v) for v in zip(*samples[i])]
 print('scale',i,'positive',len(pos),'background',len(neg),flush=True)
 one=nn.Linear(old.in_channels,1)
 nn.init.zeros_(one.weight); nn.init.constant_(one.bias,-9.)
 if len(pos)>0:
  opt=torch.optim.AdamW(one.parameters(),lr=.035,weight_decay=.01)
  hard=neg[:0]
  for step in range(260):
   if step%10==0:
    with torch.no_grad():hard=neg[one(neg).flatten().topk(128).indices]
   z=one(torch.cat((hard,neg[torch.randint(len(neg),(384,))])))
   p=one(pos)
   loss=F.softplus(-p).mean()+3*F.softplus(z).mean()+.01*one.weight.square().sum()
   opt.zero_grad();loss.backward();opt.step()
  stats.append(dict(scale=i,positives=len(pos),background=len(neg),loss=loss.item()))
  print(stats[-1],flush=True)
 new=nn.Conv2d(old.in_channels,6,1)
 with torch.no_grad():
  new.weight[:5].copy_(old.weight);new.bias[:5].copy_(old.bias)
  new.weight[5].copy_(one.weight.view(-1,1,1));new.bias[5].copy_(one.bias[0])
 layer[-1]=new
head.nc=6;head.no=6+4*head.reg_max;net.yaml['nc']=6;net.names=dict(enumerate(names));net.nc=6
Path('training.json').write_text(json.dumps(stats,indent=2))
model.save('tray-banana.pt')
model=YOLO('tray-banana.pt')
model.export(format='onnx',imgsz=416,opset=17,simplify=False,nms=False,device='cpu',batch=1)
