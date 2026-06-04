import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { loadProjectEnv } from "../src/core/load-env.mjs";
import { toErrorResponse } from "../src/core/errors.mjs";
import { loadKnowledgeRecords } from "../src/core/load-knowledge-records.mjs";
import { createPlatform } from "../src/platform.mjs";
import { ROLES } from "../src/core/permissions.mjs";

// 测试始终用 mock LLM：保持离线、确定性，避免读取 .env 里的真实模型配置去打网络请求。
process.env.LLM_DRIVER = "mock";

function createMemoryPlatform() {
  return createPlatform({
    persistence: {
      driver: "memory"
    }
  });
}

function createPlatformWithFakeIntegrations() {
  const requests = [];
  const fakeFetch = async (url, options = {}) => {
    const method = options.method || "GET";
    const body = options.body ? JSON.parse(options.body) : null;
    requests.push({
      url,
      method,
      body
    });

    if (String(url).includes("/rest/api/3/myself")) {
      return {
        ok: true,
        async json() {
          return {
            accountId: "acct-123",
            emailAddress: "jira-bot@company.example",
            displayName: "Jira Bot"
          };
        }
      };
    }

    if (String(url).includes("/rest/api/3/issue")) {
      if (method === "POST") {
        return {
          ok: true,
          async json() {
            return {
              id: "10001",
              key: "AGENT-101",
              self: "https://jira.example/rest/api/3/issue/10001"
            };
          }
        };
      }

      return {
        ok: true,
        async text() {
          return "";
        }
      };
    }

    if (String(url).includes("/rest/api/3/project")) {
      if (method === "POST") {
        return {
          ok: true,
          async json() {
            return {
              id: "10020",
              key: body.key,
              name: body.name,
              self: `https://jira.example/rest/api/3/project/${body.key}`
            };
          }
        };
      }

      if (method === "PUT" || method === "PATCH") {
        const projectKey = String(url).split("/").pop();
        return {
          ok: true,
          async json() {
            return {
              id: "10020",
              key: body.key || projectKey,
              name: body.name || "Updated Jira Project",
              self: `https://jira.example/rest/api/3/project/${body.key || projectKey}`
            };
          }
        };
      }
    }

    return {
      ok: true,
      async text() {
        return "";
      }
    };
  };

  return {
    requests,
    platform: createPlatform({
      persistence: {
        driver: "memory"
      },
      llm: {
        driver: "mock"
      },
      integrations: {
        trackerDriver: "jira-rest",
        notificationDriver: "feishu-webhook",
        fetchImpl: fakeFetch,
        jira: {
          baseUrl: "https://jira.example",
          email: "jira-bot@company.example",
          apiToken: "jira-token",
          projectKey: "AGENT"
        },
        feishu: {
          webhookUrl: "https://open.feishu.cn/webhook/mock"
        }
      }
    })
  };
}

function createTempSqlitePlatform() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "agent-company-"));
  const filename = path.join(directory, "agent-company.sqlite");
  return {
    directory,
    filename,
    platform: createPlatform({
      persistence: {
        driver: "sqlite",
        filename
      }
    })
  };
}

test("requirements workflow asks for clarification when fields are missing", async () => {
  const platform = createMemoryPlatform();
  const result = await platform.runWorkflow({
    workflowId: "requirements-intake",
    actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
    input: {
      title: "缺字段需求"
    }
  });

  assert.equal(result.status, "needs_clarification");
  assert.ok(result.artifacts.missingFields.includes("background"));
});

test("requirements workflow generates PRD and tasks when complete", async () => {
  const platform = createMemoryPlatform();
  const result = await platform.runWorkflow({
    workflowId: "requirements-intake",
    actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
    input: {
      title: "需求自动分发",
      background: "手动同步任务成本高",
      objective: "减少人工同步",
      scope: "需求登记、分发、提醒",
      acceptanceCriteria: "自动建单成功率 > 95%",
      deadline: "2026-06-20",
      dependencies: ["Jira"],
      affectedTeams: ["产品", "研发"],
      projectName: "需求编排测试项目",
      iterations: 2
    }
  });

  assert.equal(result.status, "ready_for_review");
  const tasks = result.artifacts.tasks;
  assert.ok(tasks.length >= 5);
  assert.match(result.artifacts.prdDraft.title, /PRD 草稿/);

  // Agent 规划的依赖图必须是有效拓扑：每个依赖都指向更早创建的任务（无前向/环引用）。
  const seen = new Set();
  for (const t of tasks) {
    for (const dep of t.dependsOn || []) {
      assert.ok(seen.has(dep), `依赖 ${dep} 应在该任务之前创建`);
    }
    seen.add(t.taskId);
  }
  // 评审在研发之前；发布是最后一步。
  const reviewIdx = tasks.findIndex((t) => /评审/.test(t.title));
  const devIdx = tasks.findIndex((t) => /研发/.test(t.title));
  assert.ok(reviewIdx >= 0 && devIdx >= 0 && reviewIdx < devIdx, "技术方案评审应在研发之前");
  assert.match(tasks[tasks.length - 1].title, /发布/);
});

