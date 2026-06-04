import { ROLES } from "../core/permissions.mjs";

export const demoRequests = [
  {
    workflowId: "requirements-intake",
    actorRole: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER,
    input: {
      title: "跨部门需求流转自动化",
      background: "多个部门在飞书和 Jira 之间手工同步任务，信息丢失严重。",
      objective: "缩短需求流转时长 30%",
      scope: "需求受理、任务拆解、评审提醒",
      acceptanceCriteria: "需求单完整率 > 95%，任务自动创建成功率 > 98%",
      deadline: "2026-06-30",
      dependencies: ["Jira", "飞书"],
      affectedTeams: ["产品", "研发", "测试"],
      projectName: "内部协同 Agent"
    }
  },
  {
    workflowId: "blocker-escalation",
    actorRole: ROLES.ENGINEER,
    input: {
      title: "接口定义未完成导致开发阻塞",
      description: "订单导出接口字段还未冻结，接口协议没有最终版本。",
      projectName: "内部协同 Agent",
      currentOwnerRole: ROLES.BACKEND_LEAD,
      blockerAgeHours: 28,
      customerImpact: "medium",
      relatedTaskId: "task-2"
    }
  },
  {
    workflowId: "weekly-summary",
    actorRole: ROLES.PROJECT_MANAGER,
    input: {
      projectName: "内部协同 Agent",
      reportingWindow: "2026-W22"
    }
  },
  {
    workflowId: "release-gate",
    actorRole: ROLES.RELEASE_MANAGER,
    input: {
      releaseName: "协同 Agent v1.0",
      projectName: "内部协同 Agent",
      testPassed: true,
      monitoringReady: true,
      rollbackReady: true,
      approvalsComplete: true,
      changeWindowBooked: true,
      manualApprovalConfirmed: true
    }
  }
];
