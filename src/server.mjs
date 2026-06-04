import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { BadRequestError, NotFoundError, AuthenticationError, toErrorResponse } from "./core/errors.mjs";
import { PERMISSIONS, assertPermission, roleLabel, hasPermission, ROLE_LABELS } from "./core/permissions.mjs";
import { validateSchema } from "./core/schema.mjs";
import { createPlatform } from "./platform.mjs";
import { demoRequests } from "./sample-data/demo-requests.mjs";
import { workflowFields, buildInput } from "./core/workflow-fields.mjs";
import { createSeedUsers } from "./sample-data/users.mjs";
import { workflowExamples } from "./sample-data/workflow-examples.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexHtmlPath = path.join(__dirname, "web", "index.html");

// demoRequests 按 workflowId 索引，供前端「填充示例」使用。
const demoInputsByWorkflow = Object.fromEntries(
  demoRequests.map((req) => [req.workflowId, req.input])
);

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3100);

function json(res, statusCode, payload) {
  res.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload, null, 2));
}

const loginRequestSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    username: { type: "string", required: true, minLength: 1 },
    password: { type: "string", required: true, minLength: 1 }
  }
};

const approvalDecisionSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    notes: { type: "string", minLength: 1, nullable: true }
  }
};

const ragQuerySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    query: { type: "string", required: true, minLength: 1 },
    tags: {
      type: "array",
      items: { type: "string", minLength: 1 }
    },
    limit: { type: "number", integer: true, min: 1, max: 10 }
  }
};

const jiraProjectCreateSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    key: { type: "string", required: true, minLength: 2, maxLength: 10 },
    name: { type: "string", required: true, minLength: 1, maxLength: 80 },
    description: { type: "string", minLength: 1, nullable: true },
    projectTypeKey: {
      type: "string",
      required: true,
      enum: ["business", "software", "service_desk"]
    },
    projectTemplateKey: { type: "string", required: true, minLength: 1 },
    leadAccountId: { type: "string", minLength: 1 },
    url: { type: "string", minLength: 1 },
    assigneeType: {
      type: "string",
      enum: ["PROJECT_LEAD", "UNASSIGNED"]
    },
    avatarId: { type: "number", integer: true, min: 1 },
    categoryId: { type: "number", integer: true, min: 1 },
    issueSecurityScheme: { type: "number", integer: true, min: 1 },
    notificationScheme: { type: "number", integer: true, min: 1 },
    permissionScheme: { type: "number", integer: true, min: 1 }
  }
};

const jiraProjectUpdateSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    key: { type: "string", minLength: 2, maxLength: 10 },
    name: { type: "string", minLength: 1, maxLength: 80 },
    description: { type: "string", nullable: true },
    projectTypeKey: {
      type: "string",
      enum: ["business", "software", "service_desk"]
    },
    projectTemplateKey: { type: "string", minLength: 1 },
    leadAccountId: { type: "string", minLength: 1 },
    url: { type: "string", nullable: true },
    assigneeType: {
      type: "string",
      enum: ["PROJECT_LEAD", "UNASSIGNED"]
    },
    avatarId: { type: "number", integer: true, min: 1 },
    categoryId: { type: "number", integer: true, min: 1 },
    issueSecurityScheme: { type: "number", integer: true, min: 1 },
    notificationScheme: { type: "number", integer: true, min: 1 },
    permissionScheme: { type: "number", integer: true, min: 1 }
  }
};

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) {
    return {};
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BadRequestError("Invalid JSON body", [
      { path: "request.body", message: "must be valid JSON" }
    ]);
  }
}

function hasAnyDefinedValue(payload) {
  return Object.values(payload).some((value) => value !== undefined);
}

async function runDemo() {
  const platform = createPlatform({
    persistence: {
      driver: "memory"
    }
  });
  for (const request of demoRequests) {
    const result = await platform.runWorkflow(request);
    console.log(JSON.stringify(result, null, 2));
  }
}

if (process.argv.includes("--demo")) {
  await runDemo();
  process.exit(0);
}

let platform = createPlatform();

