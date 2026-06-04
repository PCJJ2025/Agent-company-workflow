CREATE TABLE IF NOT EXISTS tasks (
  task_id TEXT PRIMARY KEY,
  status TEXT,
  project_name TEXT,
  owner_role TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  data_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  document_id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ,
  data_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  notification_id TEXT PRIMARY KEY,
  channel TEXT,
  created_at TIMESTAMPTZ,
  data_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
  approval_id TEXT PRIMARY KEY,
  item_type TEXT,
  status TEXT,
  requester_role TEXT,
  approver_role TEXT,
  created_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  data_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  event_id TEXT PRIMARY KEY,
  timestamp TIMESTAMPTZ,
  type TEXT,
  workflow_id TEXT,
  request_id TEXT,
  actor_role TEXT,
  status TEXT,
  data_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  run_id BIGSERIAL PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  status TEXT NOT NULL,
  duration_ms DOUBLE PRECISION NOT NULL,
  estimated_cost_units DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_project_name ON tasks(project_name);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_audit_type ON audit_events(type);
CREATE INDEX IF NOT EXISTS idx_audit_workflow_id ON audit_events(workflow_id);
CREATE INDEX IF NOT EXISTS idx_runs_workflow_id ON workflow_runs(workflow_id);