test("release gate blocks when checklist is incomplete", async () => {
  const platform = createMemoryPlatform();
  const result = await platform.runWorkflow({
    workflowId: "release-gate",
    actorRole: ROLES.RELEASE_MANAGER,
    input: {
      releaseName: "v1.0",
      testPassed: true,
      monitoringReady: false,
      rollbackReady: true,
      approvalsComplete: false,
      changeWindowBooked: true
    }
  });

  assert.equal(result.status, "blocked");
  assert.ok(result.artifacts.missingChecks.includes("监控未就绪"));
});

test("jira-rest degrades gracefully when required jira config is incomplete", async () => {
  const platform = createPlatform({
    persistence: {
      driver: "memory"
    },
    integrations: {
      trackerDriver: "jira-rest",
      jira: {
        baseUrl: "https://your-domain.atlassian.net",
        email: "bot@example.com",
        apiToken: "your_jira_token",
        projectKey: ""
      }
    }
  });

  const result = await platform.runWorkflow({
    workflowId: "requirements-intake",
    actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
    input: {
      title: "Jira 配置降级测试",
      background: "验证 jira-rest 缺配置时的退化行为",
      objective: "不因占位配置导致外部请求失败",
      scope: "需求受理、任务拆解",
      acceptanceCriteria: "任务创建成功，Jira 同步返回配置未完成",
      deadline: "2026-06-20",
      dependencies: ["Jira"],
      affectedTeams: ["产品", "研发"],
      projectName: "内部协同 Agent"
    }
  });

  assert.equal(result.status, "ready_for_review");
  assert.equal(result.artifacts.tasks[0].integrations.jira.synced, false);
  assert.equal(result.artifacts.tasks[0].integrations.jira.driver, "jira-rest");
  assert.equal(result.artifacts.tasks[0].integrations.jira.reason, "Jira adapter configuration is incomplete");
  assert.deepEqual(result.artifacts.tasks[0].integrations.jira.missingFields, [
    "JIRA_BASE_URL",
    "JIRA_EMAIL",
    "JIRA_API_TOKEN"
  ]);
});

test("identity service issues tokens and revokes them on logout", async () => {
  const platform = createMemoryPlatform();
  const session = await platform.login({
    username: "pm_owner",
    password: "PmOwner#2026"
  });

  assert.equal(session.user.role, ROLES.PRODUCT_MANAGER_BUSINESS_OWNER);
  const auth = await platform.authenticateToken(session.token);
  assert.equal(auth.user.username, "pm_owner");

  await platform.logoutToken(session.token);

  await assert.rejects(
    () => platform.authenticateToken(session.token),
    (error) => error.code === "AUTH_INVALID_TOKEN"
  );
});

test("release approvals require a different authenticated release manager", async () => {
  const platform = createMemoryPlatform();
  const requesterSession = await platform.login({
    username: "release_alice",
    password: "Release#2026"
  });
  const approverSession = await platform.login({
    username: "release_carol",
    password: "Release3#2026"
  });

  const requester = (await platform.authenticateToken(requesterSession.token)).user;
  const approver = (await platform.authenticateToken(approverSession.token)).user;

  const result = await platform.runWorkflow({
    workflowId: "release-gate",
    actorRole: requester.role,
    actorUserId: requester.userId,
    actorUsername: requester.username,
    actorDisplayName: requester.displayName,
    input: {
      releaseName: "v1.1",
      testPassed: true,
      monitoringReady: true,
      rollbackReady: true,
      approvalsComplete: true,
      changeWindowBooked: true,
      manualApprovalConfirmed: true
    }
  });

  assert.equal(result.status, "manual_review_required");
  const approvalId = result.artifacts.approval.approvalId;

  await assert.rejects(
    () =>
      platform.approveApproval({
        actor: requester,
        approvalId,
        notes: "我自己批掉"
      }),
    (error) => error.code === "APPROVAL_SELF_REVIEW_FORBIDDEN"
  );

  const approved = await platform.approveApproval({
    actor: approver,
    approvalId,
    notes: "检查通过"
  });

  assert.equal(approved.status, "approved");
  assert.equal(approved.decidedByUserId, approver.userId);
});

