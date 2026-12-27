# 模型训练与推理

|模型|用途|边界|
|---|---|---|
|models/tray-banana.onnx|默认 CPU 检测，416 输入，置信度 0.50，NMS IoU 0.45|米饭、面食、蔬菜、肉类、混合剩余、香蕉。香蕉仅单图示范，混合类未训练|
|models/tray-baseline.onnx|既有五类基线，旧说明阈值 0.35|原独立测试仅同一餐盘的四张照片，不能代表现场准确率|
|leftover.onnx|outline.py 按需生成 256 像素二值掩膜|辅助人审，不能凭文件名确认 U-Net 训练来源|

在授权工位取得已登录的 /api/camera.jpg 图像或通过标注页导入。按场次、盘号和空盘状态编号，可使用 CVAT 或 Roboflow。以餐盘组划分 train、val、test，避免同盘泄漏。核对 data.example.yaml 与实际目录、类别顺序。独立训练环境示例如下。

```sh
python -m pip install ultralytics onnx
python train.py --data data.example.yaml --model yolo11n.pt --epochs 100 --imgsz 416 --batch 8 --device cpu
```

train.py 使用最佳权重验证 test 并导出 ONNX。基线训练参数和曲线见 models/args.yaml、results.csv、training-environment.txt。原生 PT 推理还需兼容 torch。更换架构应检查静态单图输入和 YOLO11 原始输出布局。建议比较 YOLO11n 与 YOLO26n，至少人工复核 100 张独立现场照片，分组报告白盘边缘、反光、遮挡及空盘表现，再决定是否替换模型。
