import { AppError } from "./errors.mjs";
import { roleLabel } from "./permissions.mjs";

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function extractJsonObject(text) {
  const trimmed = String(text || "").trim();
  const direct = safeJsonParse(trimmed);
  if (direct) {
    return direct;
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return safeJsonParse(trimmed.slice(start, end + 1));
  }
  return null;
}

function stringifyContext(value) {
  return JSON.stringify(value, null, 2);
}

function mockRequirementDraft({ input, knowledgeHits, actorRole }) {
  const dependencies = Array.isArray(input.dependencies) ? input.dependencies.join("、") : String(input.dependencies || "无");
  const teams = Array.isArray(input.affectedTeams) ? input.affectedTeams.join("、") : String(input.affectedTeams || "未指定");
  return {
    title: `PRD 草稿 - ${input.title}`,
    body: [
      `# ${input.title}`,
      "",
      "## 背景",
      input.background,
      "",
      "## 目标",
      input.objective,
      "",
      "## 范围",
      input.scope,
      "",
      "## 验收标准",
      input.acceptanceCriteria,
      "",
      "## 截止时间",
      input.deadline,
      "",
      "## 依赖项",
      dependencies,
      "",
      "## 影响团队",
      teams,
      "",
      "## 风险提示",
      knowledgeHits.length > 0 ? `请对照《${knowledgeHits[0].title}》确认需求字段完整性。` : "请补充风险和依赖确认。",
      "",
      "## 创建者",
      roleLabel(actorRole)
    ].join("\n"),
    recommendedTasks: [
      { title: `技术评审：${input.title}`, ownerRole: "技术负责人", priority: "high" },
      { title: `研发拆解：${input.title}`, ownerRole: "研发人员", priority: "high" },
      { title: `测试准备：${input.title}`, ownerRole: "测试人员", priority: "medium" }
    ]
  };
}

// 规则版"任务规划器"：在没有接真实模型时，按需求内容推理出任务依赖图（DAG）。
// 真实模型接入后由 planTasks 走 LLM，返回同样结构。
function mockTaskPlan({ input }) {
  const t = input.title;
  const text = `${input.title} ${input.background || ""} ${input.scope || ""} ${input.objective || ""} ${(input.affectedTeams || []).join(" ")} ${(input.dependencies || []).join(" ")}`.toLowerCase();
  const hasDesign = /设计|ui|界面|视觉|交互|原型|前端/.test(text) || (input.affectedTeams || []).some((x) => /设计/.test(x));
  const hasIntegration = /接口|集成|对接|第三方|供应商|支付|api|联调|迁移|数据/.test(text);
  const rounds = Math.min(Math.max(parseInt(input.iterations, 10) || 1, 1), 5);

  const tasks = [];
  const add = (o) => { tasks.push(o); return o.key; };

  // 研发先提可行方案 → 技术负责人评审（评审在研发实现之前）。
  const plan = add({ key: "plan", title: `方案设计：${t}`, ownerRole: "研发人员", priority: "high", stage: "plan", dependsOn: [] });
  const review = add({ key: "review", title: `技术方案评审：${t}`, ownerRole: "技术负责人", priority: "high", stage: "review", dependsOn: [plan] });
  let designKey = null;
  if (hasDesign) {
    designKey = add({ key: "design", title: `界面与交互设计：${t}`, ownerRole: "设计师", priority: "medium", stage: "design", dependsOn: [review] });
  }

  // 研发 ↔ 测试 迭代（默认 1 轮，可在任务板动态加轮）。
  let prevTest = null;
  for (let r = 1; r <= rounds; r++) {
    const devDeps = r === 1 ? (designKey ? [review, designKey] : [review]) : [prevTest];
    const devKey = add({ key: `dev${r}`, title: `研发(轮${r})：${t}`, ownerRole: "研发人员", priority: "high", stage: "dev", round: r, dependsOn: devDeps });
    const testKey = add({ key: `test${r}`, title: `测试(轮${r})：${t}`, ownerRole: "测试人员", priority: "high", stage: "test", round: r, dependsOn: [devKey] });
    prevTest = testKey;
  }

  let integ = null;
  if (hasIntegration) {
    integ = add({ key: "integration", title: `集成联调与部署准备：${t}`, ownerRole: "运维人员", priority: "medium", stage: "integration", dependsOn: [prevTest] });
  }

  const legal = add({ key: "legal", title: `法务合规审查：${t}`, ownerRole: "法务", priority: "medium", stage: "legal", dependsOn: [integ || prevTest] });
  add({ key: "release", title: `发布上线：${t}`, ownerRole: "发布负责人", priority: "high", stage: "release", dependsOn: [legal] });

  return { tasks };
}

