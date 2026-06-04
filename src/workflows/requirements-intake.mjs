import { PERMISSIONS } from "../core/permissions.mjs";
import { requirementsIntakeInputSchema } from "../core/workflow-schemas.mjs";
import { textPresent } from "../core/utils.mjs";

const requiredFields = [
  "title",
  "background",
  "objective",
  "scope",
  "acceptanceCriteria",
  "deadline",
  "dependencies",
  "affectedTeams"
];

const clarificationMap = {
  background: "请补充业务背景：当前流程哪里卡住了？",
  objective: "请补充业务目标：希望提升什么指标？",
  scope: "请补充范围：这个需求覆盖哪些流程或模块？",
  acceptanceCriteria: "请补充验收标准：什么结果算成功？",
  deadline: "请补充目标日期或里程碑。",
  dependencies: "请补充依赖系统、团队或外部接口。",
  affectedTeams: "请补充受影响部门或角色。"
};

// 从长期记忆里召回与当前需求最相关的历史经验（跨链/跨项目）。
async function recallPastExperiences(tools, input, limit = 5) {
  if (typeof tools.listMemories !== "function") return [];
  // 只借鉴全局长期记忆（跨组共享）；短期记忆不跨项目/跨组借鉴。
  const all = (await tools.listMemories({})).filter((m) => m.scope === "global" || !m.chainId);
  if (!all.length) return [];
  const qtext = `${input.title} ${input.scope || ""} ${input.objective || ""} ${(input.affectedTeams || []).join(" ")} ${(input.dependencies || []).join(" ")}`.toLowerCase();
  const terms = new Set();
  for (const w of qtext.match(/[a-z0-9_]+/g) || []) terms.add(w);
  for (const seg of qtext.match(/[一-龥]+/g) || []) {
    for (let i = 0; i < seg.length - 1; i++) terms.add(seg.slice(i, i + 2));
  }
  const scored = all.map((m) => {
    const hay = `${m.content} ${(m.tags || []).join(" ")} ${m.taskTitle || ""} ${m.projectName || ""}`.toLowerCase();
    let score = 0;
    for (const t of terms) if (t && hay.includes(t)) score += 1;
    return { m, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({ kind: s.m.kind, taskTitle: s.m.taskTitle, projectName: s.m.projectName, tags: s.m.tags || [], content: s.m.content }));
}

// 把 Agent 规划的任务图按依赖拓扑排序（Kahn 算法），保证创建任务时前置先于后继。
// 存在环或非法引用时，将剩余任务按原顺序追加，避免卡死。
function topoSortPlan(planTasks) {
  const byKey = new Map(planTasks.map((t) => [t.key, t]));
  const indeg = new Map(planTasks.map((t) => [t.key, 0]));
  for (const t of planTasks) {
    for (const dep of t.dependsOn || []) {
      if (byKey.has(dep)) indeg.set(t.key, indeg.get(t.key) + 1);
    }
  }
  const queue = planTasks.filter((t) => indeg.get(t.key) === 0).map((t) => t.key);
  const ordered = [];
  const visited = new Set();
  while (queue.length) {
    const key = queue.shift();
    if (visited.has(key)) continue;
    visited.add(key);
    ordered.push(byKey.get(key));
    for (const t of planTasks) {
      if ((t.dependsOn || []).includes(key)) {
        indeg.set(t.key, indeg.get(t.key) - 1);
        if (indeg.get(t.key) === 0) queue.push(t.key);
      }
    }
  }
  for (const t of planTasks) {
    if (!visited.has(t.key)) ordered.push(t); // 兜底：环中的任务按原顺序追加
  }
  return ordered;
}

export const requirementsIntakeWorkflow = {
  id: "requirements-intake",
  name: "需求协同 Agent",
  description: "检查需求完整性，生成 PRD 草稿并同步评审任务。",
  permission: PERMISSIONS.WORKFLOW_REQUIREMENTS_RUN,
  inputSchema: requirementsIntakeInputSchema,
  async run(ctx) {
    const { input, tools, knowledgeBase, llm, actorRole, actorGroupId, actorGroupName, record } = ctx;
    const missingFields = requiredFields.filter((field) => !textPresent(input[field]));
    const knowledgeHits = knowledgeBase.search("需求 受理 模板 验收标准 PRD", { tags: ["requirements"] });

    await record({ type: "workflow.step", step: "validate_requirement_fields", missingFields });

    if (missingFields.length > 0) {
      return {
        status: "needs_clarification",
        summary: "需求信息不完整，已转入补充信息流程。",
        actions: missingFields.map((field) => ({
          type: "clarification",
          field,
          question: clarificationMap[field] || `请补充 ${field}`
        })),
        artifacts: {
          missingFields,
          knowledgeHits
        }
      };
    }

    const draft = await llm.draftRequirement({
      input,
      knowledgeHits,
      actorRole
    });

    const prd = await tools.docs.create({
      title: draft.title || `PRD 草稿 - ${input.title}`,
      body: draft.body,
      tags: ["requirements", "prd", input.projectName || "未命名项目"]
    });

    const projectName = input.projectName || "未命名项目";
    // 链 ID：唯一标识"某项目下的某需求"，用于后续动态加轮。
    const chainId = `${projectName}::${input.title}`;

    // 长期记忆：召回过往类似需求沉淀的经验（bug/修复/决策），喂给规划 Agent 预判风险。
    const pastExperiences = await recallPastExperiences(tools, input);
    if (pastExperiences.length > 0) {
      await record({ type: "workflow.step", step: "recall_past_experiences", count: pastExperiences.length });
    }

    // 由 Agent 规划任务及其依赖关系（DAG），而非写死的固定链。
    const plan = await llm.planTasks({ input, knowledgeHits, pastExperiences });
    let planTasks = Array.isArray(plan?.tasks) ? plan.tasks : [];
    if (planTasks.length === 0) {
      // 兜底：模型未返回有效计划时，退回最小可用链。
      planTasks = [
        { key: "review", title: `技术方案评审：${input.title}`, ownerRole: "技术负责人", priority: "high", stage: "review", dependsOn: [] },
        { key: "dev1", title: `研发(轮1)：${input.title}`, ownerRole: "研发人员", priority: "high", stage: "dev", round: 1, dependsOn: ["review"] },
        { key: "test1", title: `测试(轮1)：${input.title}`, ownerRole: "测试人员", priority: "high", stage: "test", round: 1, dependsOn: ["dev1"] },
        { key: "release", title: `发布上线：${input.title}`, ownerRole: "发布负责人", priority: "high", stage: "release", dependsOn: ["test1"] }
      ];
    }
    const ordered = topoSortPlan(planTasks);
    await record({ type: "workflow.step", step: "plan_task_graph", taskCount: ordered.length });

    // 去重：同一项目下若已存在同名任务，则跳过创建，避免重复运行堆积重复任务。
    const existingTasks = await tools.tracker.listTasks({ projectName });
    const projectAlreadyExists = existingTasks.length > 0; // 该项目此前是否已添加过
    const existingByTitle = new Map(existingTasks.map((task) => [task.title, task]));
    const tasks = [];
    const skippedTasks = [];
    const keyToId = {}; // 规划用的 key → 实际 taskId，用于连依赖
    let seq = 0;
    for (const node of ordered) {
      const deps = (node.dependsOn || []).map((k) => keyToId[k]).filter(Boolean);
      if (existingByTitle.has(node.title)) {
        skippedTasks.push(node.title);
        keyToId[node.key] = existingByTitle.get(node.title).taskId; // 保持依赖连续
        seq++;
        continue;
      }
      const created = await tools.tracker.createTask({
        title: node.title,
        ownerRole: node.ownerRole,
        priority: node.priority || "medium",
        projectName,
        dueDate: input.deadline,
        sequence: seq++,
        dependsOn: deps,
        chainId,
        stage: node.stage,
        groupId: actorGroupId || null,
        groupName: actorGroupName || null,
        ...(node.round ? { round: node.round } : {})
      });
      tasks.push(created);
      existingByTitle.set(node.title, created);
      keyToId[node.key] = created.taskId;
    }

    if (projectAlreadyExists) {
      await record({ type: "workflow.step", step: "project_already_exists", projectName });
    }
    if (skippedTasks.length > 0) {
      await record({ type: "workflow.step", step: "skip_duplicate_tasks", skippedTasks });
    }

    const notification = await tools.notifications.send({
      channel: "project-review",
      recipients: ["技术负责人", "项目经理", "测试人员"],
      subject: `需求评审提醒：${input.title}`,
      message: `PRD 草稿已生成，需在 ${input.deadline} 前完成技术评审与任务拆解。`
    });

    await record({ type: "workflow.step", step: "generate_prd_and_tasks", documentId: prd.documentId });

    const existsNotice = projectAlreadyExists
      ? `⚠️ 项目「${projectName}」此前已添加过。`
      : "";
    return {
      status: "ready_for_review",
      summary: existsNotice + (skippedTasks.length > 0
        ? `新建 ${tasks.length} 个任务，跳过 ${skippedTasks.length} 个已存在的同名任务。`
        : "需求信息完整，已生成 PRD 草稿并分发评审任务。"),
      projectAlreadyExists,
      actions: [
        ...(projectAlreadyExists ? [{ type: "project_already_exists", projectName }] : []),
        ...tasks.map((task) => ({ type: "task_created", taskId: task.taskId })),
        ...skippedTasks.map((title) => ({ type: "task_skipped_duplicate", title })),
        { type: "notification_sent", notificationId: notification.notificationId }
      ],
      artifacts: {
        prdDraft: prd,
        tasks,
        skippedTasks,
        projectAlreadyExists,
        knowledgeHits
      }
    };
  }
};
