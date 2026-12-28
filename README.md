# 智眼识余 · ClearPlate AI

**基于边缘智能的餐盘剩余识别与供餐决策支持平台**

食堂从销量能看出卖出了多少，却很难知道餐后剩下了什么。智眼识余在餐盘回收处拍照、识别食物类别并称重，由树莓派在本地完成推理，将标注图片和记录保存在设备上。

例如，午餐回收的餐盘里经常出现米饭时，食堂可以结合销量和就餐人数，试行小份米饭，再对比调整前后的平均每盘剩余净重。

> **如何解读数据**　模型标出食物的类别和位置，称重台测量整盘剩余净重。混合餐盘中各类食物的重量无法单独得出。碳足迹按整盘净重（kg）乘以配置因子估算，仅供参考。

## 数字孪生候选版

[版本记录](CHANGELOG.md) · [验证与回退](docs/iterations.md) · [食堂建模预览](design/canteen/README.md)

实时模式展示放盘、锁重、拍照、识别和复核。操作员确认后才写入餐盘台账。供餐计划支持登记实绩，演示数据不作为现场记录。公开版不附带工位实拍轮播。小穗的语音接口还需独立运行本地语音服务。

## 现场采集

1. 登录监测台，检查俯拍画面，用已知重量的砝码核对读数。
2. 放上空盘，等读数稳定后点击「空盘去皮」。
3. 放上同一餐盘的餐后样本，点击「拍摄并识别」。核对检测框，待重量稳定后保存。PoE 工位保存时核验采集周期，使用该盘锁定的净重。
4. 查看今日汇总和最近记录。有权限的用户可点击「导出 CSV」，下载所属食堂的记录。

## 在树莓派上部署

参考环境为树莓派 5、64 位 Raspberry Pi OS 和 Python 3.13。将项目放在 `~/foodwaste`，按现场设备修改 [config.yaml](config.yaml) 中的相机地址、源 IP 和称重串口路径。默认相机驱动为 `poe_eth`，串口波特率为 `115200`。

```sh
cd ~/foodwaste
python3 -m venv --system-site-packages .venv
.venv/bin/pip install -r requirements.txt
mkdir -p ~/.config/systemd/user
cp foodwaste.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now foodwaste
journalctl --user -u foodwaste -n 30
```

在同一局域网访问 `http://<树莓派IP>:8000`。首次启动时，使用日志中的初始化码创建食堂和设备负责人账号。初始化码有效期为 30 分钟，请勿分享。

## 模型与维护

- **模型**　默认使用 ONNX Runtime 加载 `models/tray-banana.onnx`。当前模型仅供演示，混合剩余没有训练样本，香蕉仅用一张图片训练。正式使用前需用本校餐盘照片验证。训练与导出见 [train.py](train.py)。
- **服务**　修改配置后运行 `systemctl --user restart foodwaste`。摄像头和串口由单个进程独占。
- **测试**　安装依赖和 `httpx>=0.27,<0.29` 后单独运行 `.venv/bin/python tests/check_twin.py`。测试使用临时数据库、模拟工位和仓库内的 ONNX 模型。
- **备份**　运行 `.venv/bin/python backup.py backup.tar.gz`，备份默认数据目录中的 SQLite 数据库、标注图片，以及配置和模型。妥善保管备份，恢复前先在独立目录核验。
