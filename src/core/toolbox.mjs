import { AppError } from "./errors.mjs";
import { PERMISSIONS, hasPermission } from "./permissions.mjs";
import { clone, createId, nowIso } from "./utils.mjs";

export class EnterpriseToolbox {
  constructor({ auditLog, initialState = {}, store = null, integrations = {} }) {
    this.auditLog = auditLog;
    this.store = store;
    this.integrations = integrations;
    this.state = {
      tasks: initialState.tasks || [],
      documents: initialState.documents || [],
      notifications: initialState.notifications || [],
      approvals: initialState.approvals || [],
      memories: initialState.memories || [],
      projectMembers: initialState.projectMembers || []
    };
  }

  get tracker() {
    return {
      createTask: async (payload) => this.createTask(payload),
      updateTask: async (taskId, patch) => this.updateTask(taskId, patch),
      listTasks: async (filter) => this.listTasks(filter)
    };
  }

  get docs() {
    return {
      create: async (payload) => this.createDocument(payload),
      list: async () => this.listDocuments()
    };
  }

  get notifications() {
    return {
      send: async (payload) => this.sendNotification(payload),
      list: async () => this.listNotifications()
    };
  }

  get approvals() {
    return {
      request: async (payload) => this.requestApproval(payload),
      get: async (approvalId) => this.getApproval(approvalId),
      approve: async (approvalId, actor, notes) => this.approveApproval(approvalId, actor, notes),
      reject: async (approvalId, actor, notes) => this.rejectApproval(approvalId, actor, notes),
      list: async () => this.listApprovals()
    };
  }

  async createTask(payload) {
    let task = {
      taskId: createId("task"),
      status: "open",
      createdAt: nowIso(),
      ...payload
    };
    if (this.store) {
      await this.store.saveTask(task);
    } else {
      this.state.tasks.push(task);
    }
    const syncResult = await this.syncTaskCreate(task);
    if (syncResult) {
      task = {
        ...task,
        integrations: {
          ...(task.integrations || {}),
          jira: syncResult
        }
      };
      if (this.store) {
        await this.store.saveTask(task);
      } else {
        const index = this.state.tasks.findIndex((item) => item.taskId === task.taskId);
        if (index >= 0) {
          this.state.tasks[index] = task;
        }
      }
    }

    await this.auditLog.record({ type: "tool.tracker.create", taskId: task.taskId, payload: clone(task) });
    return clone(task);
  }

  async updateTask(taskId, patch) {
    if (this.store) {
      const task = await this.store.updateTask(taskId, patch);
      if (!task) {
        return null;
      }
      const syncResult = await this.syncTaskUpdate(task, patch);
      const updatedTask = syncResult
        ? {
            ...task,
            integrations: {
              ...(task.integrations || {}),
              jira: {
                ...(task.integrations?.jira || {}),
                ...syncResult
              }
            }
          }
        : task;
      if (syncResult) {
        await this.store.saveTask(updatedTask);
      }
      await this.auditLog.record({ type: "tool.tracker.update", taskId, patch: clone(patch) });
      return clone(updatedTask);
    }

    const task = this.state.tasks.find((item) => item.taskId === taskId);
    if (!task) {
      return null;
    }
    Object.assign(task, patch, { updatedAt: nowIso() });
    const syncResult = await this.syncTaskUpdate(task, patch);
    if (syncResult) {
      task.integrations = {
        ...(task.integrations || {}),
        jira: {
          ...(task.integrations?.jira || {}),
          ...syncResult
        }
      };
    }
    await this.auditLog.record({ type: "tool.tracker.update", taskId, patch: clone(patch) });
    return clone(task);
  }

  // ---- 记忆（短期=按 chainId；长期=跨链召回）----
  async addMemory(payload) {
    const memory = {
      memoryId: createId("mem"),
      createdAt: nowIso(),
      ...payload
    };
    if (this.store?.saveMemory) {
      await this.store.saveMemory(memory);
    } else {
      this.state.memories.push(memory);
    }
    await this.auditLog.record({
      type: "memory.add",
      memoryId: memory.memoryId,
      chainId: memory.chainId || null,
      kind: memory.kind || null
    });
    return clone(memory);
  }

