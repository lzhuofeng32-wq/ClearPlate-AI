<div align="center">

# 智眼识余

**基于边缘智能的餐盘剩余识别与供餐决策支持平台**

[研发看板](https://github.com/users/qianwen00/projects/3/views/2) · [Wiki](https://github.com/lzhuofeng32-wq/ClearPlate-AI/wiki) · [成员分工](https://github.com/users/qianwen00/projects/3/views/4) · [迭代计划](https://github.com/users/qianwen00/projects/3/views/5) · [待评审任务](https://github.com/users/qianwen00/projects/3/views/8)

[模拟启动](#快速启动) · [系统架构](docs/architecture.md) · [工位部署](docs/deployment.md) · [接口](docs/development.md) · [测试](docs/testing.md) · [更新记录](CHANGELOG.md)

</div>

食堂想知道下一餐该少备多少、哪些菜可以改成小份。回收台的秤能量出整盘剩余，照片能帮助辨认食物，二者各有边界。智眼识余在树莓派上把识别结果、标注图和保存时的净重记到同一条记录，供管理人员按餐次核查。

**当前阶段**　单站采集与标注已有实现，设备桥接和现场精度待验证。米饭复核周报、菜单搭配与出锅批次调整前后的对照评估列入后续迭代。

## 一次采集如何完成

1. 固定白底餐盘俯拍位置。1号用已知砝码核对读数，放空盘等稳定后点击“空盘去皮”。
2. 放入餐后盘，拍摄识别并核对检测框。系统检查读数稳定性、照片来源和提交人，拒绝重复保存同一推理结果。
3. 查看当日盘数、最近记录及 CSV。碳排估算使用整盘净重（kg）乘以随记录保存的因子。未校准读数只用于调试，单菜重量不可从整盘净重直接得出。

## 系统架构

```mermaid
flowchart LR
  CAM[PoE 摄像机] -->|网线图像流| PI[树莓派 5B]
  S[ESP32-S3 称重模块] -->|主机串口或待核实的桥接| PI
  PI --> API[FastAPI]
  API <--> AI[ONNX 检测与辅助轮廓]
  API --> DB[(SQLite 与图片)]
  API <--> WEB[监测台与标注页]
  API --> CHAT[小穗本机问答服务]
  DB -.规划.-> R[人工复核与周报]
  R -.规划.-> D[供餐试行与效果对照]
```

|能力|实现与适用范围|
|---|---|
|终端|M5Stack Unit PoE CAM-W 与树莓派通过网线连接。现场描述为相机扩展串口接秤，当前程序还需主机串口。详见[硬件核验](docs/hardware.md)|
|视觉|YOLO 系列训练、ONNX Runtime CPU 推理，按需生成二值掩膜辅助标注。U-Net 训练来源待核验|
|平台|Python、FastAPI、SQLite、HTML、CSS、JavaScript，按站点管理账号、记录、图片与导出|
|决策|已有今日分类合计和小穗问答入口。未检出不等于无米饭，周报将以人工确认结果计算有效样本|

## 快速启动

从源码运行，建议 Python 3.12。以下为 Windows PowerShell，Linux 将 .venv/Scripts/python 换成 .venv/bin/python。

```powershell
git clone https://github.com/lzhuofeng32-wq/ClearPlate-AI.git
cd ClearPlate-AI
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
.venv/Scripts/python tools/simulate.py
```

在浏览器输入 `127.0.0.1:8010`。首次用终端生成的临时初始化码创建账号，切勿投屏该码。模拟数据独立存放于 data/simulation，按 Ctrl+C 退出。预发布部署包直接按[备用工位说明](docs/deployment.md)运行 app.py。

## 源码导航

|路径|用途|
|---|---|
|app.py · canteen_access.py · labels.py|采集、站点权限与标注 API，见[请求示例与权限](docs/development.md)|
|devices.py · poe_station.py · serial_camera.py · firmware/|普通相机、PoE、串口协议与备用固件|
|train.py · training/ · models/ · onnx_detector.py · outline.py|[训练、导出与推理](docs/model-training.md)，默认使用 tray-banana.onnx|
|static/ · xiaosui.py|监测台、公共页、标注页与问答接口|
|tests/ · tools/ · .github/|模拟回归、离线启动、打包和[持续集成](docs/devops.md)|

开发环境安装 `python -m pip install -r requirements-dev.txt`，运行 `python -m pytest -q`。前端检查需要 Node，伪串口测试需要 Linux。详见[完整检查](docs/testing.md)。

## 四人协作和路线图

|成员|负责交付|联合验收|
|---|---|---|
|1号 · 物联网|接线、标定、部署与回退|与4号核验换盘和异常恢复|
|2号 · 视觉算法|样本、模型、识别复核|与3号核查漏检与遮挡|
|3号 · 项目负责人兼数据分析|优先级、统计口径与供餐评估|对照原始盘逐条验收|
|4号 · 软件开发|接口、界面、数据库和 DevOps|组织 PR、自动化测试及交付|

五轮计划依次验证 **采集与图重关联 → 白盘识别与数据集 → 人工复核 → 供餐分析与问答 → 工位联调和回退**。每轮按[贡献指南](CONTRIBUTING.md)领取 Issue，执行[短分支评审](docs/git-workflow.md)。检查通过后生成候选包，按[发布与回退](docs/release.md)完成工位验收。
