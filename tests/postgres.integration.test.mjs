import test from "node:test";
import assert from "node:assert/strict";
import { createPlatform } from "../src/platform.mjs";
import { ROLES } from "../src/core/permissions.mjs";

const shouldRun = process.env.RUN_POSTGRES_INTEGRATION === "1";

test("postgres integration: end-to-end workflow data persists in database", { skip: !shouldRun }, async () => {
  const connectionString =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgres://agent_company:agent_company@127.0.0.1:54329/agent_company";

  const platform = createPlatform({
    persistence: {
      driver: "postgres",
      connectionString
    }
  });
  let secondPlatform = null;

  try {
    await platform.resetState();

    const requirementsResult = await platform.runWorkflow({
      workflowId: "requirements-intake",
      actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
      input: {
        title: "Postgres 集成测试需求",
        background: "验证真实数据库链路",
        objective: "确保工作流结果写入 Postgres",
        scope: "需求、任务、通知、审计、指标",
        acceptanceCriteria: "重建平台实例后仍可读取",
        deadline: "2026-06-30",
        dependencies: ["Postgres"],
        affectedTeams: ["产品", "研发", "测试"],
        projectName: "内部协同 Agent"
      }
    });

    assert.equal(requirementsResult.status, "ready_for_review");

    const summaryResult = await platform.runWorkflow({
      workflowId: "weekly-summary",
      actorRole: ROLES.PROJECT_MANAGER,
      input: {
        projectName: "内部协同 Agent",
        reportingWindow: "2026-W22"
      }
    });

    assert.equal(summaryResult.status, "summarized");

    secondPlatform = createPlatform({
      persistence: {
        driver: "postgres",
        connectionString
      }
    });

    const state = await secondPlatform.getState();
    const metrics = await secondPlatform.getMetrics();
    const auditTrail = await secondPlatform.getAuditTrail();

    assert.ok(state.tasks.some((task) => task.title.includes("Postgres 集成测试需求")));
    assert.ok(state.documents.some((doc) => doc.title.includes("Postgres 集成测试需求")));
    assert.ok(state.documents.some((doc) => doc.title.includes("内部协同 Agent 周报")));
    assert.ok(metrics.some((item) => item.workflowId === "requirements-intake"));
    assert.ok(auditTrail.length > 0);
  } finally {
    if (secondPlatform) {
      await secondPlatform.close();
    }
    await platform.close();
  }
});
