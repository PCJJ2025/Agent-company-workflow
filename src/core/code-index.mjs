import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(__dirname, ".."); // src/

// "入库时打标签"：按文件路径关键字给模块打中文+英文标签。
// 检索时用你的自然语言描述去匹配这些标签。
const TAG_RULES = [
  { match: /core\/permissions\.mjs$/, tags: ["权限", "角色", "鉴权", "permission", "role"] },
  { match: /core\/auth-service\.mjs$/, tags: ["登录", "认证", "会话", "令牌", "auth", "session", "token"] },
  { match: /core\/toolbox\.mjs$/, tags: ["任务", "文档", "通知", "审批", "工具箱", "tracker", "task"] },
  { match: /core\/approval-service\.mjs$/, tags: ["审批", "发布审批", "approval"] },
  { match: /core\/workflow-engine\.mjs$/, tags: ["工作流", "引擎", "运行", "workflow", "engine"] },
  { match: /workflows\/requirements-intake\.mjs$/, tags: ["需求", "需求受理", "PRD", "任务编排", "依赖图", "requirements"] },
  { match: /workflows\/blocker-escalation\.mjs$/, tags: ["阻塞", "升级", "blocker"] },
  { match: /workflows\/release-gate\.mjs$/, tags: ["发布", "发布门禁", "release"] },
  { match: /workflows\/weekly-summary\.mjs$/, tags: ["周报", "汇总", "summary"] },
  { match: /core\/llm-service\.mjs$/, tags: ["LLM", "大模型", "claude", "anthropic", "规划", "RAG", "tool use"] },
  { match: /platform\.mjs$/, tags: ["平台", "任务", "认领", "依赖", "加轮", "claimTask", "聚合"] },
  { match: /server\.mjs$/, tags: ["HTTP", "路由", "API", "接口", "server", "SSE", "日志"] },
  { match: /core\/knowledge-base\.mjs$/, tags: ["知识库", "检索", "RAG", "search"] },
  { match: /core\/code-index\.mjs$/, tags: ["代码检索", "代码索引", "code", "标签"] },
  { match: /core\/sqlite-store\.mjs$/, tags: ["存储", "数据库", "sqlite", "持久化", "store"] },
  { match: /core\/postgres-store\.mjs$/, tags: ["存储", "数据库", "postgres", "持久化", "store"] },
  { match: /core\/integrations\.mjs$/, tags: ["集成", "jira", "飞书", "feishu", "适配器", "integration"] },
  { match: /core\/metrics\.mjs$/, tags: ["指标", "metrics", "统计"] },
  { match: /core\/audit-log\.mjs$/, tags: ["审计", "日志", "audit"] },
  { match: /core\/schema\.mjs$/, tags: ["校验", "schema", "validation"] },
  { match: /core\/errors\.mjs$/, tags: ["错误", "异常", "error"] },
  { match: /core\/utils\.mjs$/, tags: ["工具", "辅助", "utils"] },
  { match: /sample-data\//, tags: ["示例", "种子数据", "账号", "seed"] }
];

const EXPORT_PATTERNS = [
  { re: /^\s*export\s+async\s+function\s+([A-Za-z0-9_]+)/, kind: "function" },
  { re: /^\s*export\s+function\s+([A-Za-z0-9_]+)/, kind: "function" },
  { re: /^\s*export\s+class\s+([A-Za-z0-9_]+)/, kind: "class" },
  { re: /^\s*export\s+const\s+([A-Za-z0-9_]+)/, kind: "const" }
];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

function tagsFor(relPath) {
  const tags = new Set();
  for (const rule of TAG_RULES) {
    if (rule.match.test(relPath)) rule.tags.forEach((t) => tags.add(t));
  }
  // 目录名也作为标签（如 workflows、core）。
  relPath.split("/").slice(0, -1).forEach((seg) => seg && tags.add(seg));
  return [...tags];
}

function moduleDescription(lines) {
  for (const line of lines.slice(0, 8)) {
    const m = line.match(/^\s*\/\/\s?(.+)/);
    if (m) return m[1].trim();
  }
  return "";
}

let cached = null;

// 构建代码索引：扫描 src/，抽取每个模块的导出接口与行号，并打上标签。
export function buildCodeIndex({ force = false } = {}) {
  if (cached && !force) return cached;
  const files = walk(SRC_DIR);
  const modules = [];
  for (const file of files) {
    const relPath = "src/" + path.relative(SRC_DIR, file).split(path.sep).join("/");
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split("\n");
    const exportsList = [];
    lines.forEach((line, i) => {
      for (const { re, kind } of EXPORT_PATTERNS) {
        const m = line.match(re);
        if (m) {
          exportsList.push({ name: m[1], kind, line: i + 1 });
          break;
        }
      }
    });
    if (exportsList.length === 0) continue; // 只索引有对外接口的模块
    modules.push({
      path: relPath,
      tags: tagsFor(relPath),
      description: moduleDescription(lines),
      exports: exportsList
    });
  }
  cached = modules;
  return modules;
}

export function listCodeTags() {
  const set = new Set();
  for (const m of buildCodeIndex()) m.tags.forEach((t) => set.add(t));
  return [...set].sort();
}

// 把自然语言描述切成可匹配的词（中文按 2-gram + 整串，英文按单词）。
function queryTerms(query) {
  const text = String(query || "").toLowerCase();
  const terms = new Set();
  for (const w of text.match(/[a-z0-9_]+/g) || []) terms.add(w);
  const cn = text.match(/[一-龥]+/g) || [];
  for (const seg of cn) {
    terms.add(seg);
    for (let i = 0; i < seg.length - 1; i++) terms.add(seg.slice(i, i + 2)); // 2-gram
  }
  return [...terms];
}

// 按标签/描述/接口名/路径匹配，返回打分排序的模块及命中的标签。
export function searchCodeIndex(query, { tags = [], limit = 8 } = {}) {
  const modules = buildCodeIndex();
  const terms = queryTerms(query);
  const wantTags = (tags || []).map((t) => String(t).toLowerCase());

  const scored = modules.map((m) => {
    const hayTags = m.tags.map((t) => t.toLowerCase());
    const hay = [
      m.path.toLowerCase(),
      m.description.toLowerCase(),
      hayTags.join(" "),
      m.exports.map((e) => e.name.toLowerCase()).join(" ")
    ].join(" ");

    let score = 0;
    const matchedTags = new Set();
    for (const term of terms) {
      if (!term) continue;
      for (const tag of hayTags) {
        if (tag.includes(term) || term.includes(tag)) {
          score += 3; // 命中标签权重最高
          matchedTags.add(tag);
        }
      }
      if (hay.includes(term)) score += 1; // 命中描述/接口名/路径
    }
    for (const wt of wantTags) {
      if (hayTags.includes(wt)) score += 5; // 指定标签精确命中
    }
    return { module: m, score, matchedTags: [...matchedTags] };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({
      path: s.module.path,
      tags: s.module.tags,
      matchedTags: s.matchedTags,
      description: s.module.description,
      exports: s.module.exports,
      score: s.score
    }));
}
