import { createRequire } from "node:module";
import { AppError } from "./errors.mjs";
import { runPostgresMigrations } from "./postgres-migrations.mjs";
import { clone, nowIso } from "./utils.mjs";

const successStatuses = ["completed", "ready_for_review", "escalated", "summarized", "approved", "logged"];
const manualReviewStatuses = ["manual_review_required", "blocked"];

function normalizeJson(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === "string" ? JSON.parse(value) : value;
}

function parseRow(row) {
  return row ? normalizeJson(row.data_json) : null;
}

function parseRows(rows) {
  return rows.map((row) => normalizeJson(row.data_json));
}

function applyFilter(items, filter = {}) {
  return items.filter((item) =>
    Object.entries(filter).every(([key, value]) => item[key] === value)
  );
}

export class PostgresStore {
  constructor({ connectionString, initialState, poolConfig = {} }) {
    this.connectionString = connectionString;

    try {
      const require = createRequire(import.meta.url);
      const { Pool } = require("pg");
      this.pool = new Pool({
        connectionString,
        ...poolConfig
      });
    } catch (error) {
      throw new AppError(
        "Postgres driver is unavailable. Install the 'pg' package before using PERSISTENCE_DRIVER=postgres.",
        {
          code: "POSTGRES_DRIVER_UNAVAILABLE",
          statusCode: 500,
          details: {
            package: "pg",
            originalMessage: error.message
          }
        }
      );
    }

    this.ready = this.bootstrap()
      .then(() => this.seed(initialState))
      .catch((error) => {
        throw new AppError("Failed to initialize Postgres persistence", {
          code: "POSTGRES_INIT_FAILED",
          statusCode: 500,
          details: {
            originalMessage: error.message
          }
        });
      });
  }

  async bootstrap() {
    await runPostgresMigrations(this.pool);
  }

  async ensureReady() {
    await this.ready;
  }

  async upsertTask(task) {
    await this.pool.query(`
      INSERT INTO tasks (task_id, status, project_name, owner_role, created_at, updated_at, data_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
      ON CONFLICT (task_id) DO UPDATE SET
        status = EXCLUDED.status,
        project_name = EXCLUDED.project_name,
        owner_role = EXCLUDED.owner_role,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        data_json = EXCLUDED.data_json
    `, [
      task.taskId,
      task.status || null,
      task.projectName || null,
      task.ownerRole || null,
      task.createdAt || null,
      task.updatedAt || null,
      JSON.stringify(task)
    ]);
    return clone(task);
  }

  async upsertDocument(document) {
    await this.pool.query(`
      INSERT INTO documents (document_id, created_at, data_json)
      VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (document_id) DO UPDATE SET
        created_at = EXCLUDED.created_at,
        data_json = EXCLUDED.data_json
    `, [
      document.documentId,
      document.createdAt || null,
      JSON.stringify(document)
    ]);
    return clone(document);
  }

  async upsertNotification(notification) {
    await this.pool.query(`
      INSERT INTO notifications (notification_id, channel, created_at, data_json)
      VALUES ($1, $2, $3, $4::jsonb)
      ON CONFLICT (notification_id) DO UPDATE SET
        channel = EXCLUDED.channel,
        created_at = EXCLUDED.created_at,
        data_json = EXCLUDED.data_json
    `, [
      notification.notificationId,
      notification.channel || null,
      notification.createdAt || null,
      JSON.stringify(notification)
    ]);
    return clone(notification);
  }

  async upsertApproval(approval) {
    await this.pool.query(`
      INSERT INTO approvals (approval_id, item_type, status, requester_role, approver_role, created_at, approved_at, data_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      ON CONFLICT (approval_id) DO UPDATE SET
        item_type = EXCLUDED.item_type,
        status = EXCLUDED.status,
        requester_role = EXCLUDED.requester_role,
        approver_role = EXCLUDED.approver_role,
        created_at = EXCLUDED.created_at,
        approved_at = EXCLUDED.approved_at,
        data_json = EXCLUDED.data_json
    `, [
      approval.approvalId,
      approval.itemType || null,
      approval.status || null,
      approval.requesterRole || null,
      approval.approverRole || null,
      approval.createdAt || null,
      approval.approvedAt || null,
      JSON.stringify(approval)
    ]);
    return clone(approval);
  }

