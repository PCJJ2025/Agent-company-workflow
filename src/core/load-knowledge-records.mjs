import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { knowledgeRecords as fallbackKnowledgeRecords } from "../sample-data/knowledge.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultKnowledgePath = path.join(__dirname, "..", "..", "data", "knowledge-base.json");

const CONTENT_TYPES = new Set(["文档", "代码", "系统数据"]);
const INTEGRATION_TARGETS = new Set(["none", "jira", "feishu", "gitlab", "oa", "hr"]);
const GOVERNANCE_TYPES = new Set(["none", "raci", "versioning", "owner", "approval", "audit"]);
const KNOWLEDGE_CATEGORIES = new Set([
  "需求与PRD",
  "项目协同",
  "发布与审批",
  "安全与合规",
  "质量与测试",
  "工程与代码库",
  "通用知识"
]);
const legacyKnowledgeCategories = new Set(["文档", "代码", "系统数据", "流程"]);

function hasAnyTag(tags, candidates) {
  return candidates.some((tag) => tags.includes(tag));
}

function deriveContentType(record) {
  if (CONTENT_TYPES.has(record.contentType)) {
    return record.contentType;
  }

  if (CONTENT_TYPES.has(record.knowledgeCategory)) {
    return record.knowledgeCategory;
  }

  const docType = String(record.docType || "").toLowerCase();
  const tags = Array.isArray(record.tags) ? record.tags : [];

  if (
    ["schema", "module", "snippet"].includes(docType) ||
    hasAnyTag(tags, ["code", "engineering", "api", "openapi", "proto", "graphql", "implementation"])
  ) {
    return "代码";
  }

  if (docType === "database" || hasAnyTag(tags, ["data", "database", "persistence", "sqlite", "postgres"])) {
    return "系统数据";
  }

  return "文档";
}

function deriveIntegrationTarget(record) {
  if (INTEGRATION_TARGETS.has(record.integrationTarget)) {
    return record.integrationTarget;
  }

  const tags = Array.isArray(record.tags) ? record.tags : [];
  const text = `${record.title || ""} ${record.summary || ""} ${record.body || ""}`.toLowerCase();

  if (hasAnyTag(tags, ["jira"]) || text.includes("jira")) {
    return "jira";
  }

  if (hasAnyTag(tags, ["feishu"]) || text.includes("飞书") || text.includes("feishu")) {
    return "feishu";
  }

  if (hasAnyTag(tags, ["gitlab"]) || text.includes("gitlab")) {
    return "gitlab";
  }

  if (hasAnyTag(tags, ["oa"]) || text.includes(" oa ")) {
    return "oa";
  }

  if (hasAnyTag(tags, ["hr"]) || text.includes("hr")) {
    return "hr";
  }

  return "none";
}

function deriveGovernanceType(record) {
  if (GOVERNANCE_TYPES.has(record.governanceType)) {
    return record.governanceType;
  }

  const tags = Array.isArray(record.tags) ? record.tags : [];
  const text = `${record.title || ""} ${record.summary || ""} ${record.body || ""}`;

  if (hasAnyTag(tags, ["raci"]) || text.includes("RACI")) {
    return "raci";
  }

  if (text.includes("版本") || text.includes("version")) {
    return "versioning";
  }

  if (hasAnyTag(tags, ["approval"]) || text.includes("审批矩阵") || text.includes("职责分离")) {
    return "approval";
  }

  if (hasAnyTag(tags, ["audit"]) || text.includes("审计")) {
    return "audit";
  }

  return "none";
}

function deriveKnowledgeCategory(record) {
  if (KNOWLEDGE_CATEGORIES.has(record.knowledgeCategory)) {
    return record.knowledgeCategory;
  }

  const tags = Array.isArray(record.tags) ? record.tags : [];
  const text = `${record.title || ""} ${record.summary || ""} ${record.body || ""}`;

  if (hasAnyTag(tags, ["security", "compliance", "handoff"]) || text.includes("越权") || text.includes("敏感数据")) {
    return "安全与合规";
  }

  if (hasAnyTag(tags, ["requirements", "prd", "acceptance", "meeting"]) || text.includes("需求") || text.includes("PRD")) {
    return "需求与PRD";
  }

  if (hasAnyTag(tags, ["release", "approval", "change"]) || text.includes("发布") || text.includes("回滚")) {
    return "发布与审批";
  }

  if (hasAnyTag(tags, ["testing", "qa", "quality", "review"])) {
    return "质量与测试";
  }

  if (
    hasAnyTag(tags, [
      "readme",
      "platform",
      "overview",
      "codebase",
      "api",
      "schema",
      "openapi",
      "proto",
      "graphql",
      "architecture",
      "design",
      "module",
      "database",
      "config",
      "env",
      "deployment",
      "operations",
      "scripts",
      "code",
      "snippet",
      "implementation",
      "persistence"
    ])
  ) {
    return "工程与代码库";
  }

  if (
    hasAnyTag(tags, ["blocker", "dependency", "summary", "risk", "jira", "feishu", "integration", "notification", "roles", "raci", "governance", "knowledge"]) ||
    hasAnyTag(tags, ["project", "sla", "workflow"])
  ) {
    return "项目协同";
  }

  if (legacyKnowledgeCategories.has(record.knowledgeCategory) && record.knowledgeCategory === "流程") {
    return "项目协同";
  }

  return "通用知识";
}

function normalizeRecord(record) {
  return {
    id: record.id,
    title: record.title,
    summary: record.summary,
    tags: Array.isArray(record.tags) ? record.tags : [],
    body: record.body,
    docType: record.docType || "note",
    ownerRole: record.ownerRole || "project_manager",
    sensitivity: record.sensitivity || "internal",
    updatedAt: record.updatedAt || null,
    contentType: deriveContentType(record),
    integrationTarget: deriveIntegrationTarget(record),
    governanceType: deriveGovernanceType(record),
    knowledgeCategory: deriveKnowledgeCategory(record)
  };
}

export function loadKnowledgeRecords({ filename = process.env.KNOWLEDGE_BASE_JSON || defaultKnowledgePath } = {}) {
  if (!filename || !fs.existsSync(filename)) {
    return fallbackKnowledgeRecords.map(normalizeRecord);
  }

  try {
    const payload = JSON.parse(fs.readFileSync(filename, "utf8"));
    if (!Array.isArray(payload)) {
      return fallbackKnowledgeRecords.map(normalizeRecord);
    }
    return payload.map(normalizeRecord);
  } catch {
    return fallbackKnowledgeRecords.map(normalizeRecord);
  }
}