  async listMemories(filter = {}) {
    if (this.store?.listMemories) {
      return await this.store.listMemories(filter);
    }
    const items = this.state.memories.filter((m) =>
      Object.entries(filter).every(([k, v]) => m[k] === v)
    );
    return clone(items);
  }

  async getMemory(memoryId) {
    if (this.store?.getMemory) {
      return await this.store.getMemory(memoryId);
    }
    const found = this.state.memories.find((m) => m.memoryId === memoryId);
    return found ? clone(found) : null;
  }

  // ---- 项目成员（参与者）----
  async addProjectMember(payload) {
    const member = { createdAt: nowIso(), ...payload };
    if (this.store?.saveProjectMember) {
      await this.store.saveProjectMember(member);
    } else {
      const i = this.state.projectMembers.findIndex((m) => m.projectName === member.projectName && m.userId === member.userId);
      if (i >= 0) this.state.projectMembers[i] = member;
      else this.state.projectMembers.push(member);
    }
    return clone(member);
  }

  async listProjectMembers(projectName) {
    if (this.store?.listProjectMembers) {
      return await this.store.listProjectMembers(projectName);
    }
    return clone(this.state.projectMembers.filter((m) => m.projectName === projectName));
  }

  async listMemberProjects(userId) {
    if (this.store?.listMemberProjects) {
      return await this.store.listMemberProjects(userId);
    }
    return [...new Set(this.state.projectMembers.filter((m) => m.userId === userId).map((m) => m.projectName))];
  }

  async isProjectMember(projectName, userId) {
    if (this.store?.isProjectMember) {
      return await this.store.isProjectMember(projectName, userId);
    }
    return this.state.projectMembers.some((m) => m.projectName === projectName && m.userId === userId);
  }

  async updateMemory(memoryId, patch) {
    const existing = await this.getMemory(memoryId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, updatedAt: nowIso() };
    if (this.store?.saveMemory) {
      await this.store.saveMemory(updated);
    } else {
      const i = this.state.memories.findIndex((m) => m.memoryId === memoryId);
      if (i >= 0) this.state.memories[i] = updated;
    }
    await this.auditLog.record({ type: "memory.update", memoryId });
    return clone(updated);
  }

  async deleteMemory(memoryId) {
    if (this.store?.deleteMemory) {
      await this.store.deleteMemory(memoryId);
    } else {
      this.state.memories = this.state.memories.filter((m) => m.memoryId !== memoryId);
    }
    await this.auditLog.record({ type: "memory.delete", memoryId });
    return { deleted: true };
  }

  async getTask(taskId) {
    if (this.store) {
      return await this.store.getTask(taskId);
    }
    const task = this.state.tasks.find((item) => item.taskId === taskId);
    return task ? clone(task) : null;
  }

  async listTasks(filter = {}) {
    if (this.store) {
      return await this.store.listTasks(filter);
    }

    const items = this.state.tasks.filter((task) =>
      Object.entries(filter).every(([key, value]) => task[key] === value)
    );
    return clone(items);
  }

  async createDocument(payload) {
    const document = {
      documentId: createId("doc"),
      createdAt: nowIso(),
      ...payload
    };
    if (this.store) {
      await this.store.saveDocument(document);
    } else {
      this.state.documents.push(document);
    }
    await this.auditLog.record({ type: "tool.docs.create", documentId: document.documentId, title: document.title });
    return clone(document);
  }

  async listDocuments() {
    if (this.store) {
      return await this.store.listDocuments();
    }
    return clone(this.state.documents);
  }

