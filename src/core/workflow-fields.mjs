// 单一事实来源：每个工作流的输入字段描述。
// CLI（src/cli.mjs）与 Web 界面（src/web/index.html via /api/workflow-fields）共用，
// 避免两端字段定义漂移。字段类型与 src/core/workflow-schemas.mjs 保持一致。

export const workflowFields = {
  "requirements-intake": [
    { name: "title", label: "需求标题", type: "string", required: true, placeholder: "跨部门需求流转自动化" },
    { name: "background", label: "业务背景", type: "text", required: true, placeholder: "当前流程哪里卡住了？" },
    { name: "objective", label: "业务目标", type: "string", required: true, placeholder: "缩短需求流转时长 30%" },
    { name: "scope", label: "范围", type: "string", required: true, placeholder: "需求受理、任务拆解、评审提醒" },
    { name: "acceptanceCriteria", label: "验收标准", type: "string", required: true, placeholder: "需求单完整率 > 95%" },
    { name: "deadline", label: "目标日期", type: "string", required: true, placeholder: "2026-06-30" },
    { name: "dependencies", label: "依赖系统/团队", type: "list", required: true, placeholder: "Jira, 飞书（逗号分隔）" },
    { name: "affectedTeams", label: "受影响团队", type: "list", required: true, placeholder: "产品, 研发, 测试（逗号分隔）" },
    { name: "projectName", label: "项目名称", type: "string", required: false, placeholder: "内部协同 Agent" },
    { name: "iterations", label: "初始研发/测试轮数", type: "number", required: false, placeholder: "默认1，之后可在任务板上动态加轮" }
  ],
  "blocker-escalation": [
    { name: "title", label: "阻塞标题", type: "string", required: true, placeholder: "接口定义未完成导致开发阻塞" },
    { name: "description", label: "阻塞描述", type: "text", required: true, placeholder: "订单导出接口字段还未冻结……" },
    { name: "projectName", label: "项目名称", type: "string", required: false, placeholder: "内部协同 Agent" },
    { name: "currentOwnerRole", label: "当前负责人角色", type: "string", required: false, placeholder: "backend_lead" },
    { name: "blockerAgeHours", label: "已阻塞小时数", type: "number", required: false, placeholder: "28" },
    { name: "customerImpact", label: "客户影响", type: "enum", required: false, options: ["low", "medium", "high"] },
    { name: "relatedTaskId", label: "关联任务 ID", type: "string", required: false, placeholder: "task-2" }
  ],
  "weekly-summary": [
    { name: "projectName", label: "项目名称", type: "string", required: true, placeholder: "内部协同 Agent" },
    { name: "reportingWindow", label: "报告周期", type: "string", required: true, placeholder: "2026-W22" }
  ],
  "release-gate": [
    { name: "releaseName", label: "发布名称", type: "string", required: true, placeholder: "协同 Agent v1.0" },
    { name: "projectName", label: "项目名称", type: "string", required: false, placeholder: "内部协同 Agent" },
    { name: "testPassed", label: "测试通过", type: "boolean", required: false },
    { name: "monitoringReady", label: "监控就绪", type: "boolean", required: false },
    { name: "rollbackReady", label: "回滚就绪", type: "boolean", required: false },
    { name: "approvalsComplete", label: "审批完成", type: "boolean", required: false },
    { name: "changeWindowBooked", label: "变更窗口已预约", type: "boolean", required: false },
    { name: "manualApprovalConfirmed", label: "人工审批确认", type: "boolean", required: false }
  ]
};

// 把表单原始值（全部字符串/布尔）转换成工作流期望的类型。
export function coerceFieldValue(field, raw) {
  if (field.type === "number") {
    if (raw === "" || raw === null || raw === undefined) return undefined;
    const n = Number(raw);
    return Number.isNaN(n) ? raw : n;
  }
  if (field.type === "boolean") {
    return raw === true || raw === "true" || raw === "1" || raw === "y" || raw === "yes";
  }
  if (field.type === "list") {
    if (Array.isArray(raw)) return raw;
    if (typeof raw !== "string" || raw.trim() === "") return undefined;
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }
  if (raw === "" || raw === null || raw === undefined) return undefined;
  return raw;
}

// 把整张表单转成 input 对象，丢掉空值。
export function buildInput(workflowId, formValues) {
  const fields = workflowFields[workflowId] || [];
  const input = {};
  for (const field of fields) {
    const value = coerceFieldValue(field, formValues[field.name]);
    if (value !== undefined) {
      input[field.name] = value;
    }
  }
  return input;
}