  async seed(initialState = {}) {
    if (!initialState) {
      return;
    }

    const { rows } = await this.pool.query(`
      SELECT
        (SELECT COUNT(*) FROM tasks) AS tasks,
        (SELECT COUNT(*) FROM documents) AS documents,
        (SELECT COUNT(*) FROM notifications) AS notifications,
        (SELECT COUNT(*) FROM approvals) AS approvals
    `);

    const counts = rows[0];
    if (Number(counts.tasks) > 0 || Number(counts.documents) > 0 || Number(counts.notifications) > 0 || Number(counts.approvals) > 0) {
      return;
    }

    for (const task of initialState.tasks || []) {
      await this.upsertTask({
        createdAt: nowIso(),
        ...task
      });
    }

    for (const document of initialState.documents || []) {
      await this.upsertDocument({
        createdAt: nowIso(),
        ...document
      });
    }

    for (const notification of initialState.notifications || []) {
      await this.upsertNotification({
        createdAt: nowIso(),
        ...notification
      });
    }

    for (const approval of initialState.approvals || []) {
      await this.upsertApproval({
        createdAt: nowIso(),
        ...approval
      });
    }
  }

  async reset(initialState) {
    await this.ensureReady();
    await this.pool.query(`
      DELETE FROM workflow_runs;
      DELETE FROM audit_events;
      DELETE FROM approvals;
      DELETE FROM notifications;
      DELETE FROM documents;
      DELETE FROM tasks;
    `);
    await this.seed(initialState);
  }

