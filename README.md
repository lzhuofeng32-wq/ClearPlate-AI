# 食见未来 · 单站餐盘监测
在树莓派同一局域网内打开 [监测台](http://Frank.local:8000)。树莓派用户目录下的 foodwaste 是运行目录。静态网页、API、检测模型、图片与记录均在本机。云端训练入口见 train.py，多站点同步属于后续扩展。

## 现场操作
1. 固定俯拍位置，查看实时预览和重量状态。先用已知砝码核实当前设备读数。
2. 放空盘、等稳定、点击“空盘去皮”。换成同一餐盘的餐后状态。
3. 点击“拍摄并识别”，核对检测框，等重量稳定后保存。每条记录使用保存时树莓派实际读到的净重。
4. 检查今日盘数和最近记录，点击“导出 CSV”。估算碳足迹为整盘净重（kg）乘配置因子；因子随记录保存。重量未校准时仅作调试。

## 运行环境与重新部署
Pi 5、Raspberry Pi OS 64 位、系统 Python 3.13、OV5647 与 Picamera2。ESP32-S3 通过 config.yaml 内的 by-id 路径发送 ASCII 行（Weight: 125.00），9600 波特。需访问摄像头及串口的权限。换板时更新串口路径。USB 摄像头可设 driver 为 uvc，并安装 OpenCV。
在项目放入 ~/foodwaste 后执行：

```sh
cd ~/foodwaste
python3 -m venv --system-site-packages .venv
.venv/bin/pip install -r requirements.txt
mkdir -p ~/.config/systemd/user
cp foodwaste.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now foodwaste
loginctl show-user "$USER" -p Linger
```
本机已确认 Linger=yes。其他主机需要无人登录开机运行时，管理员可用 loginctl enable-linger 用户名。日志用 journalctl --user -u foodwaste。服务重启用 systemctl --user restart foodwaste。单进程独占摄像头和串口。修改 config.yaml 后重启生效。

## 模型与复现
models/tray-baseline.onnx 在树莓派上通过 ONNX Runtime CPU 执行。PT 权重、最后一轮权重、训练参数、曲线数值和测试指标同目录保存。检测分辨率 416，置信度阈值 0.35。类别顺序固定为米饭、面食、蔬菜、肉类、混合剩余；本次最后一类缺少训练实例。示范模型在本校餐盘上的准确度未知，独立测试 4 张照片来自同一测试餐盘。
  
本次实验在 Mac CPU 用 YOLO11n 预训练权重微调，实际工具版本保存在 models/training-environment.txt。按餐盘编号切分方式见同批交付的 datasets。再训练时在单独的训练环境安装 ultralytics、onnx；用 train.py 接受 --data、--model、--epochs、--imgsz、--batch、--device。用新采集的本校数据对比 YOLO11n 与 YOLO26n，至少人工复核 100 张独立现场照片，再决定正式版本。ONNX 推理适配器支持静态输入、单图、YOLO11 原始输出；更换模型架构需检查输出布局。使用原生 PT 后端时，需额外安装与权重兼容的 ultralytics 和 torch。
  
采集本站样本可以在 Mac 终端执行下列命令，以日期和餐盘编号组织照片，另外记录采集场次、盘号与是否空盘。后续在 CVAT 或 Roboflow 标框。
```sh
curl --fail http://Frank.local:8000/api/camera.jpg -o tray001-after.jpg
```

## 称重固件与校准
设备已有固件输出可解析重量。firmware/esp32_hx711 是随项目提供的备选 Arduino 程序。引脚沿用指南的 DOUT=GPIO16、SCK=GPIO4，实际接线待核对。使用与 ESP32 兼容的信号电平、Arduino ESP32-S3 板支持包、HX711 by bogde 和 USB CDC On Boot。首次校准的系数为零时，备选固件仅输出 Raw。分别记录空载与已知砝码稳定时的多次读数均值，将两者之差除以砝码克数，填回 COUNTS_PER_GRAM。设定传感器额定量程，再编译和烧录。上电时卸载平台。备用固件未覆盖设备现有固件。
  
将 0、100、500、1000、2000 g 的加载、卸载与重复读数记入验收记录，砝码重量不得超过实际量程。测试中断开串口或摄像头应产生可见异常，恢复后检查读数。设备精度与标定须由现场实测决定。

## 测试和备份
用 .venv/bin/pip install httpx 后运行 .venv/bin/python tests/test_workflow.py。测试使用临时 SQLite、模拟重量和显式测试模型。独立模拟页面可复制 config.yaml，设置 camera.driver 为 mock、weight.port 为 MOCK，以 FOOD_CONFIG 和独立 FOOD_DATA 启动 app.py，选择未占用的端口。MOCK 模式页面与入库记录均有标记。
  
运行 .venv/bin/python backup.py 备份文件名.tar.gz，可取得 SQLite 一致性快照、相应标注图片、配置与模型。恢复前在新目录解包，用 sqlite3 检查 PRAGMA integrity_check 并逐条核对图像。恢复运行目录时先停止服务，保留旧目录以便回退，再替换 data、config.yaml 和 models 后启动。磁盘容量用 df -h 监测。长时间运行检查需要记录温度、内存、磁盘、失败请求和重启次数。
