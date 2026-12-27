# 持续集成与交付

Station CI 对 PR、main、develop、ci 和 rehearsal 推送及手动触发运行。Ubuntu 安装 Python、Node 和开发依赖，检查受跟踪 Python、YAML 和页面脚本，执行 Ruff、pytest 和两项 Linux 设备模拟。失败时在首个红色步骤查看日志，下载 tests-提交号 中的 JUnit、覆盖率及控制台摘要。只读令牌，无设备凭据。

仅 main 推送全绿后执行 tools/package.py，按 HEAD 白名单打包，输出 station-提交号。包内使用模拟相机、模拟秤和回环地址，不含运行数据、训练集、维修服务或私钥。部署由1号手动验收。首次检查成功后，管理员在 Rulesets 中核对现有规则，再要求 station 通过、禁强推及删除。具备独立评审人后再启用至少一人批准。
