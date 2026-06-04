# Agent-company

一个 `workflow-first` 的企业内部协同 Agent 原型，覆盖：

- 需求协同：需求受理、PRD 草稿生成、任务分发
- 项目协同：阻塞升级、风险通知、周报汇总
- 发布治理：发布前门禁检查、人工审批保留
- 平台治理：权限控制、知识检索、审计日志、运行指标
- 身份认证：登录、会话、服务端角色派生
- LLM / RAG：可切换的文案生成、知识检索增强回答
- 外部适配器：Jira 任务同步、飞书 webhook 通知
- SQLite 持久化：任务、文档、通知、审批、审计日志、运行指标
- Postgres 适配器：支持通过真实数据库跑本地集成测试

## 设计原则

- `Workflow First, Agent Second`
- `高风险动作必须保留人工确认`
- `请求人不能审批自己的高风险动作`
- `所有动作可审计`
- `先做闭环场景，再抽象成平台能力`

## 目录

- [src/server.mjs](./src/server.mjs)：HTTP API 入口
- [src/platform.mjs](./src/platform.mjs)：平台装配
- [src/core](./src/core)：权限、工具层、知识库、审计、指标、工作流引擎
- [src/workflows](./src/workflows)：业务工作流
- [tests/platform.test.mjs](./tests/platform.test.mjs)：关键流程测试

## 运行

```bash
cd /Users/daidaixiaolaodi/AI/Agent-company
node src/server.mjs
```

默认端口 `3100`。

项目启动时会自动加载根目录下的 `.env`。通常做法是先把 [.env.example](/Users/daidaixiaolaodi/AI/Agent-company/.env.example) 复制成 `.env`，再填入本地配置。

## LLM / RAG 配置

默认使用内置 `mock` LLM，所有 demo 和测试都能直接跑。
项目内还带了一套 `synthetic enterprise knowledge base`，位置在 [src/sample-data/knowledge.mjs](/Users/daidaixiaolaodi/AI/Agent-company/src/sample-data/knowledge.mjs)。这套知识库适合你在拿不到真实公司资料时，先做 RAG 验证、流程联调和效果演示；真正上线前，再替换成实际企业文档。
我已经把它导出成了两种形式：

- 运行时默认读取: [data/knowledge-base.json](/Users/daidaixiaolaodi/AI/Agent-company/data/knowledge-base.json)
- 人工浏览和改稿: [docs/knowledge/README.md](/Users/daidaixiaolaodi/AI/Agent-company/docs/knowledge/README.md)

也就是说，你现在直接修改 `data/knowledge-base.json`，系统下次启动时就会优先加载这份 JSON。
知识条目现在拆成两层分类：

- `contentType`：文档 / 代码 / 系统数据
- `knowledgeCategory`：需求与PRD / 项目协同 / 发布与审批 / 安全与合规 / 质量与测试 / 工程与代码库 / 通用知识
- `integrationTarget`：jira / feishu / gitlab / oa / hr / none
- `governanceType`：raci / versioning / owner / approval / audit / none

如果要接真实模型，当前支持 `openai-compatible` 协议：

```bash
LLM_DRIVER=openai-compatible \
LLM_BASE_URL=https://your-llm-endpoint.example/v1 \
LLM_API_KEY=your_api_key \
LLM_MODEL=your_model_name \
node src/server.mjs
```

当前 LLM 会接到这些场景：

- 需求协同：PRD 草稿和推荐任务
- 阻塞升级：阻塞分类摘要和通知文案
- 周报生成：周报正文和 highlights
- RAG 回答：基于检索结果生成带引用的答案

## Jira / 飞书配置

代码在完全没有 Jira/飞书配置时仍会回落到 `noop`。当前项目模板里的 `.env.example` 和本地 `.env` 已预置 `TRACKER_DRIVER=jira-rest`，如果缺少 `JIRA_*` 必填项，会返回“配置未完成”的同步结果，而不是直接发请求到占位地址。

### Jira

```bash
TRACKER_DRIVER=jira-rest \
JIRA_BASE_URL=https://your-domain.atlassian.net \
JIRA_EMAIL=bot@example.com \
JIRA_API_TOKEN=your_jira_token \
JIRA_PROJECT_KEY=AGENT \
node src/server.mjs
```

创建任务和更新任务时，会把 Jira 同步结果写入任务对象的 `integrations.jira`。
如果只把 `TRACKER_DRIVER` 切到 `jira-rest`，但还没填完 `JIRA_BASE_URL / JIRA_EMAIL / JIRA_API_TOKEN / JIRA_PROJECT_KEY`，任务里会返回：

