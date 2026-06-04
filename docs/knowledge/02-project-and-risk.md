# Project Collaboration

## kb-blocker-policy

- 标题: 阻塞升级策略
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: none
- 治理类型: none
- 类型: policy
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-10
- Tags: blocker, risk, workflow

摘要:
接口未定、设计未冻结、环境异常、第三方依赖超时都要进入阻塞升级流程。

正文:
阻塞超过 24 小时，或影响多个团队，或影响客户交付时，Agent 需要自动升级并同步项目经理与产品经理。接口未定归类为 api_definition_pending，设计未定归类为 design_not_finalized，环境异常归类为 environment_failure。

## kb-dependency-playbook

- 标题: 跨团队依赖管理手册
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: none
- 治理类型: none
- 类型: playbook
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-12
- Tags: project, dependency, risk

摘要:
跨团队依赖必须记录 owner、截止时间、风险等级和升级路径。

正文:
所有跨团队依赖都必须有责任人、承诺时间和回退方案。超过 SLA 未响应时，Agent 应先催办，再升级到依赖方主管或项目负责人。

## kb-summary-policy

- 标题: 项目周报结构
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: none
- 治理类型: none
- 类型: template
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-14
- Tags: summary, report, project, risk, risk

摘要:
周报应包含进展、风险、阻塞、待决策事项和下周计划。

正文:
进展汇总需要同时统计任务状态、延期数量、阻塞数量和需要管理层决策的事项。周报正文必须区分事实、风险和建议，不要把未确认信息写成结论。

## kb-risk-reporting

- 标题: 风险周报口径
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: none
- 治理类型: none
- 类型: guide
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-15
- Tags: summary, risk, report

摘要:
风险周报优先汇报阻塞、延期、客户影响和高风险变更。

正文:
对外部依赖、延期风险、客户投诉、高风险变更，应放在周报前半部分。若风险未定级，Agent 可以建议等级，但最终口径由项目经理确认。

## kb-response-sla

- 标题: 跨部门协作响应 SLA
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: none
- 治理类型: none
- 类型: policy
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-29
- Tags: sla, project, workflow, risk, risk

摘要:
高优先级阻塞 4 小时响应，普通协作 24 小时内响应。

正文:
客户影响或发布风险类事项属于高优先级，4 小时内需要首次响应；普通协作事项 24 小时内首次响应。Agent 超时后先提醒，再升级。
