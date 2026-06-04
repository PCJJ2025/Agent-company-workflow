import { PERMISSIONS, ROLES, hasPermission, roleLabel } from "../core/permissions.mjs";
import { releaseGateInputSchema } from "../core/workflow-schemas.mjs";

const checklistFields = [
  ["testPassed", "测试未通过"],
  ["monitoringReady", "监控未就绪"],
  ["rollbackReady", "回滚方案未准备"],
  ["approvalsComplete", "审批未完成"],
  ["changeWindowBooked", "变更窗口未确认"]
];

export const releaseGateWorkflow = {
  id: "release-gate",
  name: "发布门禁 Agent",
  description: "检查发布前提，阻止越权或缺失审批的高风险发布。",
  permission: PERMISSIONS.WORKFLOW_RELEASE_REVIEW,
  inputSchema: releaseGateInputSchema,
  async run(ctx) {
    const { input, tools, knowledgeBase, actorRole, actorUserId, actorUsername, actorDisplayName, record } = ctx;
    const missingChecks = checklistFields
      .filter(([field]) => !input[field])
      .map(([, label]) => label);

    const knowledgeHits = knowledgeBase.search("发布 检查 审批 监控 回滚", { tags: ["release"] });
    await record({ type: "workflow.step", step: "validate_release_checklist", missingChecks });

    if (missingChecks.length > 0) {
      const approval = await tools.approvals.request({
        itemType: "release",
        itemName: input.releaseName || "未命名发布",
        requesterUserId: actorUserId || null,
        requesterUsername: actorUsername || null,
        requesterDisplayName: actorDisplayName || null,
        requesterRole: actorRole,
        requiredApproverRole: ROLES.RELEASE_MANAGER,
        approverRole: roleLabel(ROLES.RELEASE_MANAGER),
        reason: `发布条件不完整：${missingChecks.join("、")}`,
        riskLevel: "high"
      });

      await tools.notifications.send({
        channel: "release-gate",
        recipients: ["发布负责人", "项目经理", "产品经理（兼业务负责人）"],
        subject: `发布阻断：${input.releaseName || "未命名发布"}`,
        message: `以下条件未满足：${missingChecks.join("、")}。发布已阻止。`
      });

      return {
        status: "blocked",
        summary: "发布条件不完整，已阻止发布并发起审批补充流程。",
        actions: [
          { type: "approval_requested", approvalId: approval.approvalId }
        ],
        artifacts: {
          missingChecks,
          approval,
          knowledgeHits
        }
      };
    }

    const approval = await tools.approvals.request({
      itemType: "release",
      itemName: input.releaseName || "未命名发布",
      requesterUserId: actorUserId || null,
      requesterUsername: actorUsername || null,
      requesterDisplayName: actorDisplayName || null,
      requesterRole: actorRole,
      requiredApproverRole: ROLES.RELEASE_MANAGER,
      approverRole: roleLabel(ROLES.RELEASE_MANAGER),
      reason: hasPermission(actorRole, PERMISSIONS.RELEASE_APPROVE)
        ? "发布前检查已通过，但仍需另一位发布负责人完成最终审批。"
        : "发布前检查已通过，等待发布负责人完成最终审批。",
      riskLevel: "high"
    });

    return {
      status: "manual_review_required",
      summary: "发布前检查已通过，已创建待审批记录，等待其他发布负责人决策。",
      actions: [
        { type: "approval_requested", approvalId: approval.approvalId }
      ],
      artifacts: {
        approval,
        knowledgeHits
      }
    };
  }
};