- `synced: false`
- `driver: "jira-rest"`
- `reason: "Jira adapter configuration is incomplete"`
- `missingFields: [...]`

另外新增了两个 Jira 项目管理接口：

- `POST /api/integrations/jira/projects`
- `PUT /api/integrations/jira/projects/:projectIdOrKey`

它们会直接调用 Jira Cloud 的项目创建和更新 API，并把操作写进审计日志。项目创建最少需要：

- `key`
- `name`
- `projectTypeKey`
- `projectTemplateKey`

如果请求体里没传 `leadAccountId`，适配器会先调用 Jira `myself` 接口，用当前 API token 对应账号的 `accountId` 作为项目负责人。

如果你不想手工登录、复制本地 token、再发 `curl`，项目里还带了一个自动化脚本：

```bash
npm run jira:project:create
npm run jira:project:update
```

它会：

- 自动读取 `.env` 里的 Jira 配置
- 直接创建本地平台实例
- 使用内置的 `project_manager / Project#2026` 账号登录本地平台
- 调用 Jira 项目创建或更新能力

默认读取的配置文件是：

- [data/jira-project.create.json](/Users/daidaixiaolaodi/AI/Agent-company/data/jira-project.create.json)
- [data/jira-project.update.json](/Users/daidaixiaolaodi/AI/Agent-company/data/jira-project.update.json)

也可以自己指定文件：

```bash
node scripts/jira-project.mjs create --file data/jira-project.create.json
node scripts/jira-project.mjs update --file data/jira-project.update.json
```

### 飞书

```bash
NOTIFICATION_DRIVER=feishu-webhook \
FEISHU_WEBHOOK_URL=https://open.feishu.cn/open-apis/bot/v2/hook/your-webhook \
node src/server.mjs
```

发送通知时，会把飞书同步结果写入通知对象的 `integrations.feishu`。

## Demo 账号

内置了几组测试账号，方便直接验证认证和审批链路：

- `pm_owner / PmOwner#2026`
- `project_manager / Project#2026`
- `engineer_a / Engineer#2026`
- `release_alice / Release#2026`
- `release_bob / Release2#2026`
- `employee_demo / Employee#2026`

## 持久化

默认使用 SQLite 文件持久化，数据库路径：

`/Users/daidaixiaolaodi/AI/Agent-company/data/agent-company.sqlite`

可通过环境变量切换：

```bash
PERSISTENCE_DRIVER=sqlite SQLITE_PATH=/absolute/path/to/agent-company.sqlite node src/server.mjs
```

如果只想跑临时 demo，不落库：

```bash
PERSISTENCE_DRIVER=memory node src/server.mjs
```

如果要切换到 Postgres：

```bash
PERSISTENCE_DRIVER=postgres DATABASE_URL=postgres://user:password@localhost:5432/agent_company node src/server.mjs
```

说明：

- Postgres 适配器已经接入平台层
- 运行前需要在项目里安装 `pg`

## 本地 Postgres 一键链路

1. 安装依赖

```bash
cd /Users/daidaixiaolaodi/AI/Agent-company
npm install
```

2. 启动本地 Postgres

```bash
npm run db:up
```

3. 执行迁移

```bash
npm run db:migrate
```

4. 跑真实 Postgres 集成测试

```bash
npm run test:postgres
```

5. 用 Postgres 启动服务

```bash
PERSISTENCE_DRIVER=postgres DATABASE_URL=postgres://agent_company:agent_company@127.0.0.1:54329/agent_company node src/server.mjs
```

6. 查看数据库日志或停止容器

```bash
npm run db:logs
npm run db:down
```

默认的 Docker Compose 配置在 [docker-compose.yml](/Users/daidaixiaolaodi/AI/Agent-company/docker-compose.yml)，默认连接串是：

```text
postgres://agent_company:agent_company@127.0.0.1:54329/agent_company
```

迁移 SQL 在 [migrations/postgres/0001_initial_schema.sql](/Users/daidaixiaolaodi/AI/Agent-company/migrations/postgres/0001_initial_schema.sql)，迁移脚本在 [scripts/migrate-postgres.mjs](/Users/daidaixiaolaodi/AI/Agent-company/scripts/migrate-postgres.mjs)。

## API

### `GET /health`

健康检查。

### `POST /api/auth/login`

登录并获取 Bearer token。

请求体：

