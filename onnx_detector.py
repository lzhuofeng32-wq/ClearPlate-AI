"""CPU inference for a static, raw-output Ultralytics YOLO11 detection export."""
import ast
import numpy as np
from PIL import Image, ImageDraw


class OnnxDetector:
    def __init__(self, path, config):
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = 3
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
        self.input = self.session.get_inputs()[0]
        self.height, self.width = self.input.shape[-2:]
        names = ast.literal_eval(self.session.get_modelmeta().custom_metadata_map["names"])
        self.labels = [names[i] for i in range(len(names))]
        self.config = config
        if set(self.labels) != set(config["class_names"]):
            raise ValueError("模型类别与配置不一致")

    def predict(self, frame, confidence=None, iou=None):
        if confidence is None: confidence=self.config["confidence"]
        if iou is None: iou=self.config.get("nms_iou",.7)
        ratio = min(self.width/frame.width, self.height/frame.height)
        size = (round(frame.width*ratio), round(frame.height*ratio))
        left, top = (self.width-size[0])//2, (self.height-size[1])//2
        canvas = Image.new("RGB", (self.width,self.height), (114,114,114))
        canvas.paste(frame.resize(size,Image.Resampling.BILINEAR),(left,top))
        pixels = np.asarray(canvas,dtype=np.float32).transpose(2,0,1)[None]/255
        predictions = self.session.run(None, {self.input.name:pixels})[0][0].T
        if predictions.shape[1] != 4+len(self.labels):
            raise ValueError("需要原始 YOLO11 检测输出")
        classes = predictions[:,4:].argmax(axis=1)
        scores = predictions[:,4:].max(axis=1)
        order = np.flatnonzero(scores>=confidence)
        order = order[np.argsort(-scores[order])]
        centers, sizes = predictions[:,:2], predictions[:,2:4]
        boxes = np.column_stack((centers-sizes/2,centers+sizes/2))
        output = []
        marked = frame.copy()
        draw = ImageDraw.Draw(marked)
        while len(order) and len(output)<300:
            i, rest = order[0], order[1:]
            box = boxes[i]
            xy = (box-np.array([left,top,left,top]))/ratio
            xy = np.clip(xy,0,[frame.width,frame.height,frame.width,frame.height]).tolist()
            name = self.labels[classes[i]]
            score = float(scores[i])
            output.append(dict(category=self.config["class_names"][name],confidence=score,xyxy=xy))
            draw.rectangle(xy,outline="#39bf78",width=3)
            draw.text(xy[:2],f"{name} {score:.2f}",fill="white",stroke_width=1,stroke_fill="black")
            intersection = (np.minimum(box[2:],boxes[rest,2:])-np.maximum(box[:2],boxes[rest,:2])).clip(0).prod(axis=1)
            areas = (boxes[rest,2:]-boxes[rest,:2]).prod(axis=1)
            union = (box[2:]-box[:2]).prod()+areas-intersection
            order = rest[(classes[rest]!=classes[i]) | (intersection/np.maximum(union,1e-6)<=iou)]
        return output, marked