  async sendNotification(payload) {
    let notification = {
      notificationId: createId("notify"),
      createdAt: nowIso(),
      ...payload
    };
    if (this.store) {
      await this.store.saveNotification(notification);
    } else {
      this.state.notifications.push(notification);
    }
    const syncResult = await this.syncNotificationSend(notification);
    if (syncResult) {
      notification = {
        ...notification,
        integrations: {
          ...(notification.integrations || {}),
          feishu: syncResult
        }
      };
      if (this.store) {
        await this.store.saveNotification(notification);
      } else {
        const index = this.state.notifications.findIndex((item) => item.notificationId === notification.notificationId);
        if (index >= 0) {
          this.state.notifications[index] = notification;
        }
      }
    }

    await this.auditLog.record({
      type: "tool.notification.send",
      notificationId: notification.notificationId,
      recipients: clone(notification.recipients || [])
    });
    return clone(notification);
  }

  async listNotifications() {
    if (this.store) {
      return await this.store.listNotifications();
    }
    return clone(this.state.notifications);
  }

  async syncTaskCreate(task) {
    const adapter = this.integrations.tracker;
    if (!adapter?.createIssue) {
      return null;
    }
    try {
      return await adapter.createIssue(task);
    } catch (error) {
      await this.auditLog.record({
        type: "tool.tracker.sync_failed",
        taskId: task.taskId,
        error: error.message,
        errorCode: error.code || "TRACKER_SYNC_FAILED"
      });
      return {
        synced: false,
        driver: "error",
        error: error.message,
        errorCode: error.code || "TRACKER_SYNC_FAILED"
      };
    }
  }

  async syncTaskUpdate(task, patch) {
    const adapter = this.integrations.tracker;
    if (!adapter?.updateIssue) {
      return null;
    }
    try {
      return await adapter.updateIssue(task, patch);
    } catch (error) {
      await this.auditLog.record({
        type: "tool.tracker.sync_failed",
        taskId: task.taskId,
        error: error.message,
        errorCode: error.code || "TRACKER_SYNC_FAILED"
      });
      return {
        synced: false,
        driver: "error",
        error: error.message,
        errorCode: error.code || "TRACKER_SYNC_FAILED"
      };
    }
  }

  async syncNotificationSend(notification) {
    const adapter = this.integrations.notifications;
    if (!adapter?.send) {
      return null;
    }
    try {
      return await adapter.send(notification);
    } catch (error) {
      await this.auditLog.record({
        type: "tool.notification.sync_failed",
        notificationId: notification.notificationId,
        error: error.message,
        errorCode: error.code || "NOTIFICATION_SYNC_FAILED"
      });
      return {
        synced: false,
        driver: "error",
        error: error.message,
        errorCode: error.code || "NOTIFICATION_SYNC_FAILED"
      };
    }
  }

  async requestApproval(payload) {
    const approval = {
      approvalId: createId("approval"),
      status: "pending",
      createdAt: nowIso(),
      ...payload
    };
    if (this.store) {
      await this.store.saveApproval(approval);
    } else {
      this.state.approvals.push(approval);
    }
    await this.auditLog.record({ type: "tool.approval.request", approvalId: approval.approvalId, itemType: approval.itemType });
    return clone(approval);
  }

  async getApproval(approvalId) {
    if (this.store) {
      return await this.store.getApproval(approvalId);
    }
    const approval = this.state.approvals.find((item) => item.approvalId === approvalId);
    return approval ? clone(approval) : null;
  }

