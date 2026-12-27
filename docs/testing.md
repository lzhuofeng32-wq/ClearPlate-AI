# 测试与验收

在仓库根目录安装 requirements-dev.txt，使用 Python 3.12 和 Node 22 或兼容版本。

```sh
python tools/check.py
python -m ruff check --select E9,F
python -m ruff format --check tools tests/test_devices.py tests/test_workflow.py
python -m pytest -q --tb=short --cov=app --cov=devices --cov=canteen_access --cov=poe_station --cov=onnx_detector --cov-report=term --cov-report=xml:reports/coverage.xml --junitxml=reports/tests.xml
```

覆盖率限定 app、devices、canteen_access、poe_station、onnx_detector。test_workflow 使用独立数据库，创建临时站点，断言未登录、查看员、未稳定、重复提交、标注图、整盘净重、当日合计、CSV 公式转义、去皮。test_devices 验证超时和异常值、锁重移盘及真实 ONNX 空图推理。空图测试不评估精度。

Linux 增跑 `PYTHONPATH=. python tests/check_poe.py` 与 `PYTHONPATH=. python tests/check_serial.py`，使用回环 HTTP 和伪终端。实机还需验证换盘、掉电、重连、标定及温升。周报规则在独立排练分支验算，不计入主线覆盖率。
