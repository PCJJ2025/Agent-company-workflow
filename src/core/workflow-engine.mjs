import { AppError, NotFoundError } from "./errors.mjs";
import { assertPermission, PermissionError } from "./permissions.mjs";
import { ROLES } from "./permissions.mjs";
import { validateSchema } from "./schema.mjs";
import { createId, nowIso } from "./utils.mjs";

const runRequestSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    workflowId: { type: "string", required: true, minLength: 1 },
    actorRole: {
      type: "string",
      required: true,
      enum: Object.values(ROLES)
    },
    actorUserId: { type: "string", minLength: 1 },
    actorUsername: { type: "string", minLength: 1 },
    actorDisplayName: { type: "string", minLength: 1 },
    actorGroupId: { type: "string", minLength: 1 },
    actorGroupName: { type: "string", minLength: 1 },
    input: { type: "object", required: true },
    metadata: { type: "object" }
  }
};

export class WorkflowEngine {
  constructor({ workflows, toolbox, knowledgeBase, auditLog, metrics, llm }) {
    this.workflows = new Map(workflows.map((workflow) => [workflow.id, workflow]));
    this.toolbox = toolbox;
    this.knowledgeBase = knowledgeBase;
    this.auditLog = auditLog;
    this.metrics = metrics;
    this.llm = llm;
  }

  listWorkflows() {
    return Array.from(this.workflows.values()).map((workflow) => ({
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      permission: workflow.permission
    }));
  }

  async run(payload = {}) {
    validateSchema(payload, runRequestSchema, "request");

    const { workflowId, actorRole, actorUserId, actorUsername, actorDisplayName, actorGroupId, actorGroupName, input = {}, metadata = {} } = payload;
    const workflow = this.workflows.get(workflowId);
    if (!workflow) {
      throw new NotFoundError(`Unknown workflow: ${workflowId}`, { workflowId });
    }

    const requestId = createId("run");
    const startedAt = Date.now();
    const estimatedCostUnits = Number((JSON.stringify(input).length / 40).toFixed(2));

    await this.auditLog.record({
      type: "workflow.requested",
      requestId,
      workflowId,
      actorRole,
      actorUserId,
      actorUsername,
      actorDisplayName,
      metadata,
      receivedAt: nowIso()
    });

    const ctx = {
      requestId,
      workflowId,
      actorRole,
      actorUserId,
      actorUsername,
      actorDisplayName,
      actorGroupId: actorGroupId || null,
      actorGroupName: actorGroupName || null,
      input,
      metadata,
      knowledgeBase: this.knowledgeBase,
      llm: this.llm,
      tools: this.toolbox,
      record: async (event) =>
        await this.auditLog.record({
          requestId,
          workflowId,
          actorRole,
          actorUserId,
          actorUsername,
          actorDisplayName,
          ...event
        }),
      requirePermission: (permission) => assertPermission(actorRole, permission),
      now: nowIso
    };

    try {
      ctx.requirePermission(workflow.permission);
      if (workflow.inputSchema) {
        validateSchema(input, workflow.inputSchema, "input");
      }
      const result = await workflow.run(ctx);
      const durationMs = Date.now() - startedAt;

      await this.metrics.recordRun({
        workflowId,
        status: result.status,
        durationMs,
        estimatedCostUnits
      });

      await this.auditLog.record({
        type: "workflow.completed",
        requestId,
        workflowId,
        actorRole,
        actorUserId,
        status: result.status,
        durationMs
      });

      return {
        requestId,
        workflowId,
        actorRole,
        durationMs,
        estimatedCostUnits,
        ...result
      };
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      const normalizedError =
        error instanceof AppError
          ? error
          : new AppError("Workflow execution failed", {
              code: "WORKFLOW_EXECUTION_FAILED",
              statusCode: 500,
              details: { workflowId }
            });
      const status =
        normalizedError.code === "VALIDATION_ERROR"
          ? "invalid"
          : normalizedError instanceof PermissionError
            ? "denied"
            : "failed";

      await this.metrics.recordRun({
        workflowId,
        status,
        durationMs,
        estimatedCostUnits
      });

      await this.auditLog.record({
        type: "workflow.failed",
        requestId,
        workflowId,
        actorRole,
        actorUserId,
        status,
        error: normalizedError.message,
        errorCode: normalizedError.code,
        durationMs
      });

      throw normalizedError;
    }
  }
}