// ---- 浏览器可查看的运行日志 ----
// 环形缓冲区 + SSE 实时推送。日志来源：HTTP 请求行 + 审计事件（Agent 每一步动作）。
const LOG_BUFFER_MAX = 500;
const logBuffer = [];
const sseClients = new Set();
let logSeq = 0;

function pushLog(entry) {
  const line = { seq: ++logSeq, at: new Date().toISOString(), ...entry };
  logBuffer.push(line);
  if (logBuffer.length > LOG_BUFFER_MAX) logBuffer.shift();
  const payload = `data: ${JSON.stringify(line)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
  return line;
}

// 审计事件即 Agent 运行日志，订阅后实时入流。
platform.subscribeAuditEvents((event) => {
  pushLog({
    kind: "audit",
    level: String(event.type || "").includes("failed") ? "error" : "info",
    type: event.type,
    workflowId: event.workflowId || null,
    actor: event.actorUsername || event.actorRole || null,
    detail: event
  });
});

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header) {
    return null;
  }
  if (!header.startsWith("Bearer ")) {
    throw new AuthenticationError("Authorization header must use Bearer token", {
      code: "AUTH_INVALID_HEADER",
      statusCode: 401
    });
  }
  return header.slice("Bearer ".length).trim();
}

async function authenticate(req, { required = true } = {}) {
  const token = extractBearerToken(req);
  if (!token) {
    if (required) {
      throw new AuthenticationError();
    }
    return null;
  }
  return await platform.authenticateToken(token);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathParts = url.pathname.split("/").filter(Boolean);

  // 记录每个 HTTP 请求（排除日志流自身，避免噪音）。
  const reqStart = Date.now();
  if (url.pathname !== "/api/logs/stream") {
    res.on("finish", () => {
      pushLog({
        kind: "http",
        level: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
        method: req.method,
        path: url.pathname,
        status: res.statusCode,
        durationMs: Date.now() - reqStart
      });
    });
  }

  try {
    if (req.method === "GET" && url.pathname === "/health") {
      return json(res, 200, { status: "ok" });
    }

    // Web 控制台首页
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = fs.readFileSync(indexHtmlPath, "utf8");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache, no-store, must-revalidate"
      });
      return res.end(html);
    }

    // 前端引导数据（账号、工作流、字段、示例）——无需鉴权，供登录前渲染。
    if (req.method === "GET" && url.pathname === "/api/ui/meta") {
      const seedUsers = createSeedUsers();
      const workflowList = platform.listWorkflows();
      // 每个工作流允许哪些账号运行（依据角色权限），供前端在权限报错时给出建议。
      const allowedAccounts = Object.fromEntries(
        workflowList.map((w) => [
          w.id,
          seedUsers
            .filter((u) => hasPermission(u.role, w.permission))
            .map((u) => ({ username: u.username, roleLabel: roleLabel(u.role) }))
        ])
      );
      return json(res, 200, {
        users: seedUsers.map((u) => ({
          username: u.username,
          displayName: u.displayName,
          role: u.role,
          roleLabel: roleLabel(u.role),
          groupId: u.groupId || null,
          groupName: u.groupName || null,
          password: u.password
        })),
        workflows: workflowList,
        fields: workflowFields,
        demos: demoInputsByWorkflow,
        examples: workflowExamples,
        allowedAccounts,
        roleLabels: ROLE_LABELS
      });
    }

    // 最近的运行日志（环形缓冲区快照）。
    if (req.method === "GET" && url.pathname === "/api/logs") {
      await authenticate(req);
      return json(res, 200, { logs: logBuffer });
    }

    // 运行日志实时流（SSE）。EventSource 无法设置请求头，故支持 ?token= 传参鉴权。
    if (req.method === "GET" && url.pathname === "/api/logs/stream") {
      const token = url.searchParams.get("token") || extractBearerToken(req);
      if (!token) throw new AuthenticationError();
      await platform.authenticateToken(token);

      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        connection: "keep-alive"
      });
      res.write(`retry: 3000\n\n`);
      // 先补发缓冲区里已有的日志，便于刚连上就能看到上下文。
      for (const line of logBuffer.slice(-100)) {
        res.write(`data: ${JSON.stringify(line)}\n\n`);
      }
      sseClients.add(res);
      const heartbeat = setInterval(() => {
        try {
          res.write(`: ping\n\n`);
        } catch {
          /* ignore */
        }
      }, 25000);
      req.on("close", () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
      });
      return; // 保持连接打开
    }

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      const payload = await readJson(req);
      validateSchema(payload, loginRequestSchema, "request");
      const session = await platform.login({
        ...payload,
        ipAddress: req.socket.remoteAddress || null,
        userAgent: req.headers["user-agent"] || null
      });
      return json(res, 200, session);
    }

    if (req.method === "GET" && url.pathname === "/api/auth/me") {
      const auth = await authenticate(req);
      return json(res, 200, {
        user: auth.user,
        session: auth.session
      });
    }

    if (req.method === "POST" && url.pathname === "/api/auth/logout") {
      const auth = await authenticate(req);
      await platform.logoutToken(auth.token);
      return json(res, 200, { status: "logged_out" });
    }

    if (req.method === "GET" && url.pathname === "/api/workflows") {
      await authenticate(req);
      return json(res, 200, { workflows: platform.listWorkflows() });
    }

    if (req.method === "GET" && url.pathname === "/api/knowledge") {
      const auth = await authenticate(req);
      assertPermission(auth.user.role, PERMISSIONS.KNOWLEDGE_SEARCH);
      return json(res, 200, {
        query: url.searchParams.get("q") || "",
        results: platform.searchKnowledge(url.searchParams.get("q") || "")
      });
    }

    if (req.method === "POST" && url.pathname === "/api/rag/query") {
      const auth = await authenticate(req);
      assertPermission(auth.user.role, PERMISSIONS.KNOWLEDGE_SEARCH);
      const payload = await readJson(req);
      validateSchema(payload, ragQuerySchema, "request");
      const result = await platform.queryKnowledge(payload.query, {
        tags: payload.tags || [],
        limit: payload.limit || 5
      });
      return json(res, 200, result);
    }

    if (req.method === "GET" && url.pathname === "/api/audit") {
      await authenticate(req);
      return json(res, 200, { events: await platform.getAuditTrail() });
    }

    if (req.method === "GET" && url.pathname === "/api/metrics") {
      await authenticate(req);
      return json(res, 200, { metrics: await platform.getMetrics() });
    }

    if (req.method === "GET" && url.pathname === "/api/state") {
      await authenticate(req);
      return json(res, 200, await platform.getState());
    }

    // 代码检索：列出所有标签 / 按自然语言描述检索代码模块及接口。
    if (req.method === "GET" && url.pathname === "/api/code/tags") {
      await authenticate(req);
      return json(res, 200, { tags: platform.listCodeTags() });
    }
    if (req.method === "POST" && url.pathname === "/api/code/search") {
      await authenticate(req);
      const payload = await readJson(req);
      const result = await platform.searchCode(payload.query || "", {
        tags: payload.tags || [],
        limit: payload.limit || 8
      });
      return json(res, 200, result);
    }

    // 任务板：列出任务（任何登录用户可见）。支持 ?status= 与 ?projectName= 过滤。
    if (req.method === "GET" && url.pathname === "/api/tasks") {
      const auth = await authenticate(req);
      const filter = {};
      if (url.searchParams.get("status")) filter.status = url.searchParams.get("status");
      if (url.searchParams.get("projectName")) filter.projectName = url.searchParams.get("projectName");
      return json(res, 200, { tasks: await platform.listTasks({ filter, actorUserId: auth.user.userId }) });
    }

    // 任务认领 / 完成 / 释放
    if (pathParts[0] === "api" && pathParts[1] === "tasks" && pathParts[2] && req.method === "POST") {
      const auth = await authenticate(req);
      const taskId = decodeURIComponent(pathParts[2]);
      const action = pathParts[3];
      if (action === "claim") {
        return json(res, 200, { task: await platform.claimTask({ actor: auth.user, taskId }) });
      }
      if (action === "complete") {
        const body = await readJson(req);
        return json(res, 200, { task: await platform.completeTask({ actor: auth.user, taskId, note: body.note || "", tags: body.tags || [] }) });
      }
      if (action === "release") {
        return json(res, 200, { task: await platform.releaseTask({ actor: auth.user, taskId }) });
      }
      if (action === "unblock") {
        return json(res, 200, { task: await platform.unblockTask({ actor: auth.user, taskId }) });
      }
      if (action === "add-round") {
        return json(res, 200, await platform.addReviewRound({ actor: auth.user, taskId }));
      }
      if (action === "note") {
        const body = await readJson(req);
        return json(res, 200, { memory: await platform.addTaskNote({ actor: auth.user, taskId, content: body.content || "", work: body.work, advice: body.advice, kind: body.kind, tags: body.tags || [] }) });
      }
    }

    // 短期记忆：某条链的全部记忆（仅项目参与者可读）。
    if (req.method === "GET" && pathParts[0] === "api" && pathParts[1] === "chains" && pathParts[2] && pathParts[3] === "memory") {
      const auth = await authenticate(req);
      const chainId = decodeURIComponent(pathParts[2]);
      return json(res, 200, { memories: await platform.recallChainMemory(chainId, auth.user) });
    }

    // 项目参与者：列出 / 添加（仅现有参与者可添加，可跨组）。
    if (pathParts[0] === "api" && pathParts[1] === "projects" && pathParts[2] && pathParts[3] === "members") {
      const auth = await authenticate(req);
      const projectName = decodeURIComponent(pathParts[2]);
      if (req.method === "GET") {
        return json(res, 200, { members: await platform.listProjectMembers({ actor: auth.user, projectName }) });
      }
      if (req.method === "POST") {
        const body = await readJson(req);
        return json(res, 200, { member: await platform.addProjectMember({ actor: auth.user, projectName, username: body.username }) });
      }
    }

    // 全局经验：列出 / 录入不挂任务的组织级长期记忆。
    if (req.method === "GET" && url.pathname === "/api/memory/global") {
      await authenticate(req);
      return json(res, 200, { memories: await platform.listGlobalMemories() });
    }
    if (req.method === "POST" && url.pathname === "/api/memory/global") {
      const auth = await authenticate(req);
      const body = await readJson(req);
      return json(res, 200, { memory: await platform.addGlobalMemory({ actor: auth.user, content: body.content || "", tags: body.tags || [], kind: body.kind || "policy" }) });
    }

    // 编辑/删除自己的记忆（作者校验在 platform 层）。
    if (pathParts[0] === "api" && pathParts[1] === "memory" && pathParts[2] &&
        !["global", "search", "recall"].includes(pathParts[2])) {
      const memoryId = decodeURIComponent(pathParts[2]);
      if (req.method === "PATCH") {
        const auth = await authenticate(req);
        const body = await readJson(req);
        return json(res, 200, { memory: await platform.updateMemory({ actor: auth.user, memoryId, content: body.content, work: body.work, advice: body.advice, tags: body.tags }) });
      }
      if (req.method === "DELETE") {
        const auth = await authenticate(req);
        return json(res, 200, await platform.deleteMemory({ actor: auth.user, memoryId }));
      }
    }

    // 记忆查询：按关键词搜全部记忆（短期+长期），可指定 chainId 加权。
    if (req.method === "POST" && url.pathname === "/api/memory/search") {
      const auth = await authenticate(req);
      const body = await readJson(req);
      return json(res, 200, {
        memories: await platform.searchMemory({ query: body.query || "", chainId: body.chainId || null, actorUserId: auth.user.userId, limit: body.limit || 30 })
      });
    }

    // 长期记忆：跨链按相似度召回历史经验。
    if (req.method === "POST" && url.pathname === "/api/memory/recall") {
      await authenticate(req);
      const body = await readJson(req);
      return json(res, 200, {
        memories: await platform.recallRelevantMemory({
          query: body.query || "",
          tags: body.tags || [],
          excludeChainId: body.excludeChainId || null,
          limit: body.limit || 6
        })
      });
    }

    if (req.method === "POST" && url.pathname === "/api/run") {
      const auth = await authenticate(req);
      const payload = await readJson(req);
      // 前端表单走 formValues（字符串/布尔），后端按字段类型转换为 input。
      // 直接调用 API 仍可传完整的 input。
      const input = payload.formValues
        ? buildInput(payload.workflowId, payload.formValues)
        : (payload.input || {});
      const result = await platform.runWorkflow({
        workflowId: payload.workflowId,
        input,
        actorRole: auth.user.role,
        actorUserId: auth.user.userId,
        actorUsername: auth.user.username,
        actorDisplayName: auth.user.displayName,
        ...(auth.user.groupId ? { actorGroupId: auth.user.groupId, actorGroupName: auth.user.groupName } : {}),
        metadata: {
          ...(payload.metadata || {}),
          authenticatedUserId: auth.user.userId,
          authenticatedUsername: auth.user.username
        }
      });
      return json(res, 200, result);
    }

    if (pathParts[0] === "api" && pathParts[1] === "integrations" && pathParts[2] === "jira" && pathParts[3] === "projects") {
      const auth = await authenticate(req);

      if (req.method === "POST" && pathParts.length === 4) {
        const payload = await readJson(req);
        validateSchema(payload, jiraProjectCreateSchema, "request");
        const project = await platform.createJiraProject({
          actor: auth.user,
          payload
        });
        return json(res, 200, { project });
      }

      if ((req.method === "PUT" || req.method === "PATCH") && pathParts[4]) {
        const payload = await readJson(req);
        validateSchema(payload, jiraProjectUpdateSchema, "request");
        if (!hasAnyDefinedValue(payload)) {
          throw new BadRequestError("At least one Jira project field must be provided", [
            { path: "request", message: "must contain at least one updatable field" }
          ]);
        }
        const project = await platform.updateJiraProject({
          actor: auth.user,
          projectIdOrKey: decodeURIComponent(pathParts[4]),
          patch: payload
        });
        return json(res, 200, { project });
      }
    }

    if (req.method === "GET" && url.pathname === "/api/approvals") {
      const auth = await authenticate(req);
      const approvals = await platform.listApprovals({
        actor: auth.user,
        filter: {
          ...(url.searchParams.get("status") ? { status: url.searchParams.get("status") } : {}),
          ...(url.searchParams.get("itemType") ? { itemType: url.searchParams.get("itemType") } : {})
        }
      });
      return json(res, 200, { approvals });
    }

    if (pathParts[0] === "api" && pathParts[1] === "approvals" && pathParts[2]) {
      const auth = await authenticate(req);
      const approvalId = pathParts[2];

      if (req.method === "GET" && pathParts.length === 3) {
        const approval = await platform.getApproval({
          actor: auth.user,
          approvalId
        });
        return json(res, 200, { approval });
      }

      if (req.method === "POST" && pathParts[3] === "approve") {
        const payload = await readJson(req);
        validateSchema(payload, approvalDecisionSchema, "request");
        const approval = await platform.approveApproval({
          actor: auth.user,
          approvalId,
          notes: payload.notes || ""
        });
        return json(res, 200, { approval });
      }

      if (req.method === "POST" && pathParts[3] === "reject") {
        const payload = await readJson(req);
        validateSchema(payload, approvalDecisionSchema, "request");
        const approval = await platform.rejectApproval({
          actor: auth.user,
          approvalId,
          notes: payload.notes || ""
        });
        return json(res, 200, { approval });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/reset") {
      await authenticate(req);
      await platform.resetState();
      return json(res, 200, { status: "reset" });
    }

    throw new NotFoundError("Route not found", { method: req.method, path: url.pathname });
  } catch (error) {
    const response = toErrorResponse(error);
    return json(res, response.statusCode, response.body);
  }
});

server.on("error", (error) => {
  console.error(`Failed to start server on ${host}:${port}: ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`Agent-company listening on http://${host}:${port}`);
});
