# 候选版本与回退

1. 核对 VERSION、CHANGELOG、PR 和 main 的成功检查，下载同一提交的 station 和 tests。用 sha256sum 或 Get-FileHash 对照 .sha256，解压后核对 COMMIT。标记 v 加语义化版本，预发布勾选 Pre-release，附 ZIP、校验值与验证范围。
2. 维护窗口内在原站运行 `.venv/bin/python backup.py ../station-before.tar.gz`。该脚本按默认 data 读取 SQLite、标注图、配置与 models。非默认 FOOD_DATA 需另做对应快照。另存应用目录、leftover.onnx、服务文件及本地环境。备份不得公开。
3. 在新目录解包可信快照，执行 `sqlite3 data/foodwaste.db 'PRAGMA integrity_check;'`，核对每条 image_path、站点、记录数和图片。先按部署文档在备用工位验收登录、预览、去皮、拍摄、保存、重复提交与导出。
4. 异常时暂停写入，保留新增数据，停止服务，切回上一套程序、环境、数据库和配置，启动后复测。迁移后的新增记录先对账再恢复。用 revert PR 撤回代码，保留原标签。将工位、提交号、结果和遗留问题记回任务。
