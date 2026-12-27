# 从一张照片到一条记录

```mermaid
sequenceDiagram
  participant T as 采集工位
  participant A as FastAPI
  participant M as ONNX
  participant D as SQLite
  T->>A: POST /api/infer
  A->>M: 单帧图像
  M-->>A: 全部检测框及标注图
  A-->>T: inference_id 和预览地址
  T->>A: POST /api/records
  A->>A: 校验用户、来源和当前净重
  A->>D: 保存元数据、整盘重量、图片路径
  A-->>T: 记录号与净重
```

## 数据边界

主类别取最高置信度目标，未检出时返回“未检出”。records.detections_json 保存所有框，图片文件是标注图。保存动作读取实时秤值，客户端 weight_g 不决定入库重量。上传图只用于识别。pending 按用户检查，成功后移除，仅在进程内有效。此机制无法证明换盘前后的物理一致性，需联测采集代次。

## 计划中的周报

按 site、本站周一零点至下周一零点筛选非模拟记录。建议新增追加式复核表，保存记录号、操作人、时间和意见，按最新有效版本读取，保留原始模型输出。未填或无法判断的样本单列。分子按确认有米饭的盘数计，分母只含明确有或无的盘。无有效盘显示“暂无可判断样本”。这项指标不能换算成米饭重量。
