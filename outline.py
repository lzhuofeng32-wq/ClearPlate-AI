"""Binary food mask. Runs only on request, never on video refresh."""
import time
import numpy as np
from pathlib import Path
from PIL import Image, ImageFilter,ImageChops
_session=None

def render(frame,model=None,polygons=False):
    global _session
    import onnxruntime as ort
    if _session is None:
        opts=ort.SessionOptions()
        opts.intra_op_num_threads=2
        opts.add_session_config_entry("session.intra_op.allow_spinning","0")
        _session=ort.InferenceSession(str(model or Path(__file__).with_name('leftover.onnx')),sess_options=opts,providers=['CPUExecutionProvider'])
    started=time.monotonic()
    small=frame.convert('RGB').resize((256,256),Image.Resampling.BOX)
    x=(np.asarray(small,dtype=np.float32).transpose(2,0,1)[None]/127.5-1)
    logits=_session.run(None,{'image':x})[0][0,0]
    m=Image.fromarray(((logits>0)*255).astype('uint8')).filter(ImageFilter.MedianFilter(5))
    m=m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    if polygons:
        return boundaries(np.asarray(m.resize((128,128),Image.Resampling.BOX))>127)
    fraction=round(float(np.asarray(m).mean()/255)*100,1)
    rim=ImageChops.subtract(m.filter(ImageFilter.MaxFilter(3)),m.filter(ImageFilter.MinFilter(3)))
    out=frame.convert("RGB")
    out.paste((100,245,64),mask=m.point(lambda x:x*.10).resize(frame.size,Image.Resampling.BILINEAR))
    out.paste((117,255,55),mask=rim.resize(frame.size,Image.Resampling.BILINEAR))
    return out,dict(ms=round((time.monotonic()-started)*1000,1),coverage=fraction)

def boundaries(mask):
    # Directed perimeter edges of the binary mask, then simplify the exterior.
    edges={}
    for y,x in np.argwhere(mask).tolist():
        for a,b in [((x,y),(x+1,y)),((x+1,y),(x+1,y+1)),((x+1,y+1),(x,y+1)),((x,y+1),(x,y))]:
            if (b,a) in edges:del edges[b,a]
            else:edges[a,b]=1
    adj={}
    for a,b in edges:adj.setdefault(a,[]).append(b)
    def simplify(pts):
        if len(pts)<3:return pts
        x,y=pts[0];u,v=pts[-1];length=max(1,((x-u)**2+(y-v)**2)**.5)
        dist,i=max((abs((a-x)*(v-y)-(b-y)*(u-x))/length,j) for j,(a,b) in enumerate(pts))
        if dist<1.4:return [pts[0],pts[-1]]
        return simplify(pts[:i+1])[:-1]+simplify(pts[i:])
    result=[]
    while adj:
        start=next(iter(adj));pts=[start];p=start
        while p in adj:
            q=adj[p].pop()
            if not adj[p]:del adj[p]
            pts.append(q);p=q
            if p==start:break
        area=sum(x*b-y*a for (x,y),(a,b) in zip(pts,pts[1:]))/2
        if area<32 or p!=start:continue
        mid=len(pts)//2
        path=simplify(pts[:mid+1])[:-1]+simplify(pts[mid:])[:-1]
        if 3<=len(path)<=180:result.append((area,[[x/128,y/128] for x,y in path]))
    return [pts for _,pts in sorted(result,reverse=True)[:20]]