test("employee cannot run release workflow", async () => {
  const platform = createMemoryPlatform();
  await assert.rejects(
    () =>
      platform.runWorkflow({
        workflowId: "release-gate",
        actorRole: ROLES.EMPLOYEE,
        input: {
          releaseName: "v1.0"
        }
      }),
    (error) => error.code === "PERMISSION_DENIED"
  );
});

test("weekly summary creates a report and metrics snapshot tracks executions", async () => {
  const platform = createMemoryPlatform();
  const result = await platform.runWorkflow({
    workflowId: "weekly-summary",
    actorRole: ROLES.PROJECT_MANAGER,
    input: {
      projectName: "内部协同 Agent",
      reportingWindow: "2026-W22"
    }
  });

  assert.equal(result.status, "summarized");
  const metrics = await platform.getMetrics();
  const workflowMetrics = metrics.find((item) => item.workflowId === "weekly-summary");
  assert.equal(workflowMetrics.runs, 1);
});

test("rag query returns grounded answer with citations", async () => {
  const platform = createMemoryPlatform();
  const result = await platform.queryKnowledge("发布审批和回滚检查有哪些要求", {
    tags: ["release"]
  });

  assert.match(result.answer, /发布前检查清单|知识库/);
  assert.ok(result.citations.length >= 1);
  assert.equal(result.matches[0].id, "kb-release-checklist");
});

test("loadProjectEnv reads .env style files from a target directory", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "agent-company-env-"));
  const envFile = path.join(directory, ".env");
  fs.writeFileSync(envFile, "AGENT_COMPANY_TEST_ENV=loaded_from_env_file\n", "utf8");
  delete process.env.AGENT_COMPANY_TEST_ENV;

  const loadedFiles = loadProjectEnv({
    rootDir: directory,
    force: true
  });

  assert.equal(loadedFiles[0], envFile);
  assert.equal(process.env.AGENT_COMPANY_TEST_ENV, "loaded_from_env_file");

  delete process.env.AGENT_COMPANY_TEST_ENV;
});

test("loadKnowledgeRecords prefers exported JSON knowledge base when present", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "agent-company-kb-"));
  const filename = path.join(directory, "knowledge-base.json");
  fs.writeFileSync(
    filename,
    JSON.stringify([
      {
        id: "kb-custom",
        title: "自定义知识",
        summary: "测试导出的 JSON 会被优先读取。",
        tags: ["custom"],
        body: "这是一条测试知识。",
        docType: "note",
        ownerRole: "project_manager",
        sensitivity: "internal",
        updatedAt: "2026-05-31"
      }
    ]),
    "utf8"
  );

  const records = loadKnowledgeRecords({ filename });
  assert.equal(records[0].id, "kb-custom");
  assert.equal(records[0].title, "自定义知识");
  assert.equal(records[0].contentType, "文档");
  assert.equal(records[0].integrationTarget, "none");
  assert.equal(records[0].governanceType, "none");
  assert.equal(records[0].knowledgeCategory, "通用知识");
});

test("jira and feishu adapters sync tasks and notifications when configured", async () => {
  const { platform, requests } = createPlatformWithFakeIntegrations();

  const result = await platform.runWorkflow({
    workflowId: "requirements-intake",
    actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
    input: {
      title: "外部系统同步验证",
      background: "验证 Jira 和飞书适配器",
      objective: "创建远程任务并发送远程通知",
      scope: "需求受理、建单、提醒",
      acceptanceCriteria: "本地记录包含外部同步元数据",
      deadline: "2026-06-20",
      dependencies: ["Jira", "飞书"],
      affectedTeams: ["产品", "研发"],
      projectName: "内部协同 Agent"
    }
  });

  assert.equal(result.status, "ready_for_review");
  assert.equal(result.artifacts.tasks[0].integrations.jira.issueKey, "AGENT-101");

  const state = await platform.getState();
  assert.equal(state.notifications[0].integrations.feishu.synced, true);
  assert.ok(requests.some((item) => item.url.includes("/rest/api/3/issue")));
  assert.ok(requests.some((item) => item.url.includes("open.feishu.cn/webhook/mock")));
});

