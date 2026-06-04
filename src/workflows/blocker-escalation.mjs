import { PERMISSIONS } from "../core/permissions.mjs";
import { blockerEscalationInputSchema } from "../core/workflow-schemas.mjs";
import { textPresent } from "../core/utils.mjs";

function classifyBlocker(description) {
  const content = String(description || "").toLowerCase();
  if (content.includes("接口") || content.includes("协议")) {
    return "api_definition_pending";
  }
  if (content.includes("设计")) {
    return "design_not_finalized";
  }
  if (content.includes("环境")) {
    return "environment_failure";
  }
  if (content.includes("第三方") || content.includes("供应商")) {
    return "external_dependency";
  }
  return "general_blocker";
}

function riskLevel({ blockerAgeHours, customerImpact }) {
  if (blockerAgeHours >= 24 || customerImpact === "high") {
    return "high";
  }
  if (blockerAgeHours >= 8 || customerImpact === "medium") {
    return "medium";
  }
  return "low";
}

export const blockerEscalationWorkflow = {
  id: "blocker-escalation",
  name: "阻塞升级 Agent",
  description: "识别阻塞类型、评估风险并同步跨部门处理人。",
  permission: PERMISSIONS.WORKFLOW_BLOCKER_RUN,
  inputSchema: blockerEscalationInputSchema,
  async run(ctx) {
    const { input, tools, knowledgeBase, llm, actorGroupId, actorGroupName, record } = ctx;

    if (!textPresent(input.title) || !textPresent(input.description)) {
      return {
        status: "needs_clarification",
        summary: "阻塞信息不足，需要补充标题或详细描述。",
        actions: [
          { type: "clarification", field: "title", question: "请补充阻塞标题。" },
          { type: "clarification", field: "description", question: "请补充阻塞详细描述。" }
        ],
        artifacts: {}
      };
    }

    const knowledgeHits = knowledgeBase.search("阻塞 升级 接口 设计 风险", { tags: ["blocker"] });
    const analysis = await llm.analyzeBlocker({
      input,
      knowledgeHits
    });
    const category = analysis.category || classifyBlocker(input.description);
    const severity = analysis.severity || riskLevel(input);

    await record({ type: "workflow.step", step: "classify_blocker", category, severity });

    const updatedTask = input.relatedTaskId
      ? await tools.tracker.updateTask(input.relatedTaskId, {
          status: "blocked",
          blockerCategory: category,
          blockerSeverity: severity
        })
      : null;

    const projectName = input.projectName || "未命名项目";
    const blockerTitle = `阻塞处理：${input.title}`;
    // 去重：未指定关联任务时，若同项目已存在同名阻塞任务则复用，避免重复创建。
    let escalationTask = updatedTask;
    if (!escalationTask) {
      const existing = await tools.tracker.listTasks({ projectName });
      escalationTask = existing.find((task) => task.title === blockerTitle) || null;
    }
    if (!escalationTask) {
      escalationTask = await tools.tracker.createTask({
        title: blockerTitle,
        ownerRole: input.currentOwnerRole || "技术负责人",
        priority: severity === "high" ? "high" : "medium",
        status: "blocked",
        projectName,
        groupId: actorGroupId || null,
        groupName: actorGroupName || null
      });
    }

    const notification = await tools.notifications.send({
      channel: "risk-escalation",
      recipients: analysis.suggestedRecipients || ["产品经理（兼业务负责人）", "项目经理", "技术负责人"],
      subject: `阻塞升级：${input.title}`,
      message: analysis.summary || `阻塞类型：${category}，风险等级：${severity}，请尽快确认处理方案。`
    });

    return {
      status: severity === "high" ? "escalated" : "logged",
      summary: severity === "high" ? "阻塞已升级并通知关键负责人。" : "阻塞已记录并同步给相关负责人。",
      actions: [
        { type: "task_updated_or_created", taskId: escalationTask.taskId },
        { type: "notification_sent", notificationId: notification.notificationId }
      ],
      artifacts: {
        blockerCategory: category,
        severity,
        task: escalationTask,
        knowledgeHits
      }
    };
  }
};
