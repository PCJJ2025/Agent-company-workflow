# Agent-company Knowledge Base Exports

这个目录是当前知识库的 `Markdown 导出快照`，方便手工浏览和改稿。
每个知识条目都已同步展示 `内容类型`、`知识类别`、`集成目标` 和 `治理类型`，与 [data/knowledge-base.json](/Users/daidaixiaolaodi/AI/Agent-company/data/knowledge-base.json) 中的对应字段保持一致。

## 目录说明

- `01-requirements-and-prd.md`
  需求受理、PRD、拆解、验收标准
- `02-project-and-risk.md`
  项目协同、依赖、阻塞、周报、SLA
- `03-release-and-approval.md`
  发布门禁、回滚、审批矩阵、变更管理
- `04-security-and-compliance.md`
  权限边界、敏感数据、人工接管
- `05-integrations.md`
  项目协同中的 Jira、飞书接入规范
- `06-quality-and-testing.md`
  提测、代码评审、质量门禁
- `07-roles-and-governance.md`
  项目协同中的 RACI、文档版本治理
- `08-codebase-and-engineering-docs.md`
  README、接口定义、架构设计、模块说明、数据库、配置、部署、测试、核心代码片段

## 编辑建议

- 如果你想让系统运行时直接读取修改后的知识库，请优先改 [data/knowledge-base.json](/Users/daidaixiaolaodi/AI/Agent-company/data/knowledge-base.json)
- 这里的 Markdown 更适合人工浏览、讨论和改稿，也适合按 `内容类型` / `知识类别` / `集成目标` / `治理类型` 快速筛选知识条目
- 如果你后面希望把 Markdown 也做成运行时输入源，可以再补一个 Markdown loader
