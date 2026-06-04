# Quality And Testing

## kb-test-entry

- 标题: 提测准入条件
- 内容类型: 文档
- 知识类别: 质量与测试
- 集成目标: none
- 治理类型: none
- 类型: checklist
- Owner: qa
- 敏感级别: internal
- 更新时间: 2026-05-25
- Tags: qa, testing, checklist

摘要:
提测前要确认需求文档、测试环境、接口说明和验收口径。

正文:
测试准入条件包括：需求已冻结、测试环境可用、接口文档齐全、验收标准明确、相关变更说明已更新。缺任何一项，Agent 都应返回 blocked 或 needs_clarification。

## kb-code-review-sla

- 标题: 代码评审 SLA
- 内容类型: 文档
- 知识类别: 质量与测试
- 集成目标: none
- 治理类型: none
- 类型: policy
- Owner: backend_lead
- 敏感级别: internal
- 更新时间: 2026-05-25
- Tags: engineering, review, sla

摘要:
高优先级需求的代码评审应在 24 小时内完成首轮响应。

正文:
高优先级评审 24 小时内必须首轮响应，中优先级 48 小时内响应。超过时限，Agent 可以自动催办并同步技术负责人，但不能直接替代评审人批准。
