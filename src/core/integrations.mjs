import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { AppError } from "./errors.mjs";

const execFileAsync = promisify(execFile);

function basicAuthHeader(email, apiToken) {
  return `Basic ${Buffer.from(`${email}:${apiToken}`).toString("base64")}`;
}

function isUnsetLike(value, placeholderPatterns = []) {
  if (!value) {
    return true;
  }

  return placeholderPatterns.some((pattern) => pattern.test(String(value)));
}

export class NoopJiraAdapter {
  async createIssue(task) {
    return {
      synced: false,
      driver: "noop",
      reason: "Jira adapter is not configured",
      title: task.title
    };
  }

  async updateIssue(task, patch) {
    return {
      synced: false,
      driver: "noop",
      reason: "Jira adapter is not configured",
      taskId: task.taskId,
      patch
    };
  }

  async createProject(project) {
    return {
      synced: false,
      driver: "noop",
      reason: "Jira adapter is not configured",
      projectKey: project.key,
      projectName: project.name
    };
  }

  async updateProject(projectIdOrKey, patch) {
    return {
      synced: false,
      driver: "noop",
      reason: "Jira adapter is not configured",
      projectIdOrKey,
      patch
    };
  }
}

export class MisconfiguredJiraAdapter {
  constructor({ missingFields = [] } = {}) {
    this.missingFields = missingFields;
  }

  response(task, patch) {
    return {
      synced: false,
      driver: "jira-rest",
      reason: "Jira adapter configuration is incomplete",
      missingFields: this.missingFields,
      taskId: task.taskId,
      title: patch?.title || task.title
    };
  }

  async createIssue(task) {
    return this.response(task);
  }

  async updateIssue(task, patch) {
    return this.response(task, patch);
  }

  async createProject(project) {
    return {
      synced: false,
      driver: "jira-rest",
      reason: "Jira adapter configuration is incomplete",
      missingFields: this.missingFields,
      projectKey: project.key,
      projectName: project.name
    };
  }

  async updateProject(projectIdOrKey, patch) {
    return {
      synced: false,
      driver: "jira-rest",
      reason: "Jira adapter configuration is incomplete",
      missingFields: this.missingFields,
      projectIdOrKey,
      patch
    };
  }
}

export class JiraRestAdapter {
  constructor({ baseUrl, email, apiToken, projectKey, issueType = "Task", fetchImpl = globalThis.fetch } = {}) {
    this.baseUrl = baseUrl;
    this.email = email;
    this.apiToken = apiToken;
    this.projectKey = projectKey;
    this.issueType = issueType;
    this.fetch = fetchImpl;
    this.cachedCurrentUser = null;
  }

  headers() {
    return {
      accept: "application/json",
      "content-type": "application/json",
      authorization: basicAuthHeader(this.email, this.apiToken)
    };
  }

  async requestJson(path, { method = "GET", body = null, allowNoContent = false } = {}, errorCode, errorMessage) {
    const response = await this.fetch(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers: this.headers(),
      ...(body ? { body: JSON.stringify(body) } : {})
    });

    if (!response.ok) {
      throw new AppError(errorMessage, {
        code: errorCode,
        statusCode: 502,
        details: {
          status: response.status,
          body: await response.text()
        }
      });
    }

    if (allowNoContent && response.status === 204) {
      return null;
    }

