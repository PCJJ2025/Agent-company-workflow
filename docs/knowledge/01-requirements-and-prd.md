# Requirements And PRD

## kb-req-template

- 标题: 需求受理标准模板
- 内容类型: 文档
- 知识类别: 需求与PRD
- 集成目标: none
- 治理类型: none
- 类型: template
- Owner: product_manager_business_owner
- 敏感级别: internal
- 更新时间: 2026-05-01
- Tags: requirements, template, prd

摘要:
需求单必须包含背景、目标、范围、验收标准、截止时间、依赖项。

正文:
所有需求在进入技术评审前，必须补齐背景、业务目标、影响范围、验收标准、截止时间、依赖系统、影响团队和业务 owner。字段缺失时，Agent 只能补问，不得直接分发开发任务。

## kb-prd-outline

- 标题: PRD 草稿结构规范
- 内容类型: 文档
- 知识类别: 需求与PRD
- 集成目标: none
- 治理类型: none
- 类型: guide
- Owner: product_manager_business_owner
- 敏感级别: internal
- 更新时间: 2026-05-03
- Tags: requirements, prd, documentation

摘要:
PRD 草稿至少包含业务背景、目标、范围、验收标准、风险与依赖。

正文:
PRD 输出分为背景、目标、范围、验收标准、风险、依赖、里程碑七段。涉及跨部门流程时，需要额外写清输入方、输出方、审批节点和人工接管条件。

## kb-story-breakdown

- 标题: 需求拆解与子任务规则
- 内容类型: 文档
- 知识类别: 需求与PRD
- 集成目标: none
- 治理类型: none
- 类型: playbook
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-05
- Tags: requirements, tracker, workflow

摘要:
跨部门需求至少拆分为评审、研发、测试三个子任务。

正文:
需求受理后默认创建技术评审、研发拆解和测试准备三个任务。涉及设计或运维时，额外补充设计评审和发布准备任务。子任务应绑定同一父需求，并保留统一截止时间。

## kb-acceptance-rules

- 标题: 验收标准写法规范
- 内容类型: 文档
- 知识类别: 需求与PRD
- 集成目标: none
- 治理类型: none
- 类型: guide
- Owner: qa
- 敏感级别: internal
- 更新时间: 2026-05-08
- Tags: requirements, qa, acceptance

摘要:
验收标准必须可验证、可量化、可观察。

正文:
验收标准不得写成“尽快上线”或“体验更好”这类模糊描述，应明确成功率、完成时间、覆盖范围或质量门槛。Agent 发现验收标准不可验证时，需要先补问再继续流程。

## kb-meeting-minutes

- 标题: 会议纪要转任务规范
- 内容类型: 文档
- 知识类别: 需求与PRD
- 集成目标: none
- 治理类型: none
- 类型: template
- Owner: project_manager
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: meeting, summary, tracker

摘要:
纪要整理必须抽取结论、负责人、截止时间和待确认事项。

正文:
会议纪要至少要抽取决策结论、后续任务、责任人、截止时间和未决问题。未确认事项要单独列出来，不能直接转成执行任务。
