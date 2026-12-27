# 开发与接口

克隆源码，在 VS Code 选择独立虚拟环境。使用 `python tools/simulate.py`，本地数据留在 data/simulation。首次初始化码有效 30 分钟。停止后重启沿用已有账号。避免用多个 worker 共享设备。

|请求|输入及返回|
|---|---|
|GET /api/session|查看初始化与登录状态|
|POST /api/setup、/api/login|首次使用 code、name、canteen、password，后续使用名称和密码|
|GET /api/health、/api/weight、/api/camera.jpg|设备、稳定性与 JPEG|
|POST /api/weight/tare|空盘稳定后清零|
|POST /api/infer、/api/infer/upload|相机或 image 表单，返回 inference_id、detections、image_path|
|POST /api/records|JSON 含 inference_id 和可选 note，失效返回 404，未稳定或上传来源返回 409|
|GET /api/records、/api/summary/today、/api/records/export|分页列表、当日分类合计、带 BOM 的 CSV|
|POST /api/labels/{uid}/suggest、GET /api/labels/export|辅助轮廓与标注导出|
|POST /api/xiaosui|question，按需提供 history、context|

登录后沿用会话 Cookie，在同源写请求发送 `X-Food-App: 1`。查看员无权导出记录或控制采集设备，非主站点不能控制本机相机。不要在 Issue 中粘贴请求凭据。
