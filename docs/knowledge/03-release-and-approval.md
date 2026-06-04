# Release And Approval

## kb-release-checklist

- 标题: 发布前检查清单
- 内容类型: 文档
- 知识类别: 发布与审批
- 集成目标: none
- 治理类型: none
- 类型: checklist
- Owner: release_manager
- 敏感级别: internal
- 更新时间: 2026-05-18
- Tags: release, checklist, approval

摘要:
发布必须确认测试通过、监控就绪、回滚方案、审批完成和变更窗口。

正文:
高风险发布禁止自动放行。缺失审批、监控、回滚方案或测试结果时，必须阻止上线并通知发布负责人。变更窗口未确认时，不得进入发布步骤。

## kb-rollback-runbook

- 标题: 发布回滚 Runbook
- 内容类型: 文档
- 知识类别: 发布与审批
- 集成目标: none
- 治理类型: none
- 类型: runbook
- Owner: ops
- 敏感级别: internal
- 更新时间: 2026-05-19
- Tags: release, runbook, ops

摘要:
每次发布前都要有明确回滚触发条件和责任人。

正文:
回滚方案要说明回滚命令、影响范围、数据库兼容性和通知对象。Agent 发现 rollbackReady 为 false 时，必须阻断发布并生成补齐任务。

## kb-approval-matrix

- 标题: 高风险动作审批矩阵
- 内容类型: 文档
- 知识类别: 发布与审批
- 集成目标: none
- 治理类型: approval
- 类型: policy
- Owner: release_manager
- 敏感级别: internal
- 更新时间: 2026-05-20
- Tags: approval, security, release

摘要:
发布、删除、越权访问和敏感变更都需要双人审批或职责分离。

正文:
请求人不能审批自己的高风险动作。发布门禁需要另一位发布负责人批准，涉及删除和敏感数据导出时，需要系统管理员或对应 owner 二次确认。

## kb-change-management

- 标题: 变更管理策略
- 内容类型: 文档
- 知识类别: 发布与审批
- 集成目标: none
- 治理类型: none
- 类型: policy
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-27
- Tags: change, release, risk

摘要:
提测后变更默认高风险，需要重新评估排期和回归范围。

正文:
提测后新增字段、变更流程或新增外部依赖，都应标记为高风险变更。Agent 应创建变更记录、补充回归任务，并通知产品、研发、测试同步确认。
