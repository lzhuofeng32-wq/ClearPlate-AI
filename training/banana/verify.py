from onnx_detector import OnnxDetector
from PIL import Image
import yaml,numpy as np,json
from pathlib import Path
cfg=yaml.safe_load(open('../../config.yaml'))['model']
old=OnnxDetector('../../models/tray-baseline.onnx',dict(cfg,class_names=cfg['class_names'].copy()))
cfg['class_names']['banana']='香蕉'
new=OnnxDetector('tray-banana.onnx',cfg)
print(new.labels,new.session.get_outputs()[0].shape)
im=Image.open('banana.jpg').convert('RGB')
det,marked=new.predict(im)
print(det[:3],flush=True)
marked.thumbnail((1000,1000));marked.save('result.jpg',quality=93)
box=np.array([134,124,2899,2542])
def iou(p):
 a=np.maximum(p[:2],box[:2]);b=np.minimum(p[2:],box[2:])
 inter=np.maximum(b-a,0).prod()
 return inter/((box[2:]-box[:2]).prod()+(p[2:]-p[:2]).prod()-inter)
stats=dict(detections=det,iou=float(iou(np.array(det[0]['xyxy']))) if det else None)
for split in ['val','test','train']:
 samples=extra=changed=0
 for path in sorted(Path('yolo/images',split).glob('tray*.jpg')):
  im=Image.open(path).convert('RGB')
  a=old.predict(im)[0];b=new.predict(im)[0]
  if a!=[v for v in b if v['category']!='香蕉']:changed+=1
  if any(v['category']=='香蕉' for v in b):extra+=1;print('extra',path)
  samples+=1
 stats[split]=dict(count=samples,false_positives=extra,changed=changed)
 print(split,stats[split],flush=True)
print('iou',stats['iou'])
Path('verification.json').write_text(json.dumps(stats,ensure_ascii=False,indent=2))
