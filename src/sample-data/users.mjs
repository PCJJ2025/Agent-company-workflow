import { ROLES } from "../core/permissions.mjs";

// 两个团队（组）。任务/短期记忆按组隔离；长期记忆全公司共享。
export const GROUPS = Object.freeze({
  A: { groupId: "group-a", groupName: "甲组" },
  B: { groupId: "group-b", groupName: "乙组" }
});

function withGroup(group, users) {
  return users.map((u) => ({ ...u, groupId: group.groupId, groupName: group.groupName }));
}

export function createSeedUsers() {
  const groupA = withGroup(GROUPS.A, [
    { userId: "user-pm-owner", username: "pm_owner", displayName: "李产品", role: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER, password: "PmOwner#2026" },
    { userId: "user-project-manager", username: "project_manager", displayName: "周项目", role: ROLES.PROJECT_MANAGER, password: "Project#2026" },
    { userId: "user-engineer", username: "engineer_a", displayName: "陈研发", role: ROLES.ENGINEER, password: "Engineer#2026" },
    { userId: "user-release-a", username: "release_alice", displayName: "王发布", role: ROLES.RELEASE_MANAGER, password: "Release#2026" },
    { userId: "user-release-b", username: "engineer_b", displayName: "赵研发", role: ROLES.ENGINEER, password: "Engineer2#2026" },
    { userId: "user-release-c", username: "release_carol", displayName: "孙发布", role: ROLES.RELEASE_MANAGER, password: "Release3#2026" },
    { userId: "user-employee", username: "employee_demo", displayName: "普通同学", role: ROLES.EMPLOYEE, password: "Employee#2026" },
    { userId: "user-backend-lead", username: "backend_lead", displayName: "吴技术", role: ROLES.BACKEND_LEAD, password: "Backend#2026" },
    { userId: "user-qa", username: "qa_demo", displayName: "孙测试", role: ROLES.QA, password: "Qa#2026" },
    { userId: "user-designer", username: "designer_demo", displayName: "钱设计", role: ROLES.DESIGNER, password: "Design#2026" },
    { userId: "user-ops", username: "ops_demo", displayName: "郑运维", role: ROLES.OPS, password: "Ops#2026" },
    { userId: "user-legal", username: "legal_demo", displayName: "冯法务", role: ROLES.LEGAL, password: "Legal#2026" },
    { userId: "user-hr", username: "hr_demo", displayName: "蒋人事", role: ROLES.HR, password: "Hr#2026" }
  ]);

  const groupB = withGroup(GROUPS.B, [
    { userId: "user-b-pm", username: "pm_b", displayName: "钱产品B", role: ROLES.PRODUCT_MANAGER_BUSINESS_OWNER, password: "PmB#2026" },
    { userId: "user-b-proj", username: "project_b", displayName: "卫项目B", role: ROLES.PROJECT_MANAGER, password: "ProjectB#2026" },
    { userId: "user-b-eng", username: "engineer_b1", displayName: "蒋研发B", role: ROLES.ENGINEER, password: "EngB#2026" },
    { userId: "user-b-lead", username: "backend_b", displayName: "沈技术B", role: ROLES.BACKEND_LEAD, password: "BackendB#2026" },
    { userId: "user-b-qa", username: "qa_b", displayName: "韩测试B", role: ROLES.QA, password: "QaB#2026" },
    { userId: "user-b-design", username: "designer_b", displayName: "杨设计B", role: ROLES.DESIGNER, password: "DesignB#2026" },
    { userId: "user-b-ops", username: "ops_b", displayName: "朱运维B", role: ROLES.OPS, password: "OpsB#2026" },
    { userId: "user-b-legal", username: "legal_b", displayName: "秦法务B", role: ROLES.LEGAL, password: "LegalB#2026" },
    { userId: "user-b-release", username: "release_b", displayName: "尤发布B", role: ROLES.RELEASE_MANAGER, password: "ReleaseB#2026" },
    { userId: "user-b-emp", username: "employee_b", displayName: "许同学B", role: ROLES.EMPLOYEE, password: "EmployeeB#2026" }
  ]);

  return [...groupA, ...groupB];
}
