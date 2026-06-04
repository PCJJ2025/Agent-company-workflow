function record({
  id,
  title,
  summary,
  tags,
  body,
  docType,
  ownerRole,
  sensitivity = "internal",
  updatedAt
}) {
  return {
    id,
    title,
    summary,
    tags,
    body,
    docType,
    ownerRole,
    sensitivity,
    updatedAt
  };
}

export const knowledgeRecords = [
  record({
    id: "kb-req-template",
    title: "需求受理标准模板",
    summary: "需求单必须包含背景、目标、范围、验收标准、截止时间、依赖项。",
    tags: ["requirements", "template", "prd"],
    docType: "template",
    ownerRole: "product_manager_business_owner",
    updatedAt: "2026-05-01",
    body: "所有需求在进入技术评审前，必须补齐背景、业务目标、影响范围、验收标准、截止时间、依赖系统、影响团队和业务 owner。字段缺失时，Agent 只能补问，不得直接分发开发任务。"
  }),
  record({
    id: "kb-prd-outline",
    title: "PRD 草稿结构规范",
    summary: "PRD 草稿至少包含业务背景、目标、范围、验收标准、风险与依赖。",
    tags: ["requirements", "prd", "documentation"],
    docType: "guide",
    ownerRole: "product_manager_business_owner",
    updatedAt: "2026-05-03",
    body: "PRD 输出分为背景、目标、范围、验收标准、风险、依赖、里程碑七段。涉及跨部门流程时，需要额外写清输入方、输出方、审批节点和人工接管条件。"
  }),
  record({
    id: "kb-story-breakdown",
    title: "需求拆解与子任务规则",
    summary: "跨部门需求至少拆分为评审、研发、测试三个子任务。",
    tags: ["requirements", "tracker", "workflow"],
    docType: "playbook",
    ownerRole: "project_manager",
    updatedAt: "2026-05-05",
    body: "需求受理后默认创建技术评审、研发拆解和测试准备三个任务。涉及设计或运维时，额外补充设计评审和发布准备任务。子任务应绑定同一父需求，并保留统一截止时间。"
  }),
  record({
    id: "kb-acceptance-rules",
    title: "验收标准写法规范",
    summary: "验收标准必须可验证、可量化、可观察。",
    tags: ["requirements", "qa", "acceptance"],
    docType: "guide",
    ownerRole: "qa",
    updatedAt: "2026-05-08",
    body: "验收标准不得写成“尽快上线”或“体验更好”这类模糊描述，应明确成功率、完成时间、覆盖范围或质量门槛。Agent 发现验收标准不可验证时，需要先补问再继续流程。"
  }),
  record({
    id: "kb-blocker-policy",
    title: "阻塞升级策略",
    summary: "接口未定、设计未冻结、环境异常、第三方依赖超时都要进入阻塞升级流程。",
    tags: ["blocker", "risk", "workflow"],
    docType: "policy",
    ownerRole: "project_manager",
    updatedAt: "2026-05-10",
    body: "阻塞超过 24 小时，或影响多个团队，或影响客户交付时，Agent 需要自动升级并同步项目经理与产品经理。接口未定归类为 api_definition_pending，设计未定归类为 design_not_finalized，环境异常归类为 environment_failure。"
  }),
  record({
    id: "kb-dependency-playbook",
    title: "跨团队依赖管理手册",
    summary: "跨团队依赖必须记录 owner、截止时间、风险等级和升级路径。",
    tags: ["project", "dependency", "risk"],
    docType: "playbook",
    ownerRole: "project_manager",
    updatedAt: "2026-05-12",
    body: "所有跨团队依赖都必须有责任人、承诺时间和回退方案。超过 SLA 未响应时，Agent 应先催办，再升级到依赖方主管或项目负责人。"
  }),
  record({
    id: "kb-summary-policy",
    title: "项目周报结构",
    summary: "周报应包含进展、风险、阻塞、待决策事项和下周计划。",
    tags: ["summary", "report", "project", "risk"],
    docType: "template",
    ownerRole: "project_manager",
    updatedAt: "2026-05-14",
    body: "进展汇总需要同时统计任务状态、延期数量、阻塞数量和需要管理层决策的事项。周报正文必须区分事实、风险和建议，不要把未确认信息写成结论。"
  }),
  record({
    id: "kb-risk-reporting",
    title: "风险周报口径",
    summary: "风险周报优先汇报阻塞、延期、客户影响和高风险变更。",
    tags: ["summary", "risk", "report"],
    docType: "guide",
    ownerRole: "project_manager",
    updatedAt: "2026-05-15",
    body: "对外部依赖、延期风险、客户投诉、高风险变更，应放在周报前半部分。若风险未定级，Agent 可以建议等级，但最终口径由项目经理确认。"
  }),
  record({
    id: "kb-release-checklist",
    title: "发布前检查清单",
    summary: "发布必须确认测试通过、监控就绪、回滚方案、审批完成和变更窗口。",
    tags: ["release", "checklist", "approval"],
    docType: "checklist",
    ownerRole: "release_manager",
    updatedAt: "2026-05-18",
    body: "高风险发布禁止自动放行。缺失审批、监控、回滚方案或测试结果时，必须阻止上线并通知发布负责人。变更窗口未确认时，不得进入发布步骤。"
  }),
  record({
    id: "kb-rollback-runbook",
    title: "发布回滚 Runbook",
    summary: "每次发布前都要有明确回滚触发条件和责任人。",
    tags: ["release", "runbook", "ops"],
    docType: "runbook",
    ownerRole: "ops",
    updatedAt: "2026-05-19",
    body: "回滚方案要说明回滚命令、影响范围、数据库兼容性和通知对象。Agent 发现 rollbackReady 为 false 时，必须阻断发布并生成补齐任务。"
  }),
  record({
    id: "kb-approval-matrix",
    title: "高风险动作审批矩阵",
    summary: "发布、删除、越权访问和敏感变更都需要双人审批或职责分离。",
    tags: ["approval", "security", "release"],
    docType: "policy",
    ownerRole: "release_manager",
    updatedAt: "2026-05-20",
    body: "请求人不能审批自己的高风险动作。发布门禁需要另一位发布负责人批准，涉及删除和敏感数据导出时，需要系统管理员或对应 owner 二次确认。"
  }),
  record({
    id: "kb-security-policy",
    title: "企业 Agent 权限边界",
    summary: "敏感操作必须二次确认，不得越权审批或读取敏感数据。",
    tags: ["security", "permissions", "compliance"],
    docType: "policy",
    ownerRole: "legal",
    sensitivity: "restricted",
    updatedAt: "2026-05-21",
    body: "审批、发布、删除、敏感数据访问属于高风险动作。Agent 可以生成建议，但最终动作必须保留可审计的人工确认。普通员工不得查看他部门敏感资料，也不得代替主管做审批。"
  }),
  record({
    id: "kb-sensitive-data",
    title: "敏感数据分级规范",
    summary: "薪资、合同、客户隐私、源代码和安全事件数据都属于敏感信息。",
    tags: ["security", "data", "compliance"],
    docType: "policy",
    ownerRole: "legal",
    sensitivity: "restricted",
    updatedAt: "2026-05-22",
    body: "L1 为普通协作数据，L2 为部门敏感，L3 为跨部门敏感，L4 为高风险敏感。Agent 返回结果时必须按调用方权限过滤，不能把 L4 信息写到普通群通知里。"
  }),
  record({
    id: "kb-jira-sync-standard",
    title: "Jira 建单同步规范",
    summary: "Jira 同步时必须写 project key、summary、责任角色和优先级。",
    tags: ["jira", "tracker", "integration"],
    docType: "guide",
    ownerRole: "engineer",
    updatedAt: "2026-05-23",
    body: "Agent 创建 Jira issue 时，最低要求包含 project key、summary、issue type、责任角色和优先级。同步失败时，应保留本地任务并记录审计事件，不能静默丢失。"
  }),
  record({
    id: "kb-feishu-notification",
    title: "飞书通知模板规范",
    summary: "飞书通知必须包含主题、接收人、原因和下一步动作。",
    tags: ["feishu", "notification", "integration"],
    docType: "template",
    ownerRole: "project_manager",
    updatedAt: "2026-05-24",
    body: "飞书通知正文要至少包含主题、当前状态、影响范围和下一步动作。高风险通知需要包含审批单号或任务链接，避免接收人无法追溯。"
  }),
  record({
    id: "kb-test-entry",
    title: "提测准入条件",
    summary: "提测前要确认需求文档、测试环境、接口说明和验收口径。",
    tags: ["qa", "testing", "checklist"],
    docType: "checklist",
    ownerRole: "qa",
    updatedAt: "2026-05-25",
    body: "测试准入条件包括：需求已冻结、测试环境可用、接口文档齐全、验收标准明确、相关变更说明已更新。缺任何一项，Agent 都应返回 blocked 或 needs_clarification。"
  }),
  record({
    id: "kb-code-review-sla",
    title: "代码评审 SLA",
    summary: "高优先级需求的代码评审应在 24 小时内完成首轮响应。",
    tags: ["engineering", "review", "sla"],
    docType: "policy",
    ownerRole: "backend_lead",
    updatedAt: "2026-05-25",
    body: "高优先级评审 24 小时内必须首轮响应，中优先级 48 小时内响应。超过时限，Agent 可以自动催办并同步技术负责人，但不能直接替代评审人批准。"
  }),
  record({
    id: "kb-raci-agent-project",
    title: "内部协同 Agent 项目 RACI",
    summary: "产品经理负责方案，项目经理负责推进，发布负责人负责上线批准。",
    tags: ["roles", "raci", "project"],
    docType: "matrix",
    ownerRole: "project_manager",
    updatedAt: "2026-05-26",
    body: "产品经理负责业务目标拆解和需求定义；项目经理负责排期、风险和跨部门协调；研发负责实现；测试负责质量门禁；发布负责人负责最终上线批准；法务和 HR 只在敏感场景介入。"
  }),
  record({
    id: "kb-change-management",
    title: "变更管理策略",
    summary: "提测后变更默认高风险，需要重新评估排期和回归范围。",
    tags: ["change", "release", "risk"],
    docType: "policy",
    ownerRole: "project_manager",
    updatedAt: "2026-05-27",
    body: "提测后新增字段、变更流程或新增外部依赖，都应标记为高风险变更。Agent 应创建变更记录、补充回归任务，并通知产品、研发、测试同步确认。"
  }),
  record({
    id: "kb-document-versioning",
    title: "文档版本治理规范",
    summary: "知识库和流程文档必须保留更新时间、owner 和版本来源。",
    tags: ["knowledge", "documentation", "governance"],
    docType: "policy",
    ownerRole: "product_manager_business_owner",
    updatedAt: "2026-05-28",
    body: "知识文档若版本冲突，Agent 不能自行猜测最新口径，必须提示版本冲突并要求 owner 确认。所有流程文档至少要记录 owner、更新时间和适用范围。"
  }),
  record({
    id: "kb-manual-handoff",
    title: "人工接管规则",
    summary: "涉及审批、争议、越权或高不确定性时必须转人工。",
    tags: ["workflow", "handoff", "security"],
    docType: "policy",
    ownerRole: "project_manager",
    updatedAt: "2026-05-28",
    body: "Agent 遇到部门利益冲突、优先级争议、越权请求、敏感数据请求或知识冲突时，应主动转人工，不得继续自动推进。"
  }),
  record({
    id: "kb-response-sla",
    title: "跨部门协作响应 SLA",
    summary: "高优先级阻塞 4 小时响应，普通协作 24 小时内响应。",
    tags: ["sla", "project", "workflow", "risk"],
    docType: "policy",
    ownerRole: "project_manager",
    updatedAt: "2026-05-29",
    body: "客户影响或发布风险类事项属于高优先级，4 小时内需要首次响应；普通协作事项 24 小时内首次响应。Agent 超时后先提醒，再升级。"
  }),
  record({
    id: "kb-meeting-minutes",
    title: "会议纪要转任务规范",
    summary: "纪要整理必须抽取结论、负责人、截止时间和待确认事项。",
    tags: ["meeting", "summary", "tracker"],
    docType: "template",
    ownerRole: "project_manager",
    updatedAt: "2026-05-30",
    body: "会议纪要至少要抽取决策结论、后续任务、责任人、截止时间和未决问题。未确认事项要单独列出来，不能直接转成执行任务。"
  })
];