  async countUsers() {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT COUNT(*)::int AS count FROM users`);
    return Number(rows[0]?.count || 0);
  }

  async saveTask(task) {
    await this.ensureReady();
    return await this.upsertTask(task);
  }

  async getTask(taskId) {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM tasks WHERE task_id = $1`, [taskId]);
    return parseRow(rows[0]);
  }

  async updateTask(taskId, patch) {
    const existing = await this.getTask(taskId);
    if (!existing) {
      return null;
    }
    const updated = {
      ...existing,
      ...patch,
      updatedAt: nowIso()
    };
    await this.saveTask(updated);
    return clone(updated);
  }

  async listTasks(filter = {}) {
    await this.ensureReady();
    let rows;
    if (Object.keys(filter).length === 1 && filter.projectName !== undefined) {
      ({ rows } = await this.pool.query(
        `SELECT data_json FROM tasks WHERE project_name = $1 ORDER BY created_at ASC`,
        [filter.projectName]
      ));
    } else {
      ({ rows } = await this.pool.query(`SELECT data_json FROM tasks ORDER BY created_at ASC`));
    }
    return clone(applyFilter(parseRows(rows), filter));
  }

  async saveDocument(document) {
    await this.ensureReady();
    return await this.upsertDocument(document);
  }

  async listDocuments() {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM documents ORDER BY created_at ASC`);
    return clone(parseRows(rows));
  }

  async saveNotification(notification) {
    await this.ensureReady();
    return await this.upsertNotification(notification);
  }

  async listNotifications() {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM notifications ORDER BY created_at ASC`);
    return clone(parseRows(rows));
  }

  async saveApproval(approval) {
    await this.ensureReady();
    return await this.upsertApproval(approval);
  }

  async getApproval(approvalId) {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM approvals WHERE approval_id = $1`, [approvalId]);
    return parseRow(rows[0]);
  }

  async approveApproval(approvalId, approverRole, notes = "") {
    const existing = await this.getApproval(approvalId);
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
    await this.saveApproval(approved);
    return clone(approved);
  }

  async listApprovals() {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM approvals ORDER BY created_at ASC`);
    return clone(parseRows(rows));
  }

  async saveUser(user) {
    await this.ensureReady();
    await this.pool.query(`
      INSERT INTO users (user_id, username, display_name, role, is_active, created_at, updated_at, data_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      ON CONFLICT (user_id) DO UPDATE SET
        username = EXCLUDED.username,
        display_name = EXCLUDED.display_name,
        role = EXCLUDED.role,
        is_active = EXCLUDED.is_active,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        data_json = EXCLUDED.data_json
    `, [
      user.userId,
      user.username,
      user.displayName || null,
      user.role,
      user.isActive === false ? false : true,
      user.createdAt || null,
      user.updatedAt || null,
      JSON.stringify(user)
    ]);
    return clone(user);
  }

  async getUserByUsername(username) {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM users WHERE username = $1`, [username]);
    return parseRow(rows[0]);
  }

  async getUserById(userId) {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM users WHERE user_id = $1`, [userId]);
    return parseRow(rows[0]);
  }

  async deleteAllUsers() {
    await this.ensureReady();
    await this.pool.query(`DELETE FROM users`);
  }

  async saveSession(session) {
    await this.ensureReady();
    await this.pool.query(`
      INSERT INTO sessions (session_id, user_id, token_hash, created_at, expires_at, revoked_at, data_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
      ON CONFLICT (session_id) DO UPDATE SET
        user_id = EXCLUDED.user_id,
        token_hash = EXCLUDED.token_hash,
        created_at = EXCLUDED.created_at,
        expires_at = EXCLUDED.expires_at,
        revoked_at = EXCLUDED.revoked_at,
        data_json = EXCLUDED.data_json
    `, [
      session.sessionId,
      session.userId,
      session.tokenHash,
      session.createdAt || null,
      session.expiresAt || null,
      session.revokedAt || null,
      JSON.stringify(session)
    ]);
    return clone(session);
  }

  async getSessionByTokenHash(tokenHash) {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return parseRow(rows[0]);
  }

  async revokeSession(sessionId, revokedAt = nowIso()) {
    await this.ensureReady();
    const { rows } = await this.pool.query(`SELECT data_json FROM sessions WHERE session_id = $1`, [sessionId]);
    const existing = parseRow(rows[0]);
    if (!existing) {
      return null;
    }
    const revoked = {
      ...existing,
      revokedAt
    };
    await this.saveSession(revoked);
    return clone(revoked);
  }

  async deleteAllSessions() {
    await this.ensureReady();
    await this.pool.query(`DELETE FROM sessions`);
  }

  async insertAuditEvent(entry) {
    await this.ensureReady();
    await this.pool.query(`
      INSERT INTO audit_events (event_id, timestamp, type, workflow_id, request_id, actor_role, status, data_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
    `, [
      entry.eventId,
      entry.timestamp,
      entry.type || null,
      entry.workflowId || null,
      entry.requestId || null,
      entry.actorRole || null,
      entry.status || null,
      JSON.stringify(entry)
    ]);
    return clone(entry);
  }

  async listAuditEvents({ type, workflowId, limit = 200 } = {}) {
    await this.ensureReady();
    const conditions = [];
    const params = [];
    let index = 1;

    if (type) {
      conditions.push(`type = $${index++}`);
      params.push(type);
    }
    if (workflowId) {
      conditions.push(`workflow_id = $${index++}`);
      params.push(workflowId);
    }

    params.push(limit);
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const { rows } = await this.pool.query(`
      SELECT data_json
      FROM audit_events
      ${where}
      ORDER BY timestamp DESC
      LIMIT $${index}
    `, params);

    return clone(parseRows(rows));
  }

  async insertWorkflowRun(run) {
    await this.ensureReady();
    await this.pool.query(`
      INSERT INTO workflow_runs (workflow_id, status, duration_ms, estimated_cost_units, created_at)
      VALUES ($1, $2, $3, $4, $5)
    `, [
      run.workflowId,
      run.status,
      run.durationMs,
      run.estimatedCostUnits,
      run.createdAt
    ]);
  }

  async snapshotMetrics() {
    await this.ensureReady();
    const { rows } = await this.pool.query(`
      SELECT
        workflow_id AS "workflowId",
        COUNT(*)::int AS runs,
        SUM(CASE WHEN status = ANY($1::text[]) THEN 1 ELSE 0 END)::int AS success,
        SUM(CASE WHEN status = 'invalid' THEN 1 ELSE 0 END)::int AS invalid,
        SUM(CASE WHEN status = 'denied' THEN 1 ELSE 0 END)::int AS denied,
        SUM(CASE WHEN status = ANY($2::text[]) THEN 1 ELSE 0 END)::int AS "manualReview",
        SUM(CASE WHEN status <> ALL($3::text[]) THEN 1 ELSE 0 END)::int AS failed,
        COALESCE(SUM(duration_ms), 0)::float8 AS "totalDurationMs",
        COALESCE(SUM(estimated_cost_units), 0)::float8 AS "totalCostUnits",
        COALESCE(AVG(duration_ms), 0)::float8 AS "averageDurationMs",
        COALESCE(AVG(estimated_cost_units), 0)::float8 AS "averageCostUnits"
      FROM workflow_runs
      GROUP BY workflow_id
      ORDER BY workflow_id
    `, [
      successStatuses,
      manualReviewStatuses,
      [...successStatuses, "invalid", "denied", ...manualReviewStatuses]
    ]);

    return clone(
      rows.map((row) => ({
        ...row,
        averageDurationMs: Number(Math.round(row.averageDurationMs || 0)),
        averageCostUnits: Number(Number(row.averageCostUnits || 0).toFixed(2)),
        successRate: row.runs ? Number((Number(row.success) / Number(row.runs)).toFixed(2)) : 0
      }))
    );
  }

  async snapshotState() {
    const [tasks, documents, notifications, approvals] = await Promise.all([
      this.listTasks(),
      this.listDocuments(),
      this.listNotifications(),
      this.listApprovals()
    ]);

    return {
      tasks,
      documents,
      notifications,
      approvals
    };
  }

  async close() {
    await this.pool.end();
  }
}
