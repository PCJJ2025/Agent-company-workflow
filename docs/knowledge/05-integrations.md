# Integrations For Project Collaboration

## kb-jira-sync-standard

- 标题: Jira 建单同步规范
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: jira
- 治理类型: none
- 类型: guide
- Owner: engineer
- 敏感级别: internal
- 更新时间: 2026-05-23
- Tags: jira, tracker, integration

摘要:
Jira 同步时必须写 project key、summary、责任角色和优先级。

正文:
Agent 创建 Jira issue 时，最低要求包含 project key、summary、issue type、责任角色和优先级。同步失败时，应保留本地任务并记录审计事件，不能静默丢失。

## kb-feishu-notification

- 标题: 飞书通知模板规范
- 内容类型: 文档
- 知识类别: 项目协同
- 集成目标: feishu
- 治理类型: none
- 类型: template
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-24
- Tags: feishu, notification, integration

摘要:
飞书通知必须包含主题、接收人、原因和下一步动作。

正文:
飞书通知正文要至少包含主题、当前状态、影响范围和下一步动作。高风险通知需要包含审批单号或任务链接，避免接收人无法追溯。
