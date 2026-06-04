import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { clone, nowIso } from "./utils.mjs";

const successStatuses = ["completed", "ready_for_review", "escalated", "summarized", "approved", "logged"];
const manualReviewStatuses = ["manual_review_required", "blocked"];

function parseRow(row) {
  return row ? JSON.parse(row.data_json) : null;
}

function parseRows(rows) {
  return rows.map((row) => JSON.parse(row.data_json));
}

function applyFilter(items, filter = {}) {
  return items.filter((item) =>
    Object.entries(filter).every(([key, value]) => item[key] === value)
  );
}

export class SqliteStore {
  constructor({ filename }) {
    this.filename = filename;
    if (filename !== ":memory:") {
      fs.mkdirSync(path.dirname(filename), { recursive: true });
    }

    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS tasks (
        task_id TEXT PRIMARY KEY,
        status TEXT,
        project_name TEXT,
        owner_role TEXT,
        created_at TEXT,
        updated_at TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        document_id TEXT PRIMARY KEY,
        created_at TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        notification_id TEXT PRIMARY KEY,
        channel TEXT,
        created_at TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS approvals (
        approval_id TEXT PRIMARY KEY,
        item_type TEXT,
        status TEXT,
        requester_role TEXT,
        approver_role TEXT,
        created_at TEXT,
        approved_at TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT,
        role TEXT NOT NULL,
        is_active INTEGER NOT NULL,
        created_at TEXT,
        updated_at TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT,
        expires_at TEXT,
        revoked_at TEXT,
        data_json TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        event_id TEXT PRIMARY KEY,
        timestamp TEXT,
        type TEXT,
        workflow_id TEXT,
        request_id TEXT,
        actor_role TEXT,
        status TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workflow_runs (
        run_id INTEGER PRIMARY KEY AUTOINCREMENT,
        workflow_id TEXT NOT NULL,
        status TEXT NOT NULL,
        duration_ms REAL NOT NULL,
        estimated_cost_units REAL NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memories (
        memory_id TEXT PRIMARY KEY,
        chain_id TEXT,
        project_name TEXT,
        task_id TEXT,
        stage TEXT,
        kind TEXT,
        created_at TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_members (
        project_name TEXT,
        user_id TEXT,
        created_at TEXT,
        data_json TEXT NOT NULL,
        PRIMARY KEY (project_name, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_project_name ON tasks(project_name);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_audit_type ON audit_events(type);
      CREATE INDEX IF NOT EXISTS idx_audit_workflow_id ON audit_events(workflow_id);
      CREATE INDEX IF NOT EXISTS idx_runs_workflow_id ON workflow_runs(workflow_id);
      CREATE INDEX IF NOT EXISTS idx_memories_chain ON memories(chain_id);
      CREATE INDEX IF NOT EXISTS idx_members_user ON project_members(user_id);
    `);
  }

  seed(initialState) {
    if (this.count("tasks") > 0 || this.count("documents") > 0 || this.count("notifications") > 0 || this.count("approvals") > 0) {
      return;
    }

    for (const task of initialState.tasks || []) {
      this.saveTask({
        createdAt: nowIso(),
        ...task
      });
    }

    for (const document of initialState.documents || []) {
      this.saveDocument({
        createdAt: nowIso(),
        ...document
      });
    }

    for (const notification of initialState.notifications || []) {
      this.saveNotification({
        createdAt: nowIso(),
        ...notification
      });
    }

    for (const approval of initialState.approvals || []) {
      this.saveApproval({
        createdAt: nowIso(),
        ...approval
      });
    }
  }

  reset(initialState) {
    this.db.exec(`
      DELETE FROM project_members;
      DELETE FROM memories;
      DELETE FROM workflow_runs;
      DELETE FROM audit_events;
      DELETE FROM approvals;
      DELETE FROM notifications;
      DELETE FROM documents;
      DELETE FROM tasks;
    `);
    this.seed(initialState);
  }

  count(tableName) {
    const row = this.db.prepare(`SELECT COUNT(*) AS count FROM ${tableName}`).get();
    return Number(row.count);
  }

  countUsers() {
    return this.count("users");
  }

  saveTask(task) {
    this.db.prepare(`
      INSERT INTO tasks (task_id, status, project_name, owner_role, created_at, updated_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(task_id) DO UPDATE SET
        status = excluded.status,
        project_name = excluded.project_name,
        owner_role = excluded.owner_role,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        data_json = excluded.data_json
    `).run(
      task.taskId,
      task.status || null,
      task.projectName || null,
      task.ownerRole || null,
      task.createdAt || null,
      task.updatedAt || null,
      JSON.stringify(task)
    );

    return clone(task);
  }

  getTask(taskId) {
    const row = this.db.prepare(`SELECT data_json FROM tasks WHERE task_id = ?`).get(taskId);
    return parseRow(row);
  }

  updateTask(taskId, patch) {
    const existing = this.getTask(taskId);
    if (!existing) {
      return null;
    }

    const updated = {
      ...existing,
      ...patch,
      updatedAt: nowIso()
    };
    this.saveTask(updated);
    return clone(updated);
  }

  listTasks(filter = {}) {
    let rows;
    if (Object.keys(filter).length === 1 && filter.projectName !== undefined) {
      rows = this.db.prepare(`SELECT data_json FROM tasks WHERE project_name = ? ORDER BY created_at ASC`).all(filter.projectName);
    } else {
      rows = this.db.prepare(`SELECT data_json FROM tasks ORDER BY created_at ASC`).all();
    }
    return clone(applyFilter(parseRows(rows), filter));
  }

  saveMemory(memory) {
    this.db.prepare(`
      INSERT INTO memories (memory_id, chain_id, project_name, task_id, stage, kind, created_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(memory_id) DO UPDATE SET data_json = excluded.data_json
    `).run(
      memory.memoryId,
      memory.chainId || null,
      memory.projectName || null,
      memory.taskId || null,
      memory.stage || null,
      memory.kind || null,
      memory.createdAt || null,
      JSON.stringify(memory)
    );
    return clone(memory);
  }

  listMemories(filter = {}) {
    let rows;
    if (Object.keys(filter).length === 1 && filter.chainId !== undefined) {
      rows = this.db.prepare(`SELECT data_json FROM memories WHERE chain_id = ? ORDER BY created_at ASC`).all(filter.chainId);
    } else {
      rows = this.db.prepare(`SELECT data_json FROM memories ORDER BY created_at ASC`).all();
    }
    return clone(applyFilter(parseRows(rows), filter));
  }

  getMemory(memoryId) {
    const row = this.db.prepare(`SELECT data_json FROM memories WHERE memory_id = ?`).get(memoryId);
    return parseRow(row);
  }

  saveProjectMember(member) {
    this.db.prepare(`
      INSERT INTO project_members (project_name, user_id, created_at, data_json)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(project_name, user_id) DO UPDATE SET data_json = excluded.data_json
    `).run(member.projectName, member.userId, member.createdAt || null, JSON.stringify(member));
    return clone(member);
  }

  listProjectMembers(projectName) {
    return clone(parseRows(this.db.prepare(`SELECT data_json FROM project_members WHERE project_name = ? ORDER BY created_at ASC`).all(projectName)));
  }

  listMemberProjects(userId) {
    return this.db.prepare(`SELECT DISTINCT project_name FROM project_members WHERE user_id = ?`).all(userId).map((r) => r.project_name);
  }

  isProjectMember(projectName, userId) {
    return !!this.db.prepare(`SELECT 1 FROM project_members WHERE project_name = ? AND user_id = ?`).get(projectName, userId);
  }

  deleteMemory(memoryId) {
    const result = this.db.prepare(`DELETE FROM memories WHERE memory_id = ?`).run(memoryId);
    return result.changes > 0;
  }

  saveDocument(document) {
    this.db.prepare(`
      INSERT INTO documents (document_id, created_at, data_json)
      VALUES (?, ?, ?)
      ON CONFLICT(document_id) DO UPDATE SET
        created_at = excluded.created_at,
        data_json = excluded.data_json
    `).run(
      document.documentId,
      document.createdAt || null,
      JSON.stringify(document)
    );

    return clone(document);
  }

  listDocuments() {
    return clone(parseRows(this.db.prepare(`SELECT data_json FROM documents ORDER BY created_at ASC`).all()));
  }

  saveNotification(notification) {
    this.db.prepare(`
      INSERT INTO notifications (notification_id, channel, created_at, data_json)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(notification_id) DO UPDATE SET
        channel = excluded.channel,
        created_at = excluded.created_at,
        data_json = excluded.data_json
    `).run(
      notification.notificationId,
      notification.channel || null,
      notification.createdAt || null,
      JSON.stringify(notification)
    );

    return clone(notification);
  }

  listNotifications() {
    return clone(parseRows(this.db.prepare(`SELECT data_json FROM notifications ORDER BY created_at ASC`).all()));
  }

  saveApproval(approval) {
    this.db.prepare(`
      INSERT INTO approvals (approval_id, item_type, status, requester_role, approver_role, created_at, approved_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(approval_id) DO UPDATE SET
        item_type = excluded.item_type,
        status = excluded.status,
        requester_role = excluded.requester_role,
        approver_role = excluded.approver_role,
        created_at = excluded.created_at,
        approved_at = excluded.approved_at,
        data_json = excluded.data_json
    `).run(
      approval.approvalId,
      approval.itemType || null,
      approval.status || null,
      approval.requesterRole || null,
      approval.approverRole || null,
      approval.createdAt || null,
      approval.approvedAt || null,
      JSON.stringify(approval)
    );

    return clone(approval);
  }

  getApproval(approvalId) {
    const row = this.db.prepare(`SELECT data_json FROM approvals WHERE approval_id = ?`).get(approvalId);
    return parseRow(row);
  }

  approveApproval(approvalId, approverRole, notes = "") {
    const existing = this.getApproval(approvalId);
    if (!existing) {
      return null;
    }

    const approved = {
      ...existing,
      status: "approved",
      approverRole,
      notes,
      approvedAt: nowIso()
    };
    this.saveApproval(approved);
    return clone(approved);
  }

  listApprovals() {
    return clone(parseRows(this.db.prepare(`SELECT data_json FROM approvals ORDER BY created_at ASC`).all()));
  }

  saveUser(user) {
    this.db.prepare(`
      INSERT INTO users (user_id, username, display_name, role, is_active, created_at, updated_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        username = excluded.username,
        display_name = excluded.display_name,
        role = excluded.role,
        is_active = excluded.is_active,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        data_json = excluded.data_json
    `).run(
      user.userId,
      user.username,
      user.displayName || null,
      user.role,
      user.isActive === false ? 0 : 1,
      user.createdAt || null,
      user.updatedAt || null,
      JSON.stringify(user)
    );

    return clone(user);
  }

  getUserByUsername(username) {
    const row = this.db.prepare(`SELECT data_json FROM users WHERE username = ?`).get(username);
    return parseRow(row);
  }

  getUserById(userId) {
    const row = this.db.prepare(`SELECT data_json FROM users WHERE user_id = ?`).get(userId);
    return parseRow(row);
  }

  deleteAllUsers() {
    this.db.exec(`DELETE FROM users;`);
  }

  saveSession(session) {
    this.db.prepare(`
      INSERT INTO sessions (session_id, user_id, token_hash, created_at, expires_at, revoked_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET
        user_id = excluded.user_id,
        token_hash = excluded.token_hash,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at,
        revoked_at = excluded.revoked_at,
        data_json = excluded.data_json
    `).run(
      session.sessionId,
      session.userId,
      session.tokenHash,
      session.createdAt || null,
      session.expiresAt || null,
      session.revokedAt || null,
      JSON.stringify(session)
    );

    return clone(session);
  }

  getSessionByTokenHash(tokenHash) {
    const row = this.db.prepare(`SELECT data_json FROM sessions WHERE token_hash = ?`).get(tokenHash);
    return parseRow(row);
  }

  revokeSession(sessionId, revokedAt = nowIso()) {
    const row = this.db.prepare(`SELECT data_json FROM sessions WHERE session_id = ?`).get(sessionId);
    const session = parseRow(row);
    if (!session) {
      return null;
    }

    const revoked = {
      ...session,
      revokedAt
    };
    this.saveSession(revoked);
    return clone(revoked);
  }

  deleteAllSessions() {
    this.db.exec(`DELETE FROM sessions;`);
  }

  insertAuditEvent(entry) {
    this.db.prepare(`
      INSERT INTO audit_events (event_id, timestamp, type, workflow_id, request_id, actor_role, status, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.eventId,
      entry.timestamp,
      entry.type || null,
      entry.workflowId || null,
      entry.requestId || null,
      entry.actorRole || null,
      entry.status || null,
      JSON.stringify(entry)
    );

    return clone(entry);
  }

  listAuditEvents({ type, workflowId, limit = 200 } = {}) {
    const conditions = [];
    const params = [];

    if (type) {
      conditions.push("type = ?");
      params.push(type);
    }
    if (workflowId) {
      conditions.push("workflow_id = ?");
      params.push(workflowId);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    params.push(limit);
    const rows = this.db.prepare(`
      SELECT data_json
      FROM audit_events
      ${where}
      ORDER BY timestamp DESC
      LIMIT ?
    `).all(...params);

    return clone(parseRows(rows));
  }

  insertWorkflowRun(run) {
    this.db.prepare(`
      INSERT INTO workflow_runs (workflow_id, status, duration_ms, estimated_cost_units, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      run.workflowId,
      run.status,
      run.durationMs,
      run.estimatedCostUnits,
      run.createdAt
    );
  }

  snapshotMetrics() {
    const rows = this.db.prepare(`
      SELECT
        workflow_id AS workflowId,
        COUNT(*) AS runs,
        SUM(CASE WHEN status IN (${successStatuses.map(() => "?").join(", ")}) THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN status = 'invalid' THEN 1 ELSE 0 END) AS invalid,
        SUM(CASE WHEN status = 'denied' THEN 1 ELSE 0 END) AS denied,
        SUM(CASE WHEN status IN (${manualReviewStatuses.map(() => "?").join(", ")}) THEN 1 ELSE 0 END) AS manualReview,
        SUM(CASE WHEN status NOT IN (${[...successStatuses, "invalid", "denied", ...manualReviewStatuses].map(() => "?").join(", ")}) THEN 1 ELSE 0 END) AS failed,
        SUM(duration_ms) AS totalDurationMs,
        SUM(estimated_cost_units) AS totalCostUnits,
        AVG(duration_ms) AS averageDurationMs,
        AVG(estimated_cost_units) AS averageCostUnits
      FROM workflow_runs
      GROUP BY workflow_id
      ORDER BY workflow_id
    `).all(
      ...successStatuses,
      ...manualReviewStatuses,
      ...successStatuses,
      "invalid",
      "denied",
      ...manualReviewStatuses
    );

    return clone(
      rows.map((row) => ({
        workflowId: row.workflowId,
        runs: Number(row.runs),
        success: Number(row.success),
        invalid: Number(row.invalid),
        denied: Number(row.denied),
        failed: Number(row.failed),
        manualReview: Number(row.manualReview),
        totalDurationMs: Number(row.totalDurationMs || 0),
        totalCostUnits: Number(row.totalCostUnits || 0),
        averageDurationMs: Number(Math.round(row.averageDurationMs || 0)),
        averageCostUnits: Number(Number(row.averageCostUnits || 0).toFixed(2)),
        successRate: row.runs ? Number((Number(row.success) / Number(row.runs)).toFixed(2)) : 0
      }))
    );
  }

  snapshotState() {
    return {
      tasks: this.listTasks(),
      documents: this.listDocuments(),
      notifications: this.listNotifications(),
      approvals: this.listApprovals()
    };
  }

  close() {
    if (typeof this.db.close === "function") {
      this.db.close();
    }
  }
}