test("jira project management creates and updates projects when configured", async () => {
  const { platform, requests } = createPlatformWithFakeIntegrations();
  const actor = {
    userId: "user-release-a",
    username: "release_alice",
    displayName: "王发布",
    role: ROLES.RELEASE_MANAGER
  };

  const created = await platform.createJiraProject({
    actor,
    payload: {
      key: "NEWP",
      name: "New Platform Project",
      description: "用于验证 Jira 项目创建",
      projectTypeKey: "business",
      projectTemplateKey: "com.atlassian.jira-core-project-templates:jira-core-simplified-process-control"
    }
  });

  assert.equal(created.synced, true);
  assert.equal(created.projectKey, "NEWP");
  assert.equal(created.leadAccountId, "acct-123");

  const createRequest = requests.find((item) => item.url.includes("/rest/api/3/project") && item.method === "POST");
  assert.equal(createRequest.body.leadAccountId, "acct-123");

  const updated = await platform.updateJiraProject({
    actor,
    projectIdOrKey: "NEWP",
    patch: {
      description: "更新后的说明",
      name: "New Platform Project Updated"
    }
  });

  assert.equal(updated.synced, true);
  assert.equal(updated.projectKey, "NEWP");
  assert.equal(updated.projectName, "New Platform Project Updated");
  assert.ok(
    requests.some(
      (item) =>
        item.url.includes("/rest/api/3/project/NEWP") &&
        (item.method === "PUT" || item.method === "PATCH")
    )
  );
});

test("invalid actor role fails schema validation", async () => {
  const platform = createMemoryPlatform();
  await assert.rejects(
    () =>
      platform.runWorkflow({
        workflowId: "weekly-summary",
        actorRole: "boss",
        input: {
          projectName: "内部协同 Agent"
        }
      }),
    (error) => error.code === "VALIDATION_ERROR"
  );
});

test("invalid workflow input shape fails schema validation", async () => {
  const platform = createMemoryPlatform();
  await assert.rejects(
    () =>
      platform.runWorkflow({
        workflowId: "release-gate",
        actorRole: ROLES.RELEASE_MANAGER,
        input: {
          releaseName: "v1.0",
          testPassed: "yes"
        }
      }),
    (error) =>
      error.code === "VALIDATION_ERROR" &&
      error.details.some((item) => item.path === "input.testPassed")
  );
});

test("unknown workflow returns not found error", async () => {
  const platform = createMemoryPlatform();
  await assert.rejects(
    () =>
      platform.runWorkflow({
        workflowId: "missing-workflow",
        actorRole: ROLES.PROJECT_MANAGER,
        input: {}
      }),
    (error) => error.code === "NOT_FOUND"
  );
});

test("error responses map to structured API payloads", () => {
  const response = toErrorResponse(
    Object.assign(new Error("boom"), {
      code: "INTERNAL_ERROR"
    })
  );
  assert.equal(response.statusCode, 500);
  assert.equal(response.body.error.code, "INTERNAL_ERROR");
});

test("sqlite persistence keeps created artifacts across platform instances", async () => {
  const first = createTempSqlitePlatform();

  await first.platform.runWorkflow({
    workflowId: "requirements-intake",
    actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
    input: {
      title: "持久化验证需求",
      background: "验证 SQLite 持久化",
      objective: "重启后任务仍在",
      scope: "任务、文档、通知",
      acceptanceCriteria: "二次启动仍能查到新数据",
      deadline: "2026-06-20",
      dependencies: ["SQLite"],
      affectedTeams: ["产品", "研发"],
      projectName: "内部协同 Agent"
    }
  });

  const secondPlatform = createPlatform({
    persistence: {
      driver: "sqlite",
      filename: first.filename
    }
  });

  const state = await secondPlatform.getState();
  assert.ok(state.tasks.some((task) => task.title.includes("持久化验证需求")));
  assert.ok(state.documents.some((doc) => doc.title.includes("持久化验证需求")));
  assert.ok((await secondPlatform.getAuditTrail()).length > 0);
});

test("postgres driver returns clear error when pg is unavailable", async (t) => {
  const require = createRequire(import.meta.url);
  try {
    require.resolve("pg");
    t.skip("pg package is installed in this environment");
    return;
  } catch {
    // Continue and verify the explicit driver error path.
  }

  const previous = process.env.NODE_PATH;
  process.env.NODE_PATH = "";
  try {
    assert.throws(
      () =>
        createPlatform({
          persistence: {
            driver: "postgres",
            connectionString: "postgres://user:password@localhost:5432/agent_company"
          }
        }),
      (error) => error.code === "POSTGRES_DRIVER_UNAVAILABLE"
    );
  } finally {
    process.env.NODE_PATH = previous;
  }
});

test("postgres config requires connection string", () => {
  const previousDatabaseUrl = process.env.DATABASE_URL;
  const previousPostgresUrl = process.env.POSTGRES_URL;
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;

  try {
    assert.throws(
      () =>
        createPlatform({
          persistence: {
            driver: "postgres"
          }
        }),
      (error) => error.code === "POSTGRES_CONNECTION_STRING_MISSING"
    );
  } finally {
    if (previousDatabaseUrl !== undefined) {
      process.env.DATABASE_URL = previousDatabaseUrl;
    }
    if (previousPostgresUrl !== undefined) {
      process.env.POSTGRES_URL = previousPostgresUrl;
    }
  }
});