```json
{
  "username": "pm_owner",
  "password": "PmOwner#2026"
}
```

### `GET /api/auth/me`

查看当前登录用户和会话信息。

### `POST /api/auth/logout`

注销当前登录会话。

### `GET /api/workflows`

查看已注册工作流。

### `POST /api/integrations/jira/projects`

创建 Jira 项目。需要有本系统的 Jira 项目管理权限，以及 Jira 侧的全局管理权限。

请求体示例：

```json
{
  "key": "NEWP",
  "name": "New Platform Project",
  "description": "用于验证 Jira 项目创建",
  "projectTypeKey": "business",
  "projectTemplateKey": "com.atlassian.jira-core-project-templates:jira-core-simplified-process-control"
}
```

### `PUT /api/integrations/jira/projects/:projectIdOrKey`

更新 Jira 项目。请求体只传要修改的字段即可。

请求体示例：

```json
{
  "name": "New Platform Project Updated",
  "description": "更新后的说明"
}
```

### `GET /api/knowledge?q=发布检查`

查询内部知识库。

### `POST /api/rag/query`

带检索增强的知识问答，会返回：

- `answer`
- `citations`
- `matches`

请求体示例：

```json
{
  "query": "发布审批和回滚检查有哪些要求",
  "tags": ["release"],
  "limit": 3
}
```

### `GET /api/audit`

查看审计日志。

### `GET /api/metrics`

查看运行指标。

### `GET /api/state`

查看当前持久化状态，包括任务、文档、通知、审批。启用 Jira / 飞书后，也能在这里看到 `integrations` 字段。

### `POST /api/run`

运行工作流。调用方身份和角色从 Bearer token 派生，不能再通过请求体伪造 `actorRole`。

先登录：

```bash
curl -X POST http://127.0.0.1:3100/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "pm_owner",
    "password": "PmOwner#2026"
  }'
```

然后把返回的 token 放到 `Authorization: Bearer ...` 里。

#### 示例 1：需求协同

```json
{
  "workflowId": "requirements-intake",
  "input": {
    "title": "跨部门需求流转自动化",
    "background": "多个部门协作时信息丢失严重",
    "objective": "缩短需求流转时长 30%",
    "scope": "需求受理、任务拆解、评审提醒",
    "acceptanceCriteria": "需求单完整率 > 95%，任务自动创建成功率 > 98%",
    "deadline": "2026-06-30",
    "dependencies": ["Jira", "飞书"],
    "affectedTeams": ["产品", "研发", "测试"],
    "projectName": "内部协同 Agent"
  }
}
```

#### 示例 2：阻塞升级

```json
{
  "workflowId": "blocker-escalation",
  "input": {
    "title": "接口定义未完成导致开发阻塞",
    "description": "订单导出接口字段还未冻结，接口协议没有最终版本。",
    "projectName": "内部协同 Agent",
    "currentOwnerRole": "backend_lead",
    "blockerAgeHours": 28,
    "customerImpact": "medium",
    "relatedTaskId": "task-2"
  }
}
```

#### 示例 3：发布门禁

```json
{
  "workflowId": "release-gate",
  "input": {
    "releaseName": "协同 Agent v1.0",
    "projectName": "内部协同 Agent",
    "testPassed": true,
    "monitoringReady": true,
    "rollbackReady": true,
    "approvalsComplete": true,
    "changeWindowBooked": true
  }
}
```

### `GET /api/approvals`

查看当前用户可见的审批单。支持 `status` 和 `itemType` 查询参数。

### `GET /api/approvals/:approvalId`

查看单条审批。

### `POST /api/approvals/:approvalId/approve`

由另一位符合角色要求的审批人批准审批单。

### `POST /api/approvals/:approvalId/reject`

由审批人驳回审批单。

## 测试

```bash
cd /Users/daidaixiaolaodi/AI/Agent-company
npm test
```

## API 错误格式

接口在请求不合法、权限不足、资源不存在时，会返回结构化错误：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "path": "input.testPassed",
        "message": "must be a boolean"
      }
    ]
  }
}
```

当前已定义的主要错误码：

- `BAD_REQUEST`
- `VALIDATION_ERROR`
- `AUTH_REQUIRED`
- `AUTH_INVALID_CREDENTIALS`
- `AUTH_INVALID_TOKEN`
- `PERMISSION_DENIED`
- `APPROVAL_SELF_REVIEW_FORBIDDEN`
- `APPROVAL_ROLE_MISMATCH`
- `NOT_FOUND`
- `INTERNAL_ERROR`
