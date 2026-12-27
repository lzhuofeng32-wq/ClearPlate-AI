# 树莓派备用工位部署

使用 Raspberry Pi OS 64 位，原站资料为系统 Python 3.13，CI 目标为 3.12。先确认本机能安装指定 ONNX Runtime。以下步骤仅用于已备份的空闲工位。将包解压到独立用户的 ~/foodwaste，首次验证使用包内模拟配置。

```sh
cd ~/foodwaste
python3 -m venv --system-site-packages .venv
.venv/bin/python -m pip install -r requirements.txt
mkdir -p data
.venv/bin/python -c "from canteen_access import activate; activate('data/foodwaste.db')"
.venv/bin/python app.py
```

私下用终端的一次性初始化码在本机 8000 端口创建首个站点。已有成员不会重新生成码。测试后停止前台进程。切实机前分开模拟库和正式库，核对[接线](hardware.md)。从源码 config.yaml 取 poe_eth 的 url、source，填写本站串口路径及波特率，去掉模拟配置。包内默认仅监听回环，确需局域网访问时绑定受控网卡，限制访问。凭据、真实设备配置与数据库留在工位。

```sh
mkdir -p ~/.config/systemd/user
cp foodwaste.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now foodwaste
loginctl show-user "$USER" -p Linger
journalctl --user -u foodwaste -n 50
```

服务单进程独占设备。配置变更后在维护窗口运行 `systemctl --user restart foodwaste`。确需无人登录启动时由管理员核定 enable-linger。检查 df -h、温度、内存、失败请求和重启次数。小穗需要本机 18766 端口兼容服务，部署包未包含语言模型。
