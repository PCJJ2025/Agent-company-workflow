# Codebase And Engineering Docs

## kb-platform-readme

- 标题: Agent-company 平台 README 摘要
- 内容类型: 文档
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: readme
- Owner: product_manager_business_owner
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: readme, platform, overview, codebase

摘要:
说明平台目标、核心工作流、认证、RAG、审批和外部适配器的整体能力。

正文:
Agent-company 是一个 workflow-first 的企业内部协同 Agent 原型，覆盖需求协同、阻塞升级、发布门禁、项目周报、身份认证、审批流、RAG、Jira/飞书适配器。对于代码和平台相关问答，优先引用 README 中描述的能力边界和运行方式，再结合模块说明与接口定义回答。

## kb-api-contracts

- 标题: 内部平台接口定义规范
- 内容类型: 代码
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: schema
- Owner: engineer
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: api, schema, openapi, proto, graphql, integration

摘要:
HTTP API、OpenAPI、proto、GraphQL schema 都属于接口契约知识源，应优先作为 RAG 的一等技术文档。

正文:
接口定义文档至少要包含路径或服务名、请求参数、响应结构、错误码和 owner。对于 Agent-company，/api/auth/login、/api/run、/api/rag/query、/api/approvals 等接口都属于平台契约。若后续接入 OpenAPI、proto 或 GraphQL schema，RAG 应优先检索契约文档而不是猜测实现细节。

## kb-architecture-overview

- 标题: 平台架构设计总览
- 内容类型: 文档
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: design
- Owner: backend_lead
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: architecture, design, platform, workflow

摘要:
架构由工作流引擎、身份认证、审批服务、知识库、LLM、工具层和持久化层组成。

正文:
平台核心分层包括：HTTP API 层、WorkflowEngine、IdentityService、ApprovalService、KnowledgeBase、LlmService、EnterpriseToolbox、持久化存储与外部适配器。Workflow First，Agent Second 仍是主原则；LLM 只负责生成和总结，审批、权限、状态流转必须由工程层控制。

## kb-module-map

- 标题: 代码模块职责说明
- 内容类型: 代码
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: module
- Owner: backend_lead
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: module, codebase, ownership, engineering

摘要:
src/core、src/workflows、src/sample-data、tests 等目录各自承担不同职责。

正文:
src/core 负责权限、认证、审批、知识库、LLM、持久化和工具层；src/workflows 负责需求协同、阻塞升级、发布门禁和周报等业务流程；src/sample-data 提供知识库和种子数据；tests 覆盖平台与集成测试。RAG 回答代码归属问题时，优先基于模块职责而不是单个文件名做泛化。

## kb-database-schema

- 标题: 数据库表结构说明
- 内容类型: 系统数据
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: database
- Owner: engineer
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: database, schema, sqlite, postgres, persistence

摘要:
任务、文档、通知、审批、审计、运行指标、用户和会话构成当前平台核心数据结构。

正文:
当前持久化表主要包括 tasks、documents、notifications、approvals、audit_events、workflow_runs、users、sessions。审批表负责记录审批单状态和角色信息；用户与会话表支撑身份认证；workflow_runs 用于统计成功率、失败率和平均耗时。回答数据结构问题时，应优先引用表职责，而不是推测字段来源。

## kb-config-reference

- 标题: 环境配置项说明
- 内容类型: 文档
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: config
- Owner: ops
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: config, env, deployment, operations

摘要:
HOST、PORT、PERSISTENCE_DRIVER、LLM、Jira、飞书等环境变量决定平台运行方式。

正文:
配置项说明优先来源于 .env.example。PERSISTENCE_DRIVER 决定使用 memory、sqlite 或 postgres；LLM_DRIVER 控制 mock 或 openai-compatible；TRACKER_DRIVER 和 NOTIFICATION_DRIVER 决定是否启用 Jira/飞书适配器；KNOWLEDGE_BASE_JSON 可覆盖默认知识库 JSON。RAG 回答部署和环境配置问题时，应优先引用环境变量说明。

## kb-deployment-scripts

- 标题: 部署与运维脚本说明
- 内容类型: 文档
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: runbook
- Owner: ops
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: deployment, scripts, docker, operations, runbook

摘要:
docker-compose、db:migrate、db:up、db:down、db:logs 等脚本属于部署知识源。

正文:
部署脚本说明应包含脚本名称、用途、依赖环境和失败回退方式。当前项目通过 docker-compose.yml 启本地 Postgres，通过 scripts/migrate-postgres.mjs 执行迁移，通过 npm run db:up、db:migrate、db:down、db:logs 管理数据库生命周期。Agent 在回答部署问题时，应优先给出脚本路径和作用。

## kb-testing-standards

- 标题: 测试规范与覆盖范围说明
- 内容类型: 文档
- 知识类别: 质量与测试
- 集成目标: none
- 治理类型: none
- 类型: guide
- Owner: qa
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: testing, qa, quality, coverage

摘要:
测试应覆盖工作流、认证、审批、RAG、适配器和持久化关键路径。

正文:
当前测试重点包括：需求补问、PRD 生成、发布阻断、身份认证、审批职责分离、RAG 引用、Jira/飞书适配器、SQLite/Postgres 配置和持久化。代码改动后优先运行 npm test，确认平台测试通过。新增工作流时，至少补充正常流、边界流和权限流三类用例。

## kb-core-code-snippets

- 标题: 高价值核心代码片段说明
- 内容类型: 代码
- 知识类别: 工程与代码库
- 集成目标: none
- 治理类型: none
- 类型: snippet
- Owner: backend_lead
- 敏感级别: internal
- 更新时间: 2026-05-30
- Tags: code, snippet, engineering, implementation

摘要:
带清晰注释或强语义的核心代码片段可作为 RAG 的补充技术知识源。

正文:
适合进入 RAG 的代码片段包括：WorkflowEngine 的上下文装配逻辑、IdentityService 的 token 鉴权、ApprovalService 的审批职责分离、KnowledgeBase 的检索与引用生成、EnterpriseToolbox 的 Jira/飞书同步逻辑。代码片段应附路径、职责说明和边界条件，避免只暴露孤立实现。RAG 在回答实现问题时，应优先返回带职责解释的片段摘要，而不是整段源码。
