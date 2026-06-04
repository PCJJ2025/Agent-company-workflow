import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPlatform } from "../src/platform.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function printUsage() {
  console.log(`Usage:
  node scripts/jira-project.mjs create --file data/jira-project.create.json
  node scripts/jira-project.mjs update --file data/jira-project.update.json

Optional flags:
  --username <local-agent-username>   default: project_manager
  --password <local-agent-password>   default: Project#2026
  --file <json-file>
  --project <jira-project-key-or-id>  required for update if not present in file

The script reads Jira credentials from .env and calls the local platform directly.
`);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {};

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument: ${arg}`);
    }
    const key = arg.slice(2);
    const value = rest[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    options[key] = value;
    index += 1;
  }

  return {
    command,
    options
  };
}

function resolveJsonFile(filename) {
  if (!filename) {
    return null;
  }
  if (path.isAbsolute(filename)) {
    return filename;
  }
  return path.join(projectRoot, filename);
}

function readJsonFile(filename) {
  if (!filename) {
    return {};
  }
  const content = fs.readFileSync(filename, "utf8");
  return JSON.parse(content);
}

function ensureCreatePayload(payload) {
  const requiredFields = ["key", "name", "projectTypeKey", "projectTemplateKey"];
  const missingFields = requiredFields.filter((field) => !payload[field]);
  if (missingFields.length > 0) {
    throw new Error(`Create payload is missing required fields: ${missingFields.join(", ")}`);
  }
}

function ensureUpdatePayload(projectIdOrKey, patch) {
  if (!projectIdOrKey) {
    throw new Error("Update requires project id or key. Provide --project or add projectIdOrKey to the JSON file.");
  }
  const hasFields = Object.values(patch).some((value) => value !== undefined);
  if (!hasFields) {
    throw new Error("Update payload must include at least one field to modify.");
  }
}

function normalizeCreatePayload(rawPayload) {
  return {
    key: rawPayload.key,
    name: rawPayload.name,
    description: rawPayload.description,
    projectTypeKey: rawPayload.projectTypeKey,
    projectTemplateKey: rawPayload.projectTemplateKey,
    leadAccountId: rawPayload.leadAccountId,
    url: rawPayload.url,
    assigneeType: rawPayload.assigneeType,
    avatarId: rawPayload.avatarId,
    categoryId: rawPayload.categoryId,
    issueSecurityScheme: rawPayload.issueSecurityScheme,
    notificationScheme: rawPayload.notificationScheme,
    permissionScheme: rawPayload.permissionScheme
  };
}

function normalizeUpdatePayload(rawPayload) {
  return {
    key: rawPayload.key,
    name: rawPayload.name,
    description: rawPayload.description,
    projectTypeKey: rawPayload.projectTypeKey,
    projectTemplateKey: rawPayload.projectTemplateKey,
    leadAccountId: rawPayload.leadAccountId,
    url: rawPayload.url,
    assigneeType: rawPayload.assigneeType,
    avatarId: rawPayload.avatarId,
    categoryId: rawPayload.categoryId,
    issueSecurityScheme: rawPayload.issueSecurityScheme,
    notificationScheme: rawPayload.notificationScheme,
    permissionScheme: rawPayload.permissionScheme
  };
}

const { command, options } = parseArgs(process.argv.slice(2));

if (!command || command === "--help" || command === "help") {
  printUsage();
  process.exit(command ? 0 : 1);
}

if (!["create", "update"].includes(command)) {
  console.error(`Unsupported command: ${command}`);
  printUsage();
  process.exit(1);
}

const inputFile = resolveJsonFile(options.file);
const rawPayload = readJsonFile(inputFile);
const platform = createPlatform();

try {
  const session = await platform.login({
    username: options.username || "project_manager",
    password: options.password || "Project#2026"
  });

  if (command === "create") {
    const payload = normalizeCreatePayload(rawPayload);
    ensureCreatePayload(payload);
    const project = await platform.createJiraProject({
      actor: session.user,
      payload
    });
    console.log(JSON.stringify({ command, project }, null, 2));
  } else {
    const projectIdOrKey = options.project || rawPayload.projectIdOrKey || rawPayload.projectKey || rawPayload.key;
    const patch = normalizeUpdatePayload(rawPayload);
    ensureUpdatePayload(projectIdOrKey, patch);
    const project = await platform.updateJiraProject({
      actor: session.user,
      projectIdOrKey,
      patch
    });
    console.log(JSON.stringify({ command, project }, null, 2));
  }
} catch (error) {
  console.error(error.message);
  if (error.code) {
    console.error(`code: ${error.code}`);
  }
  if (error.details) {
    console.error(JSON.stringify(error.details, null, 2));
  }
  process.exitCode = 1;
} finally {
  await platform.close();
}
