import { ApprovalService } from "./core/approval-service.mjs";
import { IdentityService } from "./core/auth-service.mjs";
import { createIntegrationAdapters } from "./core/integrations.mjs";
import "./core/load-env.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AuditLog } from "./core/audit-log.mjs";
import { KnowledgeBase } from "./core/knowledge-base.mjs";
import { LlmService } from "./core/llm-service.mjs";
import { loadKnowledgeRecords } from "./core/load-knowledge-records.mjs";
import { MetricsStore } from "./core/metrics.mjs";
import { AppError } from "./core/errors.mjs";
import { PostgresStore } from "./core/postgres-store.mjs";
import { SqliteStore } from "./core/sqlite-store.mjs";
import { EnterpriseToolbox } from "./core/toolbox.mjs";
import { PERMISSIONS, assertPermission, roleLabel, ROLES } from "./core/permissions.mjs";
import { WorkflowEngine } from "./core/workflow-engine.mjs";
import { nowIso } from "./core/utils.mjs";
import { buildCodeIndex, searchCodeIndex, listCodeTags } from "./core/code-index.mjs";
import { createSeedState } from "./sample-data/seed-state.mjs";
import { createSeedUsers } from "./sample-data/users.mjs";
import { workflows } from "./workflows/index.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultSqlitePath = path.join(__dirname, "..", "data", "agent-company.sqlite");

function resolvePersistenceConfig(override = {}) {
  const driver = override.driver || process.env.PERSISTENCE_DRIVER || "sqlite";
  if (driver === "memory") {
    return { driver };
  }
  if (driver === "sqlite") {
    return {
      driver,
      filename: override.filename || process.env.SQLITE_PATH || defaultSqlitePath
    };
  }
  if (driver === "postgres") {
    const connectionString =
      override.connectionString ||
      process.env.POSTGRES_URL ||
      process.env.DATABASE_URL ||
      null;

    if (!connectionString) {
      throw new AppError("Postgres connection string is required", {
        code: "POSTGRES_CONNECTION_STRING_MISSING",
        statusCode: 500,
        details: {
          env: ["POSTGRES_URL", "DATABASE_URL"]
        }
      });
    }

    return {
      driver,
      connectionString
    };
  }

  throw new AppError(`Unsupported persistence driver: ${driver}`, {
    code: "UNSUPPORTED_PERSISTENCE_DRIVER",
    statusCode: 500,
    details: { driver }
  });
}

