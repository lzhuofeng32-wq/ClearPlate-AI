# 分支与评审

```mermaid
flowchart LR
  M[main 已验收基线] --> B[feature / fix / docs / ci]
  B --> P[PR 与自动测试]
  P --> R[同伴审查]
  R -->|修改| B
  R -->|通过| N[main 新提交]
  N --> Z[候选包与备用工位验收]
```

默认短分支直提 main。多个功能确需集成时由4号从 main 创建 develop，功能先合到 develop，再统一提 PR。每条分支对应一项交付，避免空分支。新增周报使用 feature/rice-review-statistics，已有模块修复才用 fix。排练从 rehearsal/rice-start 独立分支开始，禁止把排练代码合入 main。

提交示例为 `test: 增加移盘清除用例`、`fix: 拒绝失效采集请求`。描述关联任务、测试证据、部署影响及回滚点。使用 Refs 关联，工位验收后关单。先检查差异，再邀请非作者，修订推回原分支，复审通过后普通合并。禁止强推或改写共享历史。
