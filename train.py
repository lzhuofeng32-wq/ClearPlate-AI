import argparse
from ultralytics import YOLO

if __name__ == "__main__":
    p = argparse.ArgumentParser(description="训练、独立测试并导出餐盘检测模型")
    for key, default in dict(data="data.example.yaml", model="yolo11n.pt", device="0").items():
        p.add_argument("--"+key, default=default)
    for key, default in dict(epochs=100, imgsz=640, batch=16).items():
        p.add_argument("--"+key, type=int, default=default)
    args = p.parse_args()
    opts = vars(args).copy()
    detector = YOLO(opts.pop("model"))
    detector.train(**opts)
    best = YOLO(str(detector.trainer.best))
    best.val(data=args.data, split="test", device=args.device)
    best.export(format="onnx", imgsz=args.imgsz)