export function createPlatform(options = {}) {
  const seedState = createSeedState();
  const seedUsers = createSeedUsers();
  const knowledgeRecords = loadKnowledgeRecords({
    filename: options.knowledgeBase?.filename
  });
  const persistence = resolvePersistenceConfig(options.persistence);
  const llm = new LlmService({
    driver: options.llm?.driver || process.env.LLM_DRIVER || "mock",
    baseUrl: options.llm?.baseUrl || process.env.LLM_BASE_URL || null,
    apiKey: options.llm?.apiKey || process.env.LLM_API_KEY || null,
    model: options.llm?.model || process.env.LLM_MODEL || "mock-enterprise-agent",
    maxTokens: options.llm?.maxTokens || Number(process.env.LLM_MAX_TOKENS) || 2048,
    fetchImpl: options.llm?.fetchImpl || options.integrations?.fetchImpl || globalThis.fetch
  });
  const integrations = createIntegrationAdapters(options.integrations || {});
  const store =
    persistence.driver === "sqlite"
      ? new SqliteStore({ filename: persistence.filename })
      : persistence.driver === "postgres"
        ? new PostgresStore({
            connectionString: persistence.connectionString,
            initialState: seedState
          })
      : null;

  if (store && persistence.driver === "sqlite") {
    store.seed(seedState);
  }

  const auditLog = new AuditLog({ store });
  const metrics = new MetricsStore({ store });
  const knowledgeBase = new KnowledgeBase(knowledgeRecords);
  const identity = new IdentityService({
    store,
    auditLog,
    seedUsers
  });
  const toolbox = new EnterpriseToolbox({
    auditLog,
    initialState: seedState,
    store,
    integrations
  });
  const approvals = new ApprovalService({ toolbox });
  const engine = new WorkflowEngine({
    workflows,
    toolbox,
    knowledgeBase,
    auditLog,
    metrics,
    llm
  });
  const trackerAdapter = integrations.tracker;

  async function createJiraProject({ actor, payload }) {
    assertPermission(actor?.role, PERMISSIONS.JIRA_PROJECT_MANAGE);
    if (!trackerAdapter?.createProject) {
      throw new AppError("Jira project management is not available", {
        code: "JIRA_PROJECT_MANAGEMENT_UNAVAILABLE",
        statusCode: 501,
        details: null
      });
    }

    try {
      const project = await trackerAdapter.createProject(payload);
      await auditLog.record({
        type: "tool.jira.project.create",
        actorUserId: actor?.userId || null,
        actorRole: actor?.role || null,
        actorUsername: actor?.username || null,
        actorDisplayName: actor?.displayName || null,
        projectKey: project.projectKey || payload.key,
        projectName: project.projectName || payload.name
      });
      return project;
    } catch (error) {
      await auditLog.record({
        type: "tool.jira.project.create_failed",
        actorUserId: actor?.userId || null,
        actorRole: actor?.role || null,
        actorUsername: actor?.username || null,
        actorDisplayName: actor?.displayName || null,
        projectKey: payload.key,
        error: error.message,
        errorCode: error.code || "JIRA_PROJECT_CREATE_FAILED"
      });
      throw error;
    }
  }

  async function updateJiraProject({ actor, projectIdOrKey, patch }) {
    assertPermission(actor?.role, PERMISSIONS.JIRA_PROJECT_MANAGE);
    if (!trackerAdapter?.updateProject) {
      throw new AppError("Jira project management is not available", {
        code: "JIRA_PROJECT_MANAGEMENT_UNAVAILABLE",
        statusCode: 501,
        details: null
      });
    }

    try {
      const project = await trackerAdapter.updateProject(projectIdOrKey, patch);
      await auditLog.record({
        type: "tool.jira.project.update",
        actorUserId: actor?.userId || null,
        actorRole: actor?.role || null,
        actorUsername: actor?.username || null,
        actorDisplayName: actor?.displayName || null,
        projectIdOrKey,
        projectKey: project.projectKey || patch.key || projectIdOrKey,
        projectName: project.projectName || patch.name || null
      });
      return project;
    } catch (error) {
      await auditLog.record({
        type: "tool.jira.project.update_failed",
        actorUserId: actor?.userId || null,
        actorRole: actor?.role || null,
        actorUsername: actor?.username || null,
        actorDisplayName: actor?.displayName || null,
        projectIdOrKey,
        error: error.message,
        errorCode: error.code || "JIRA_PROJECT_UPDATE_FAILED"
      });
      throw error;
    }
  }

  // ---- 任务板：员工查看 / 认领 / 完成未完成的任务 ----
  // 状态流转：open --认领--> in_progress --完成--> done；in_progress --释放--> open。
  // 认领人的角色必须匹配任务的负责角色（ownerRole）。
  // 历史数据不一致：种子任务的 ownerRole 是角色 key（如 "ops"），
  // 工作流生成的任务是中文标签（如 "研发人员"），故两种形式都接受。
  function roleMatchesOwner(role, ownerRole) {
    if (!ownerRole) return true; // 未指定负责角色：任何可认领者皆可
    return ownerRole === role || ownerRole === roleLabel(role);
  }

  // ---- 记忆：短期（按 chainId 累积）+ 长期（跨链按相似度召回）----
  function memoryTerms(text) {
    const t = String(text || "").toLowerCase();
    const set = new Set();
    for (const w of t.match(/[a-z0-9_]+/g) || []) set.add(w);
    for (const seg of t.match(/[一-龥]+/g) || []) {
      set.add(seg);
      for (let i = 0; i < seg.length - 1; i++) set.add(seg.slice(i, i + 2));
    }
    return [...set];
  }

  // 给一条记忆按查询词打分：命中手动标签权重最高，自动标签其次，正文最低。
  function scoreMemory(memory, terms) {
    const lc = (arr) => (arr || []).map((s) => String(s).toLowerCase());
    const manual = lc(memory.manualTags);
    // 兼容旧数据：没有手动/自动拆分时，把 tags 当作自动标签。
    const auto = lc(memory.autoTags && memory.autoTags.length ? memory.autoTags : (memory.manualTags ? [] : memory.tags));
    const text = [memory.content, memory.work, memory.advice, memory.taskTitle, memory.projectName].join(" ").toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (!term) continue;
      if (manual.some((t) => t.includes(term) || term.includes(t))) score += 5;       // 手动标签：高权重
      else if (auto.some((t) => t.includes(term) || term.includes(t))) score += 2;     // 自动标签：中权重
      if (text.includes(term)) score += 1;                                              // 正文：低权重
    }
    return score;
  }

  // 合并手动标签与自动抽取标签（手动优先、去重）。
  async function buildTags(manualTags, contentForAuto) {
    let manual = (Array.isArray(manualTags) ? manualTags : []).map((s) => String(s).trim()).filter(Boolean);
    manual = [...new Set(manual)];
    let auto = [];
    try {
      const picked = await llm.extractMemoryTags({ content: contentForAuto });
      if (Array.isArray(picked?.tags)) auto = picked.tags.map((s) => String(s).trim()).filter(Boolean).slice(0, 5);
    } catch {
      /* 抽标签失败不影响入库 */
    }
    const manualLc = new Set(manual.map((t) => t.toLowerCase()));
    auto = [...new Set(auto)].filter((t) => !manualLc.has(t.toLowerCase())); // 与手动去重
    return { manualTags: manual, autoTags: auto, tags: [...manual, ...auto] };
  }

  // 给某任务写一条记忆。可传 content，或细分的 work（做了哪些工作）/ advice（给他人的建议）。
  async function addTaskNote({ actor, taskId, content, work, advice, kind, tags = [] }) {
    const w = work && String(work).trim();
    const a = advice && String(advice).trim();
    let body = content && String(content).trim();
    if (!body && (w || a)) {
      body = [w ? `【工作】${w}` : "", a ? `【建议】${a}` : ""].filter(Boolean).join("\n");
    }
    if (!body) {
      throw new AppError("Memory content is required", { code: "MEMORY_CONTENT_REQUIRED", statusCode: 400 });
    }
    const task = await loadTaskOr404(taskId);
    if (task.projectName) await assertMember(task.projectName, actor); // 仅参与者可上传短期记忆
    const stage = task.stage || null;
    // 只填了"建议"→ kind=advice；否则按阶段推断（测试→bug、研发→fix、其余→note）。
    const inferredKind = kind || (a && !w ? "advice" : stage === "test" ? "bug" : stage === "dev" ? "fix" : "note");
    // 手动标签 + 自动抽取标签（去重，手动优先）。
    const tagSet = await buildTags(tags, body);
    return await toolbox.addMemory({
      scope: task.chainId ? "chain" : "global",
      chainId: task.chainId || null,
      projectName: task.projectName || null,
      groupId: task.groupId || actor.groupId || null,
      groupName: task.groupName || actor.groupName || null,
      taskId,
      taskTitle: task.title || null,
      stage,
      round: task.round || null,
      kind: inferredKind,
      content: body,
      work: w || null,
      advice: a || null,
      tags: tagSet.tags,
      manualTags: tagSet.manualTags,
      autoTags: tagSet.autoTags,
      authorRole: actor.role,
      authorUsername: actor.username || null
    });
  }

  // 只有作者本人能改/删自己的记忆。
  function assertMemoryOwner(memory, actor) {
    if (!memory.authorUsername || memory.authorUsername !== actor?.username) {
      throw new AppError("Only the author can modify this memory", {
        code: "MEMORY_NOT_OWNER",
        statusCode: 403,
        details: { memoryId: memory.memoryId, author: memory.authorUsername || null }
      });
    }
  }

  async function updateMemory({ actor, memoryId, content, work, advice, tags }) {
    const existing = await toolbox.getMemory(memoryId);
    if (!existing) {
      throw new AppError("Memory not found", { code: "MEMORY_NOT_FOUND", statusCode: 404, details: { memoryId } });
    }
    assertMemoryOwner(existing, actor);
    const w = work !== undefined ? String(work).trim() : existing.work;
    const a = advice !== undefined ? String(advice).trim() : existing.advice;
    let body;
    if (work !== undefined || advice !== undefined) {
      body = [w ? `【工作】${w}` : "", a ? `【建议】${a}` : ""].filter(Boolean).join("\n");
    } else if (content !== undefined) {
      body = String(content).trim();
    } else {
      body = existing.content;
    }
    if (!body) {
      throw new AppError("Memory content is required", { code: "MEMORY_CONTENT_REQUIRED", statusCode: 400 });
    }
    const tagSet = await buildTags(tags !== undefined ? tags : existing.manualTags, body);
    return await toolbox.updateMemory(memoryId, {
      content: body,
      work: w || null,
      advice: a || null,
      tags: tagSet.tags,
      manualTags: tagSet.manualTags,
      autoTags: tagSet.autoTags
    });
  }

  async function deleteMemory({ actor, memoryId }) {
    const existing = await toolbox.getMemory(memoryId);
    if (!existing) {
      throw new AppError("Memory not found", { code: "MEMORY_NOT_FOUND", statusCode: 404, details: { memoryId } });
    }
    assertMemoryOwner(existing, actor);
    return await toolbox.deleteMemory(memoryId);
  }

  // 记忆查询：按关键词搜全部记忆（短期+长期），可对某条链加权。
  // ---- 项目参与者（成员）：短期记忆仅参与者可读/改/传；参与者可跨组 ----
  function projectOfChain(chainId) {
    if (!chainId) return null;
    const i = chainId.indexOf("::");
    return i >= 0 ? chainId.slice(0, i) : chainId;
  }

  // 把某人加入项目（成为参与者，获得该项目短期记忆与任务的权限）。
  async function joinProject({ user, projectName, addedBy = null }) {
    if (!projectName || !user?.userId) return null;
    return await toolbox.addProjectMember({
      projectName,
      userId: user.userId,
      username: user.username || null,
      displayName: user.displayName || null,
      role: user.role || null,
      groupName: user.groupName || null,
      addedBy
    });
  }

  async function isMember(projectName, userId) {
    if (!projectName || !userId) return false;
    return await toolbox.isProjectMember(projectName, userId);
  }

  async function assertMember(projectName, actor) {
    if (!(await isMember(projectName, actor?.userId))) {
      throw new AppError("Only project participants can access this project's short-term memory", {
        code: "NOT_PROJECT_MEMBER",
        statusCode: 403,
        details: { projectName }
      });
    }
  }

  async function listProjectMembers({ actor, projectName }) {
    await assertMember(projectName, actor);
    return await toolbox.listProjectMembers(projectName);
  }

  // 手动给项目添加参与者（"参与标志"）：仅现有参与者可添加他人（可跨组）。
  async function addProjectMember({ actor, projectName, username }) {
    await assertMember(projectName, actor);
    const target = await identity.findUserByUsername(username);
    if (!target) {
      throw new AppError("User not found", { code: "USER_NOT_FOUND", statusCode: 404, details: { username } });
    }
    const member = await joinProject({ user: target, projectName, addedBy: actor.username || actor.userId });
    await auditLog.record({ type: "project.member.add", projectName, userId: target.userId, username: target.username, addedBy: actor.username || null });
    return member;
  }

  // 可见性：长期记忆（global）全公司可见；短期记忆（chain）仅本组可见。
  function memoryVisibleToGroup(memory, actorGroupId) {
    if (memory.scope === "global" || !memory.chainId) return true; // 长期：跨组共享
    if (!actorGroupId) return true; // 未分组时不限制
    return !memory.groupId || memory.groupId === actorGroupId; // 短期：仅本组
  }

  async function searchMemory({ query = "", chainId = null, actorUserId = null, limit = 30 } = {}) {
    // 短期记忆仅本人参与的项目可见；长期记忆全公司可见。
    const memberProjects = actorUserId ? new Set(await toolbox.listMemberProjects(actorUserId)) : null;
    const visible = (m) => {
      if (m.scope === "global" || !m.chainId) return true; // 长期：全员
      if (!memberProjects) return true;
      return memberProjects.has(m.projectName); // 短期：仅参与的项目
    };
    const all = (await toolbox.listMemories({})).filter(visible);
    const terms = memoryTerms(query);
    if (terms.length === 0) return all.slice(0, limit); // 空查询返回全部
    return all
      .map((m) => ({ m, score: scoreMemory(m, terms) + (chainId && m.chainId === chainId ? 2 : 0) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.m);
  }

  // 全局经验：不挂任务的组织级长期记忆（如"所有支付需求必须做幂等"）。
  async function addGlobalMemory({ actor, content, tags = [], kind = "policy" }) {
    if (!content || !String(content).trim()) {
      throw new AppError("Memory content is required", { code: "MEMORY_CONTENT_REQUIRED", statusCode: 400 });
    }
    const body = String(content).trim();
    const tagSet = await buildTags(tags, body);
    return await toolbox.addMemory({
      scope: "global",
      chainId: null,
      projectName: null,
      taskId: null,
      taskTitle: null,
      stage: null,
      round: null,
      kind,
      content: body,
      tags: tagSet.tags,
      manualTags: tagSet.manualTags,
      autoTags: tagSet.autoTags,
      authorRole: actor.role,
      authorUsername: actor.username || null
    });
  }

  async function listGlobalMemories() {
    const items = await toolbox.listMemories({ scope: "global" });
    return items.sort((a, b) => (String(a.createdAt) < String(b.createdAt) ? 1 : -1));
  }

  // 短期记忆：同一条链的全部记忆（仅项目参与者可读）。
  async function recallChainMemory(chainId, actor = null) {
    const projectName = projectOfChain(chainId);
    if (actor && projectName) await assertMember(projectName, actor);
    const items = await toolbox.listMemories(chainId ? { chainId } : {});
    return items.sort((a, b) => (String(a.createdAt) < String(b.createdAt) ? -1 : 1));
  }

  // 长期记忆：跨链按关键词/标签相似度召回历史经验（遇到相似 bug 借鉴过往）。
  // 相似历史经验：只取全局长期记忆（跨组共享）。短期记忆不跨链/跨组借鉴。
  async function recallRelevantMemory({ query = "", tags = [], excludeChainId = null, limit = 6 } = {}) {
    const all = (await toolbox.listMemories({})).filter((m) => m.scope === "global" || !m.chainId);
    const terms = [...memoryTerms(query), ...tags.map((t) => String(t).toLowerCase())];
    return all
      .map((m) => ({ m, score: scoreMemory(m, terms) }))
      .filter((s) => s.score > 0 && (!excludeChainId || s.m.chainId !== excludeChainId))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.m);
  }

  // 代码检索：用自然语言描述 → Agent 挑相关标签 → 返回匹配模块及其接口（文件:行号）。
  async function searchCode(query, { tags = [], limit = 8 } = {}) {
    let selectedTags = tags;
    if ((!tags || tags.length === 0) && query) {
      try {
        const picked = await llm.selectCodeTags({ query, allTags: listCodeTags() });
        if (Array.isArray(picked?.tags)) selectedTags = picked.tags;
      } catch {
        selectedTags = []; // LLM 不可用时回退到纯关键词匹配
      }
    }
    const results = searchCodeIndex(query, { tags: selectedTags, limit });
    return { query, selectedTags, results };
  }

  async function listTasks({ filter = {}, actorUserId = null } = {}) {
    const all = await toolbox.listTasks(filter);
    if (!actorUserId) return all; // 无身份：不限制（内部调用）
    const memberProjects = new Set(await toolbox.listMemberProjects(actorUserId));
    // 严格按参与者可见：不是该项目参与者就完全看不到。
    return all.filter((t) => !t.projectName || memberProjects.has(t.projectName));
  }

  async function loadTaskOr404(taskId) {
    const task = await toolbox.getTask(taskId);
    if (!task) {
      throw new AppError("Task not found", {
        code: "TASK_NOT_FOUND",
        statusCode: 404,
        details: { taskId }
      });
    }
    return task;
  }

  // 前置依赖校验：dependsOn 里的任务必须全部 done，否则不可认领。
  async function assertDependenciesMet(task) {
    const deps = Array.isArray(task.dependsOn) ? task.dependsOn : [];
    if (!deps.length) return;
    const unmet = [];
    for (const depId of deps) {
      const dep = await toolbox.getTask(depId);
      if (!dep || dep.status !== "done") {
        unmet.push(dep ? dep.title || dep.taskId : depId);
      }
    }
    if (unmet.length) {
      throw new AppError("Task is blocked by unfinished prerequisites", {
        code: "TASK_BLOCKED_BY_DEPENDENCY",
        statusCode: 409,
        details: { taskId: task.taskId, unmet }
      });
    }
  }

  const taskAssignees = (task) => (Array.isArray(task.assignees) ? task.assignees : []);
  const isAssignee = (task, actor) => taskAssignees(task).some((a) => a.userId === actor?.userId);

  // 多人认领：可多人认领同一任务，但每人角色都必须匹配负责角色。
  async function claimTask({ actor, taskId }) {
    assertPermission(actor?.role, PERMISSIONS.TASK_CLAIM);
    const task = await loadTaskOr404(taskId);
    if (task.status !== "open" && task.status !== "in_progress") {
      throw new AppError("Task is not open for claiming", {
        code: "TASK_NOT_CLAIMABLE",
        statusCode: 409,
        details: { taskId, status: task.status }
      });
    }
    if (!roleMatchesOwner(actor.role, task.ownerRole)) {
      throw new AppError("Your role does not match this task's owner role", {
        code: "TASK_ROLE_MISMATCH",
        statusCode: 403,
        details: { taskId, ownerRole: task.ownerRole, actorRole: actor.role }
      });
    }
    if (isAssignee(task, actor)) {
      throw new AppError("You have already claimed this task", {
        code: "TASK_ALREADY_CLAIMED_BY_YOU",
        statusCode: 409,
        details: { taskId }
      });
    }
    await assertDependenciesMet(task);
    const assignees = [...taskAssignees(task), {
      userId: actor.userId,
      username: actor.username || null,
      displayName: actor.displayName || null,
      role: actor.role,
      claimedAt: nowIso()
    }];
    const updated = await toolbox.updateTask(taskId, { status: "in_progress", assignees });
    await auditLog.record({
      type: "task.claim",
      taskId,
      actorUserId: actor.userId,
      actorUsername: actor.username || null,
      actorRole: actor.role,
      title: task.title || null
    });
    if (task.projectName) await joinProject({ user: actor, projectName: task.projectName, addedBy: "claim" });
    return updated;
  }

  function assertAssignee(task, actor, action) {
    if (!isAssignee(task, actor)) {
      throw new AppError(`Only an assignee can ${action} this task`, {
        code: "TASK_NOT_ASSIGNEE",
        statusCode: 403,
        details: { taskId: task.taskId, assignees: taskAssignees(task).map((a) => a.username) }
      });
    }
  }

  async function completeTask({ actor, taskId, note = "", tags = [] }) {
    assertPermission(actor?.role, PERMISSIONS.TASK_CLAIM);
    const task = await loadTaskOr404(taskId);
    if (task.status !== "in_progress") {
      throw new AppError("Only in-progress tasks can be completed", {
        code: "TASK_NOT_IN_PROGRESS",
        statusCode: 409,
        details: { taskId, status: task.status }
      });
    }
    assertAssignee(task, actor, "complete");
    // 每个认领人各自标记完成；全部认领人都完成后任务才置为 done。
    const assignees = taskAssignees(task).map((a) =>
      a.userId === actor.userId ? { ...a, completed: true, completedAt: nowIso() } : a
    );
    const allDone = assignees.every((a) => a.completed);
    const updated = await toolbox.updateTask(taskId, {
      assignees,
      status: allDone ? "done" : "in_progress",
      ...(allDone ? { completedAt: nowIso() } : {})
    });
    await auditLog.record({
      type: allDone ? "task.complete" : "task.complete.partial",
      taskId,
      actorUserId: actor.userId,
      actorUsername: actor.username || null,
      actorRole: actor.role,
      title: task.title || null,
      pending: assignees.filter((a) => !a.completed).map((a) => a.username)
    });
    // 完成时附带的备注写入记忆（测试→bug、研发→修复说明），供后续阶段借鉴。
    let memory = null;
    if (note && String(note).trim()) {
      memory = await addTaskNote({ actor, taskId, content: note, tags });
    }
    return { ...updated, memory };
  }

  // 动态加轮：在最新一轮"测试"之后插入新的 研发→测试，并把原本挂在该测试之后的
  // 收尾任务（如法务审查）依赖改挂到新测试上。无需预设固定轮数。
  async function addReviewRound({ actor, taskId }) {
    assertPermission(actor?.role, PERMISSIONS.TASK_CLAIM);
    const anchor = await loadTaskOr404(taskId);
    const chainId = anchor.chainId;
    if (!chainId) {
      throw new AppError("This task is not part of an iterative chain", {
        code: "TASK_NOT_IN_CHAIN",
        statusCode: 409,
        details: { taskId }
      });
    }
    const all = await toolbox.listTasks({ projectName: anchor.projectName });
    const chainTasks = all.filter((t) => t.chainId === chainId);
    const tests = chainTasks.filter((t) => t.stage === "test");
    if (!tests.length) {
      throw new AppError("No test stage found in this chain", {
        code: "CHAIN_HAS_NO_TEST",
        statusCode: 409,
        details: { chainId }
      });
    }
    const latestTest = tests.reduce((a, b) => ((a.round || 0) >= (b.round || 0) ? a : b));
    const nextRound = (latestTest.round || tests.length) + 1;
    const reqTitle = latestTest.title.replace(/^测试\(轮\d+\)：/, "");
    const baseSeq = latestTest.sequence ?? tests.length * 2;

    const dev = await toolbox.createTask({
      title: `研发(轮${nextRound})：${reqTitle}`,
      ownerRole: "研发人员",
      priority: "high",
      projectName: anchor.projectName,
      dueDate: latestTest.dueDate || null,
      sequence: baseSeq + 0.3,
      dependsOn: [latestTest.taskId],
      chainId,
      stage: "dev",
      round: nextRound,
      groupId: anchor.groupId || null,
      groupName: anchor.groupName || null
    });
    const test = await toolbox.createTask({
      title: `测试(轮${nextRound})：${reqTitle}`,
      ownerRole: "测试人员",
      priority: "high",
      projectName: anchor.projectName,
      dueDate: latestTest.dueDate || null,
      sequence: baseSeq + 0.6,
      dependsOn: [dev.taskId],
      chainId,
      stage: "test",
      round: nextRound,
      groupId: anchor.groupId || null,
      groupName: anchor.groupName || null
    });

    // 把原本依赖 latestTest 的收尾任务（法务/发布）改挂到新测试。
    const repointed = [];
    for (const t of chainTasks) {
      const deps = Array.isArray(t.dependsOn) ? t.dependsOn : [];
      if (deps.includes(latestTest.taskId)) {
        await toolbox.updateTask(t.taskId, {
          dependsOn: deps.map((id) => (id === latestTest.taskId ? test.taskId : id))
        });
        repointed.push(t.title);
      }
    }

    await auditLog.record({
      type: "task.add_round",
      chainId,
      round: nextRound,
      actorUserId: actor.userId,
      actorUsername: actor.username || null,
      actorRole: actor.role
    });
    return { round: nextRound, dev, test, repointed };
  }

  async function unblockTask({ actor, taskId }) {
    assertPermission(actor?.role, PERMISSIONS.TASK_CLAIM);
    const task = await loadTaskOr404(taskId);
    if (task.status !== "blocked") {
      throw new AppError("Only blocked tasks can be unblocked", {
        code: "TASK_NOT_BLOCKED",
        statusCode: 409,
        details: { taskId, status: task.status }
      });
    }
    if (!roleMatchesOwner(actor.role, task.ownerRole)) {
      throw new AppError("Your role does not match this task's owner role", {
        code: "TASK_ROLE_MISMATCH",
        statusCode: 403,
        details: { taskId, ownerRole: task.ownerRole, actorRole: actor.role }
      });
    }
    const updated = await toolbox.updateTask(taskId, {
      status: "open",
      unblockedAt: nowIso()
    });
    await auditLog.record({
      type: "task.unblock",
      taskId,
      actorUserId: actor.userId,
      actorUsername: actor.username || null,
      actorRole: actor.role,
      title: task.title || null
    });
    return updated;
  }

  async function releaseTask({ actor, taskId }) {
    assertPermission(actor?.role, PERMISSIONS.TASK_CLAIM);
    const task = await loadTaskOr404(taskId);
    if (task.status !== "in_progress") {
      throw new AppError("Only in-progress tasks can be released", {
        code: "TASK_NOT_IN_PROGRESS",
        statusCode: 409,
        details: { taskId, status: task.status }
      });
    }
    assertAssignee(task, actor, "release");
    // 仅移除自己；还有其他认领人则保持进行中，否则回到 open。
    const remaining = taskAssignees(task).filter((a) => a.userId !== actor.userId);
    const updated = await toolbox.updateTask(taskId, {
      status: remaining.length > 0 ? "in_progress" : "open",
      assignees: remaining,
      releasedAt: nowIso()
    });
    await auditLog.record({
      type: "task.release",
      taskId,
      actorUserId: actor.userId,
      actorUsername: actor.username || null,
      actorRole: actor.role,
      title: task.title || null
    });
    return updated;
  }

  return {
    persistence,
    listWorkflows: () => engine.listWorkflows(),
    listTasks,
    searchCode,
    listCodeTags: () => listCodeTags(),
    addTaskNote,
    addGlobalMemory,
    listGlobalMemories,
    updateMemory,
    deleteMemory,
    recallChainMemory,
    recallRelevantMemory,
    searchMemory,
    listProjectMembers,
    addProjectMember,
    claimTask,
    completeTask,
    releaseTask,
    unblockTask,
    addReviewRound,
    runWorkflow: async (payload) => {
      const result = await engine.run(payload);
      const projectName = payload.input?.projectName || "未命名项目";
      if (payload.actorUserId) {
        // 运行者加入项目（能看到自己创建的内容）。
        await joinProject({
          user: { userId: payload.actorUserId, username: payload.actorUsername, displayName: payload.actorDisplayName, role: payload.actorRole, groupName: payload.actorGroupName },
          projectName,
          addedBy: "workflow"
        });
        // 需求受理：初始参与者 = 本组的产品经理 + 项目经理（其余人需被添加才能看到）。
        if (payload.workflowId === "requirements-intake") {
          const initials = seedUsers.filter((u) => u.groupId === payload.actorGroupId &&
            (u.role === ROLES.PRODUCT_MANAGER_BUSINESS_OWNER || u.role === ROLES.PROJECT_MANAGER));
          for (const u of initials) await joinProject({ user: u, projectName, addedBy: "workflow:initial" });
        }
      }
      return result;
    },
    queryKnowledge: (query, options = {}) => knowledgeBase.answer(query, { ...options, llm }),
    login: (payload) => identity.login(payload),
    authenticateToken: (token) => identity.authenticateToken(token),
    logoutToken: (token) => identity.logoutToken(token),
    listApprovals: ({ actor, filter } = {}) => approvals.listForActor(actor, filter),
    getApproval: ({ actor, approvalId }) => approvals.getForActor(actor, approvalId),
    approveApproval: ({ actor, approvalId, notes }) => approvals.approve(approvalId, actor, notes),
    rejectApproval: ({ actor, approvalId, notes }) => approvals.reject(approvalId, actor, notes),
    searchKnowledge: (query) => knowledgeBase.search(query),
    subscribeAuditEvents: (fn) => auditLog.subscribe(fn),
    createJiraProject,
    updateJiraProject,
    getAuditTrail: async (options) => await auditLog.list(options),
    getMetrics: async () => await metrics.snapshot(),
    getState: async () => await toolbox.snapshot(),
    resetState: async () => {
      if (store) {
        await store.reset(seedState);
        await identity.reset(seedUsers);
        return;
      }
      await auditLog.reset();
      await metrics.reset();
      await toolbox.reset(seedState);
      await identity.reset(seedUsers);
    },
    close: async () => {
      if (store && typeof store.close === "function") {
        await store.close();
      }
    }
  };
}