function mockBlockerAnalysis({ input }) {
  const content = `${input.title} ${input.description}`.toLowerCase();
  let category = "general_blocker";
  if (content.includes("接口") || content.includes("协议")) {
    category = "api_definition_pending";
  } else if (content.includes("设计")) {
    category = "design_not_finalized";
  } else if (content.includes("环境")) {
    category = "environment_failure";
  } else if (content.includes("第三方") || content.includes("供应商")) {
    category = "external_dependency";
  }

  let severity = "low";
  if (Number(input.blockerAgeHours || 0) >= 24 || input.customerImpact === "high") {
    severity = "high";
  } else if (Number(input.blockerAgeHours || 0) >= 8 || input.customerImpact === "medium") {
    severity = "medium";
  }

  return {
    category,
    severity,
    summary: `阻塞已归类为 ${category}，当前风险等级 ${severity}。`,
    suggestedRecipients: ["产品经理（兼业务负责人）", "项目经理", "技术负责人"]
  };
}

function mockWeeklySummary({ projectName, reportingWindow, stats, blockedTasks }) {
  const blockedLines =
    blockedTasks.length === 0
      ? "无"
      : blockedTasks.map((task) => `- ${task.title}${task.blockerCategory ? `（${task.blockerCategory}）` : ""}`).join("\n");

  return {
    title: `${projectName} 周报 - ${reportingWindow || "当前周期"}`,
    body: [
      `# ${projectName} 周报`,
      "",
      `- 报告周期：${reportingWindow || "未指定"}`,
      `- 总任务数：${stats.total}`,
      `- 已完成：${stats.done}`,
      `- 进行中：${stats.open}`,
      `- 阻塞中：${stats.blocked}`,
      "",
      "## 当前阻塞",
      blockedLines,
      "",
      "## 下周重点",
      "- 关闭高优先级阻塞",
      "- 推进技术评审和监控接入",
      "",
      "## 待决策事项",
      stats.blocked > 0 ? "- 是否调整当前迭代优先级以处理阻塞" : "- 无"
    ].join("\n"),
    highlights: stats.blocked > 0 ? ["存在待升级阻塞"] : ["进度稳定"]
  };
}

function mockRagAnswer({ query, matches }) {
  const citations = matches.slice(0, 3).map((item) => item.id);
  const top = matches[0];
  return {
    answer: top
      ? `基于知识库《${top.title}》和相关命中文档，${top.summary}`
      : `知识库中没有直接命中“${query}”的内容。`,
    citations
  };
}

export class LlmService {
  constructor({ driver = "mock", baseUrl = null, apiKey = null, model = "mock-enterprise-agent", maxTokens = 4096, fetchImpl = globalThis.fetch } = {}) {
    this.driver = driver;
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.model = model;
    this.maxTokens = maxTokens;
    this.fetch = fetchImpl;
  }

  async callJsonTask({ systemPrompt, userPayload }) {
    if (this.driver === "mock") {
      throw new AppError("Mock driver should not call remote LLM endpoint", {
        code: "LLM_DRIVER_MISUSE",
        statusCode: 500
      });
    }

    if (!this.baseUrl || !this.apiKey || !this.fetch) {
      throw new AppError("LLM configuration is incomplete", {
        code: "LLM_CONFIG_MISSING",
        statusCode: 500
      });
    }

    if (this.driver === "anthropic") {
      return await this.callAnthropic({ systemPrompt, userPayload });
    }
    if (this.driver === "openai-compatible") {
      return await this.callOpenAiCompatible({ systemPrompt, userPayload });
    }

    throw new AppError(`Unsupported LLM driver: ${this.driver}`, {
      code: "UNSUPPORTED_LLM_DRIVER",
      statusCode: 500,
      details: { driver: this.driver }
    });
  }

  // 解析模型返回文本中的 JSON 对象，失败则抛出带原文的错误。
  parseJsonOrThrow(content) {
    const parsed = extractJsonObject(content);
    if (!parsed) {
      throw new AppError("Remote LLM response did not contain valid JSON", {
        code: "LLM_RESPONSE_INVALID",
        statusCode: 502,
        details: { content }
      });
    }
    return parsed;
  }