  assertApprovalDecisionAllowed(approval, actor) {
    if (!actor?.userId || !actor?.role) {
      throw new AppError("Approval decision requires an authenticated actor", {
        code: "AUTH_REQUIRED",
        statusCode: 401
      });
    }

    if (approval.status !== "pending") {
      throw new AppError("Approval is not pending", {
        code: "APPROVAL_NOT_PENDING",
        statusCode: 409,
        details: { approvalId: approval.approvalId, status: approval.status }
      });
    }

    if (approval.requesterUserId && approval.requesterUserId === actor.userId) {
      throw new AppError("Requester cannot approve their own approval", {
        code: "APPROVAL_SELF_REVIEW_FORBIDDEN",
        statusCode: 403,
        details: { approvalId: approval.approvalId, userId: actor.userId }
      });
    }

    if (approval.requiredApproverRole && approval.requiredApproverRole !== actor.role) {
      throw new AppError("Actor role does not match approval requirement", {
        code: "APPROVAL_ROLE_MISMATCH",
        statusCode: 403,
        details: {
          approvalId: approval.approvalId,
          actorRole: actor.role,
          requiredApproverRole: approval.requiredApproverRole
        }
      });
    }

    if (approval.itemType === "release" && !hasPermission(actor.role, PERMISSIONS.RELEASE_APPROVE)) {
      throw new AppError("Actor cannot approve release actions", {
        code: "PERMISSION_DENIED",
        statusCode: 403,
        details: {
          approvalId: approval.approvalId,
          actorRole: actor.role,
          permission: PERMISSIONS.RELEASE_APPROVE
        }
      });
    }
  }

  buildResolvedApproval(approval, actor, status, notes = "") {
    const decidedAt = nowIso();
    return {
      ...approval,
      status,
      notes,
      decidedAt,
      approvedAt: status === "approved" ? decidedAt : approval.approvedAt || null,
      decidedByUserId: actor.userId,
      decidedByUsername: actor.username || null,
      decidedByDisplayName: actor.displayName || null,
      decidedByRole: actor.role
    };
  }

  async approveApproval(approvalId, actor, notes = "") {
    if (this.store) {
      const existing = await this.store.getApproval(approvalId);
      if (!existing) {
        return null;
      }
      this.assertApprovalDecisionAllowed(existing, actor);
      const approved = this.buildResolvedApproval(existing, actor, "approved", notes);
      const approval = await this.store.saveApproval(approved);
      if (!approval) {
        return null;
      }
      await this.auditLog.record({
        type: "tool.approval.approve",
        approvalId,
        actorUserId: actor.userId,
        actorRole: actor.role
      });
      return clone(approval);
    }

    const approval = this.state.approvals.find((item) => item.approvalId === approvalId);
    if (!approval) {
      return null;
    }
    this.assertApprovalDecisionAllowed(approval, actor);
    Object.assign(approval, this.buildResolvedApproval(approval, actor, "approved", notes));
    await this.auditLog.record({
      type: "tool.approval.approve",
      approvalId,
      actorUserId: actor.userId,
      actorRole: actor.role
    });
    return clone(approval);
  }

  async rejectApproval(approvalId, actor, notes = "") {
    if (this.store) {
      const existing = await this.store.getApproval(approvalId);
      if (!existing) {
        return null;
      }
      this.assertApprovalDecisionAllowed(existing, actor);
      const rejected = this.buildResolvedApproval(existing, actor, "rejected", notes);
      const approval = await this.store.saveApproval(rejected);
      await this.auditLog.record({
        type: "tool.approval.reject",
        approvalId,
        actorUserId: actor.userId,
        actorRole: actor.role
      });
      return clone(approval);
    }

    const approval = this.state.approvals.find((item) => item.approvalId === approvalId);
    if (!approval) {
      return null;
    }
    this.assertApprovalDecisionAllowed(approval, actor);
    Object.assign(approval, this.buildResolvedApproval(approval, actor, "rejected", notes));
    await this.auditLog.record({
      type: "tool.approval.reject",
      approvalId,
      actorUserId: actor.userId,
      actorRole: actor.role
    });
    return clone(approval);
  }

  async listApprovals() {
    if (this.store) {
      return await this.store.listApprovals();
    }
    return clone(this.state.approvals);
  }

  async snapshot() {
    if (this.store) {
      return await this.store.snapshotState();
    }
    return clone(this.state);
  }

  async reset(initialState = {}) {
    if (this.store) {
      return;
    }
    this.state = {
      tasks: clone(initialState.tasks || []),
      documents: clone(initialState.documents || []),
      notifications: clone(initialState.notifications || []),
      approvals: clone(initialState.approvals || []),
      memories: clone(initialState.memories || []),
      projectMembers: clone(initialState.projectMembers || [])
    };
  }
}
