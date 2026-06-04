# Security And Compliance

## kb-security-policy

- 标题: 企业 Agent 权限边界
- 内容类型: 文档
- 知识类别: 安全与合规
- 集成目标: none
- 治理类型: audit
- 类型: policy
- Owner: legal
- 敏感级别: restricted
- 更新时间: 2026-05-21
- Tags: security, permissions, compliance

摘要:
敏感操作必须二次确认，不得越权审批或读取敏感数据。

正文:
审批、发布、删除、敏感数据访问属于高风险动作。Agent 可以生成建议，但最终动作必须保留可审计的人工确认。普通员工不得查看他部门敏感资料，也不得代替主管做审批。

## kb-sensitive-data

- 标题: 敏感数据分级规范
- 内容类型: 系统数据
- 知识类别: 安全与合规
- 集成目标: none
- 治理类型: none
- 类型: policy
- Owner: legal
- 敏感级别: restricted
- 更新时间: 2026-05-22
- Tags: security, data, compliance

摘要:
薪资、合同、客户隐私、源代码和安全事件数据都属于敏感信息。

正文:
L1 为普通协作数据，L2 为部门敏感，L3 为跨部门敏感，L4 为高风险敏感。Agent 返回结果时必须按调用方权限过滤，不能把 L4 信息写到普通群通知里。

## kb-manual-handoff

- 标题: 人工接管规则
- 内容类型: 文档
- 知识类别: 安全与合规
- 集成目标: none
- 治理类型: none
- 类型: policy
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-28
- Tags: workflow, handoff, security

摘要:
涉及审批、争议、越权或高不确定性时必须转人工。

正文:
Agent 遇到部门利益冲突、优先级争议、越权请求、敏感数据请求或知识冲突时，应主动转人工，不得继续自动推进。