  async ensureOk(response) {
    if (!response.ok) {
      throw new AppError("Remote LLM request failed", {
        code: "LLM_PROVIDER_ERROR",
        statusCode: 502,
        details: { status: response.status, body: await response.text() }
      });
    }
  }

  // OpenAI 兼容端点：POST /chat/completions，Bearer 鉴权。
  async callOpenAiCompatible({ systemPrompt, userPayload }) {
    const response = await this.fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        messages: [
          { role: "system", content: `${systemPrompt}\n只返回 JSON，不要包含 markdown code fence。` },
          { role: "user", content: stringifyContext(userPayload) }
        ]
      })
    });
    await this.ensureOk(response);
    const payload = await response.json();
    return this.parseJsonOrThrow(payload?.choices?.[0]?.message?.content || "");
  }

  // 原生 Anthropic Messages API：POST /messages，x-api-key + anthropic-version 头。
  // 用 tool use（强制工具调用）拿结构化结果——返回的 tool_use.input 已是合法对象，
  // 无需再解析字符串，彻底规避模型把 JSON 包进代码块/夹带说明文字导致的解析失败。
  async callAnthropic({ systemPrompt, userPayload }) {
    const response = await this.fetch(`${this.baseUrl.replace(/\/$/, "")}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: this.maxTokens,
        temperature: 0.2,
        system: systemPrompt,
        tools: [
          {
            name: "emit_result",
            description: "把最终结果按 system 指定的字段结构通过本工具返回。",
            input_schema: { type: "object" }
          }
        ],
        tool_choice: { type: "tool", name: "emit_result" },
        messages: [
          { role: "user", content: stringifyContext(userPayload) }
        ]
      })
    });
    await this.ensureOk(response);
    const payload = await response.json();
    const blocks = Array.isArray(payload?.content) ? payload.content : [];
    const toolUse = blocks.find((b) => b.type === "tool_use" && b.name === "emit_result");
    if (toolUse && toolUse.input && typeof toolUse.input === "object") {
      return toolUse.input;
    }
    // 兜底：极少数情况下没有走工具，回退到文本里抽 JSON。
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("");
    return this.parseJsonOrThrow(text);
  }

  async draftRequirement({ input, knowledgeHits, actorRole }) {
    if (this.driver === "mock") {
      return mockRequirementDraft({ input, knowledgeHits, actorRole });
    }

    return await this.callJsonTask({
      systemPrompt: [
        "你是企业内部需求协同 Agent，根据输入和知识库片段生成一份 PRD 草稿。",
        "严格只返回如下结构的 JSON，不要任何额外字段：",
        '{ "title": "PRD 标题（字符串）", "body": "PRD 正文，单个 Markdown 字符串，含背景/目标/范围/验收标准/风险/依赖等小节" }',
        "body 必须是一个字符串，不能拆成嵌套对象或数组；内容简明扼要，避免冗长。"
      ].join("\n"),
      userPayload: {
        task: "draft_requirement",
        actorRole,
        actorRoleLabel: roleLabel(actorRole),
        requirement: input,
        knowledgeHits
      }
    });
  }

  // 让 Agent 规划任务及其依赖关系（DAG）。返回 { tasks: [{ key, title, ownerRole, priority, stage, round?, dependsOn:[key] }] }。
  // pastExperiences：从长期记忆召回的过往类似需求的 bug/修复/决策，供 Agent 预判风险、加预防性任务。
  async planTasks({ input, knowledgeHits, pastExperiences = [] }) {
    if (this.driver === "mock") {
      return mockTaskPlan({ input });
    }

    const lines = [
      "你是企业研发项目编排 Agent。根据需求，规划完成它所需的任务，并思考任务之间的先后依赖关系，输出一张有向依赖图（DAG）。",
      "可用负责角色（ownerRole 必须取其一的中文名）：研发人员、技术负责人、测试人员、设计师、运维人员、法务、发布负责人。",
      "重要：PRD 已由产品经理通过需求受理自动生成，不要再单列“撰写 PRD/PRD 草稿”之类的任务；任务链直接从技术方案/评审开始。",
      "依赖原则（举例，不限于此，需结合具体需求推理）：",
      "- 研发人员先产出技术可行方案，技术负责人评审通过后才能开始研发实现；",
      "- 涉及界面/交互时，设计需在研发实现前完成；",
      "- 测试依赖对应的研发完成；可有多轮研发↔测试迭代；",
      "- 涉及第三方/接口/数据迁移时，需要集成联调，且应在测试之后、发布之前；",
      "- 法务合规审查应在发布之前；发布是最后一步，依赖所有前置完成。",
      "输出 JSON：{ \"tasks\": [ { \"key\":\"唯一短标识\", \"title\":\"任务标题\", \"ownerRole\":\"角色中文名\", \"priority\":\"high|medium|low\", \"stage\":\"plan|review|design|dev|test|integration|legal|release\", \"round\":数字(仅dev/test需要), \"dependsOn\":[\"前置任务的key\"] } ] }。",
      "key 必须唯一；dependsOn 只能引用已出现的 key；不要出现环。"
    ];
    if (pastExperiences.length > 0) {
      lines.push("下面是过往类似需求沉淀的历史经验（长期记忆）。请据此预判风险，在合适位置加入预防性任务（如针对历史 bug 的专项测试/校验），并可在任务标题里点明缘由。");
    }
    return await this.callJsonTask({
      systemPrompt: lines.join("\n"),
      userPayload: {
        task: "plan_tasks",
        requirement: input,
        knowledgeHits,
        pastExperiences
      }
    });
  }

  // 给一条记忆（bug/修复/决策）抽取 1-5 个标签，便于长期记忆跨链召回。
  async extractMemoryTags({ content }) {
    if (this.driver === "mock") {
      return { tags: [] };
    }
    return await this.callJsonTask({
      systemPrompt: [
        "你给一条研发记忆（bug/修复/决策说明）抽取 1-5 个简短主题标签，便于日后检索类似经验。",
        "严格只返回 JSON：{ \"tags\": [\"标签1\", \"标签2\"] }。标签用中文或常见英文术语，简短（2-6 字）。"
      ].join("\n"),
      userPayload: { task: "extract_memory_tags", content }
    });
  }

  // 把用户对代码的自然语言描述映射到候选标签集中最相关的若干标签。
  // mock 时返回空（由调用方回退到关键词匹配）。
  async selectCodeTags({ query, allTags }) {
    if (this.driver === "mock") {
      return { tags: [] };
    }
    return await this.callJsonTask({
      systemPrompt: [
        "你是代码检索助手。用户用自然语言描述他想找的代码，你从给定的候选标签里挑出最相关的 1-5 个标签。",
        "严格只返回 JSON：{ \"tags\": [\"标签1\", \"标签2\"] }。标签必须来自候选集，不要新造。"
      ].join("\n"),
      userPayload: { task: "select_code_tags", query, candidateTags: allTags }
    });
  }

  async analyzeBlocker({ input, knowledgeHits }) {
    if (this.driver === "mock") {
      return mockBlockerAnalysis({ input, knowledgeHits });
    }

    return await this.callJsonTask({
      systemPrompt: [
        "你是企业内部阻塞升级 Agent。严格只返回如下 JSON：",
        '{ "category": "阻塞分类(字符串)", "severity": "high|medium|low", "summary": "一句话摘要", "suggestedRecipients": ["建议通知的角色中文名"] }'
      ].join("\n"),
      userPayload: {
        task: "analyze_blocker",
        blocker: input,
        knowledgeHits
      }
    });
  }

  async summarizeWeeklyReport({ projectName, reportingWindow, stats, blockedTasks, tasks, knowledgeHits }) {
    if (this.driver === "mock") {
      return mockWeeklySummary({ projectName, reportingWindow, stats, blockedTasks, tasks, knowledgeHits });
    }

    return await this.callJsonTask({
      systemPrompt: [
        "你是企业项目周报 Agent。严格只返回如下 JSON：",
        '{ "title": "周报标题", "body": "周报正文，单个 Markdown 字符串", "highlights": ["要点字符串"] }',
        "body 必须是一个字符串，不要嵌套对象。"
      ].join("\n"),
      userPayload: {
        task: "summarize_weekly_report",
        projectName,
        reportingWindow,
        stats,
        blockedTasks,
        tasks,
        knowledgeHits
      }
    });
  }

  async answerWithContext({ query, matches }) {
    if (this.driver === "mock") {
      return mockRagAnswer({ query, matches });
    }

    return await this.callJsonTask({
      systemPrompt: [
        "你是企业知识助理，只能根据提供的知识片段回答。严格只返回如下 JSON：",
        '{ "answer": "回答字符串", "citations": ["引用的知识片段 id"] }'
      ].join("\n"),
      userPayload: {
        task: "answer_with_context",
        query,
        matches
      }
    });
  }
}