    return await response.json();
  }

  async getCurrentUser() {
    if (!this.cachedCurrentUser) {
      this.cachedCurrentUser = await this.requestJson(
        "/rest/api/3/myself",
        { method: "GET" },
        "JIRA_MYSELF_FAILED",
        "Jira current user lookup failed"
      );
    }
    return this.cachedCurrentUser;
  }

  async createIssue(task) {
    const payload = await this.requestJson(
      "/rest/api/3/issue",
      {
        method: "POST",
        body: {
          fields: {
            project: { key: this.projectKey },
            summary: task.title,
            description: {
              type: "doc",
              version: 1,
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: `项目：${task.projectName || "未命名项目"}；负责人角色：${task.ownerRole || "未指定"}；优先级：${task.priority || "未指定"}`
                    }
                  ]
                }
              ]
            },
            issuetype: { name: this.issueType }
          }
        }
      },
      "JIRA_SYNC_FAILED",
      "Jira create issue failed"
    );

    return {
      synced: true,
      driver: "jira-rest",
      issueId: payload.id,
      issueKey: payload.key,
      issueUrl: payload.self
    };
  }

  async updateIssue(task, patch) {
    const issueKey = task.integrations?.jira?.issueKey;
    if (!issueKey) {
      return await this.createIssue({
        ...task,
        ...patch
      });
    }

    await this.requestJson(
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}`,
      {
        method: "PUT",
        body: {
          fields: {
            summary: patch.title || task.title
          }
        },
        allowNoContent: true
      },
      "JIRA_SYNC_FAILED",
      "Jira update issue failed"
    );

    return {
      synced: true,
      driver: "jira-rest",
      issueKey
    };
  }

  async createProject(project) {
    const leadAccountId = project.leadAccountId || (await this.getCurrentUser()).accountId;
    const payload = await this.requestJson(
      "/rest/api/3/project",
      {
        method: "POST",
        body: {
          assigneeType: project.assigneeType || "PROJECT_LEAD",
          ...(project.avatarId !== undefined ? { avatarId: project.avatarId } : {}),
          ...(project.categoryId !== undefined ? { categoryId: project.categoryId } : {}),
          ...(project.description ? { description: project.description } : {}),
          ...(project.issueSecurityScheme !== undefined ? { issueSecurityScheme: project.issueSecurityScheme } : {}),
          key: project.key,
          leadAccountId,
          name: project.name,
          ...(project.notificationScheme !== undefined ? { notificationScheme: project.notificationScheme } : {}),
          ...(project.permissionScheme !== undefined ? { permissionScheme: project.permissionScheme } : {}),
          projectTemplateKey: project.projectTemplateKey,
          projectTypeKey: project.projectTypeKey,
          ...(project.url ? { url: project.url } : {})
        }
      },
      "JIRA_PROJECT_CREATE_FAILED",
      "Jira create project failed"
    );

    return {
      synced: true,
      driver: "jira-rest",
      projectId: payload.id,
      projectKey: payload.key,
      projectName: payload.name,
      self: payload.self,
      leadAccountId
    };
  }

  async updateProject(projectIdOrKey, patch) {
    const payload = await this.requestJson(
      `/rest/api/3/project/${encodeURIComponent(projectIdOrKey)}`,
      {
        method: "PUT",
        body: {
          ...(patch.assigneeType ? { assigneeType: patch.assigneeType } : {}),
          ...(patch.avatarId !== undefined ? { avatarId: patch.avatarId } : {}),
          ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.issueSecurityScheme !== undefined ? { issueSecurityScheme: patch.issueSecurityScheme } : {}),
          ...(patch.key ? { key: patch.key } : {}),
          ...(patch.leadAccountId ? { leadAccountId: patch.leadAccountId } : {}),
          ...(patch.name ? { name: patch.name } : {}),
          ...(patch.notificationScheme !== undefined ? { notificationScheme: patch.notificationScheme } : {}),
          ...(patch.permissionScheme !== undefined ? { permissionScheme: patch.permissionScheme } : {}),
          ...(patch.projectTemplateKey ? { projectTemplateKey: patch.projectTemplateKey } : {}),
          ...(patch.projectTypeKey ? { projectTypeKey: patch.projectTypeKey } : {}),
          ...(patch.url !== undefined ? { url: patch.url } : {})
        }
      },
      "JIRA_PROJECT_UPDATE_FAILED",
      "Jira update project failed"
    );

    return {
      synced: true,
      driver: "jira-rest",
      projectId: payload?.id || null,
      projectKey: payload?.key || patch.key || projectIdOrKey,
      projectName: payload?.name || patch.name || null,
      self: payload?.self || null
    };
  }
}

export class NoopFeishuAdapter {
  async send(notification) {
    return {
      synced: false,
      driver: "noop",
      reason: "Feishu adapter is not configured",
      subject: notification.subject
    };
  }
}

export class FeishuWebhookAdapter {
  constructor({ webhookUrl, fetchImpl = globalThis.fetch } = {}) {
    this.webhookUrl = webhookUrl;
    this.fetch = fetchImpl;
  }

  async send(notification) {
    const text = [
      `主题：${notification.subject || "未命名通知"}`,
      `渠道：${notification.channel || "default"}`,
      `接收方：${(notification.recipients || []).join("、") || "未指定"}`,
      "",
      notification.message || ""
    ].join("\n");

    const response = await this.fetch(this.webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        msg_type: "text",
        content: {
          text
        }
      })
    });

    if (!response.ok) {
      throw new AppError("Feishu notification failed", {
        code: "FEISHU_SYNC_FAILED",
        statusCode: 502,
        details: {
          status: response.status,
          body: await response.text()
        }
      });
    }

    return {
      synced: true,
      driver: "feishu-webhook",
      webhookUrl: this.webhookUrl
    };
  }
}

// 通过本机已登录的 lark-cli 把通知发到飞书（私聊指定 open_id 或群 chat_id）。
// 目标在 .env 配置：LARK_NOTIFY_USER_ID=ou_xxx 或 LARK_NOTIFY_CHAT_ID=oc_xxx（二选一）。
export class LarkCliNotificationAdapter {
  constructor({ userId, chatId, bin = "lark-cli", identity = "bot", execImpl = execFileAsync } = {}) {
    this.userId = userId;
    this.chatId = chatId;
    this.bin = bin;
    this.identity = identity;
    this.exec = execImpl;
  }

  formatText(notification) {
    return [
      `📌 ${notification.subject || "未命名通知"}`,
      `渠道：${notification.channel || "default"}`,
      `接收方：${(notification.recipients || []).join("、") || "未指定"}`,
      "",
      notification.message || ""
    ].join("\n");
  }

  async send(notification) {
    const target = this.chatId
      ? ["--chat-id", this.chatId]
      : this.userId
        ? ["--user-id", this.userId]
        : null;
    if (!target) {
      throw new AppError("Lark notify target not configured", {
        code: "LARK_TARGET_MISSING",
        statusCode: 500,
        details: { hint: "设置 LARK_NOTIFY_USER_ID 或 LARK_NOTIFY_CHAT_ID" }
      });
    }

    const args = [
      "im",
      "+messages-send",
      ...target,
      "--text",
      this.formatText(notification),
      "--as",
      this.identity,
      "--format",
      "json"
    ];

    let stdout;
    try {
      ({ stdout } = await this.exec(this.bin, args, { maxBuffer: 1024 * 1024 }));
    } catch (error) {
      throw new AppError("Lark CLI notification failed", {
        code: "LARK_SYNC_FAILED",
        statusCode: 502,
        details: { message: error.message, stderr: error.stderr, stdout: error.stdout }
      });
    }

    let payload = {};
    try {
      payload = JSON.parse(stdout);
    } catch {
      // 非 JSON 输出按成功处理（极少数情况），但记录原文
    }
    const messageId = payload?.data?.message_id;
    if (payload && payload.ok === false) {
      throw new AppError("Lark CLI notification rejected", {
        code: "LARK_SYNC_FAILED",
        statusCode: 502,
        details: { payload }
      });
    }

    return {
      synced: true,
      driver: "lark-cli",
      target: this.chatId ? { chatId: this.chatId } : { userId: this.userId },
      messageId
    };
  }
}

export function createIntegrationAdapters(options = {}) {
  const jiraConfig = {
    baseUrl: options.jira?.baseUrl || process.env.JIRA_BASE_URL,
    email: options.jira?.email || process.env.JIRA_EMAIL,
    apiToken: options.jira?.apiToken || process.env.JIRA_API_TOKEN,
    projectKey: options.jira?.projectKey || process.env.JIRA_PROJECT_KEY,
    issueType: options.jira?.issueType || process.env.JIRA_ISSUE_TYPE || "Task"
  };
  const missingJiraFields = [
    ["JIRA_BASE_URL", jiraConfig.baseUrl, [/your-domain\.atlassian\.net/i]],
    ["JIRA_EMAIL", jiraConfig.email, [/bot@example\.com/i]],
    ["JIRA_API_TOKEN", jiraConfig.apiToken, [/your_jira_token/i]],
    ["JIRA_PROJECT_KEY", jiraConfig.projectKey, []]
  ]
    .filter(([, value, placeholderPatterns]) => isUnsetLike(value, placeholderPatterns))
    .map(([name]) => name);
  const trackerDriver =
    options.trackerDriver ||
    process.env.TRACKER_DRIVER ||
    (process.env.JIRA_BASE_URL && process.env.JIRA_API_TOKEN ? "jira-rest" : "noop");
  const notificationDriver =
    options.notificationDriver ||
    process.env.NOTIFICATION_DRIVER ||
    (process.env.FEISHU_WEBHOOK_URL ? "feishu-webhook" : "noop");

  const tracker =
    trackerDriver === "jira-rest"
      ? missingJiraFields.length > 0
        ? new MisconfiguredJiraAdapter({
            missingFields: missingJiraFields
          })
        : new JiraRestAdapter({
            ...jiraConfig,
            fetchImpl: options.fetchImpl || globalThis.fetch
          })
      : new NoopJiraAdapter();

  const notifications =
    notificationDriver === "lark-cli"
      ? new LarkCliNotificationAdapter({
          userId: options.lark?.userId || process.env.LARK_NOTIFY_USER_ID,
          chatId: options.lark?.chatId || process.env.LARK_NOTIFY_CHAT_ID,
          bin: options.lark?.bin || process.env.LARK_CLI_BIN || "lark-cli",
          identity: options.lark?.identity || process.env.LARK_NOTIFY_IDENTITY || "bot"
        })
      : notificationDriver === "feishu-webhook"
        ? new FeishuWebhookAdapter({
            webhookUrl: options.feishu?.webhookUrl || process.env.FEISHU_WEBHOOK_URL,
            fetchImpl: options.fetchImpl || globalThis.fetch
          })
        : new NoopFeishuAdapter();

  return {
    tracker,
    notifications
  };
}
