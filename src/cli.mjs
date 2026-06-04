#!/usr/bin/env node
// Agent-Company 命令行交互框。
// 进程内直接驱动 platform（无需先启动 HTTP 服务）：登录 → 选工作流 → 填字段 → 运行 → 看结果。
// 用法：npm run cli   或   node src/cli.mjs

import readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import { createPlatform } from "./platform.mjs";
import { workflowFields, buildInput } from "./core/workflow-fields.mjs";
import { createSeedUsers } from "./sample-data/users.mjs";
import { roleLabel } from "./core/permissions.mjs";

// 自建行队列：readline/promises 的 question() 在两次提问之间到达的行会被丢弃，
// 管道驱动时会卡住。这里缓冲所有 line 事件，question() 优先消费已缓冲的行。
const rl = readline.createInterface({ input, output });
const lineQueue = [];
let pendingResolve = null;
let inputClosed = false;
rl.on("line", (line) => {
  if (pendingResolve) {
    const r = pendingResolve;
    pendingResolve = null;
    r(line);
  } else {
    lineQueue.push(line);
  }
});
rl.on("close", () => {
  inputClosed = true;
  if (pendingResolve) {
    const r = pendingResolve;
    pendingResolve = null;
    r(null);
  }
});

function question(prompt) {
  output.write(prompt);
  if (lineQueue.length > 0) {
    return Promise.resolve(lineQueue.shift());
  }
  if (inputClosed) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    pendingResolve = resolve;
  });
}
const rlQuestion = (prompt) => question(prompt).then((v) => (v === null ? "" : v));

function title(text) {
  console.log(`\n\x1b[1m\x1b[36m${text}\x1b[0m`);
}
function ok(text) {
  console.log(`\x1b[32m${text}\x1b[0m`);
}
function err(text) {
  console.log(`\x1b[31m${text}\x1b[0m`);
}
function dim(text) {
  console.log(`\x1b[2m${text}\x1b[0m`);
}

async function pickFromList(label, items, render) {
  title(label);
  items.forEach((item, i) => console.log(`  ${i + 1}) ${render(item)}`));
  while (true) {
    const answer = (await rlQuestion("> ")).trim();
    const idx = Number(answer) - 1;
    if (Number.isInteger(idx) && idx >= 0 && idx < items.length) {
      return items[idx];
    }
    err(`请输入 1 到 ${items.length} 之间的数字。`);
  }
}

async function login(platform) {
  const users = createSeedUsers();
  while (true) {
    const picked = await pickFromList(
      "选择登录账号：",
      users,
      (u) => `${u.username}  （${u.displayName} · ${roleLabel(u.role)}）`
    );
    const password = (await rlQuestion(`输入 ${picked.username} 的密码（直接回车使用演示密码）：`)).trim();
    try {
      const session = await platform.login({
        username: picked.username,
        password: password || picked.password
      });
      ok(`\n✅ 登录成功：${session.user.displayName}（${roleLabel(session.user.role)}）`);
      return session.user;
    } catch (e) {
      err(`登录失败：${e.message}`);
    }
  }
}

async function collectField(field) {
  const reqMark = field.required ? "\x1b[31m*\x1b[0m" : " ";
  const hint = field.placeholder ? ` \x1b[2m例：${field.placeholder}\x1b[0m` : "";

  if (field.type === "boolean") {
    const ans = (await rlQuestion(`${reqMark} ${field.label} [y/N]: `)).trim();
    return ans;
  }
  if (field.type === "enum") {
    const ans = (await rlQuestion(`${reqMark} ${field.label} (${field.options.join(" / ")}): `)).trim();
    return ans;
  }
  while (true) {
    const ans = (await rlQuestion(`${reqMark} ${field.label}${hint}: `)).trim();
    if (field.required && ans === "") {
      err("  此项必填。");
      continue;
    }
    return ans;
  }
}

async function runWorkflow(platform, user) {
  const workflows = platform.listWorkflows();
  const wf = await pickFromList(
    "选择工作流：",
    workflows,
    (w) => `${w.name}  \x1b[2m(${w.id})\x1b[0m — ${w.description}`
  );

  const fields = workflowFields[wf.id] || [];
  title(`填写「${wf.name}」字段（标 * 为必填）：`);
  const formValues = {};
  for (const field of fields) {
    formValues[field.name] = await collectField(field);
  }

  const inputPayload = buildInput(wf.id, formValues);
  dim(`\n提交 input：${JSON.stringify(inputPayload)}`);

  try {
    const result = await platform.runWorkflow({
      workflowId: wf.id,
      actorRole: user.role,
      actorUserId: user.userId,
      actorUsername: user.username,
      actorDisplayName: user.displayName,
      input: inputPayload
    });
    ok(`\n✅ 运行完成 — status: ${result.status}`);
    console.log(JSON.stringify(result, null, 2));
  } catch (e) {
    err(`\n❌ 运行失败：${e.message}`);
    if (e.details) dim(JSON.stringify(e.details, null, 2));
  }
}

async function searchKnowledge(platform) {
  const q = (await rlQuestion("\n检索关键词: ")).trim();
  if (!q) return;
  const result = await platform.queryKnowledge(q, { limit: 5 });
  console.log(JSON.stringify(result, null, 2));
}

async function mainMenu(platform, user) {
  const actions = [
    { key: "运行工作流", fn: () => runWorkflow(platform, user) },
    { key: "知识库检索", fn: () => searchKnowledge(platform) },
    { key: "查看指标 (metrics)", fn: async () => console.log(JSON.stringify(await platform.getMetrics(), null, 2)) },
    { key: "查看状态快照 (state)", fn: async () => console.log(JSON.stringify(await platform.getState(), null, 2)) },
    { key: "查看审计日志 (audit)", fn: async () => console.log(JSON.stringify(await platform.getAuditTrail(), null, 2)) },
    { key: "切换账号", fn: "switch" },
    { key: "退出", fn: "exit" }
  ];

  while (true) {
    const choice = await pickFromList(`主菜单（当前：${user.displayName} / ${roleLabel(user.role)}）`, actions, (a) => a.key);
    if (choice.fn === "exit") return "exit";
    if (choice.fn === "switch") return "switch";
    try {
      await choice.fn();
    } catch (e) {
      err(`操作失败：${e.message}`);
    }
  }
}

async function main() {
  console.log("\x1b[1m=== Agent-Company 命令行交互框 ===\x1b[0m");
  const platform = createPlatform();
  try {
    while (true) {
      const user = await login(platform);
      const outcome = await mainMenu(platform, user);
      if (outcome === "exit") break;
    }
  } finally {
    rl.close();
    if (typeof platform.close === "function") await platform.close();
    ok("\n再见 👋");
  }
}

main().catch((e) => {
  err(`致命错误：${e.stack || e.message}`);
  process.exit(1);
});
