import { PERMISSIONS } from "../core/permissions.mjs";
import { weeklySummaryInputSchema } from "../core/workflow-schemas.mjs";

export const weeklySummaryWorkflow = {
  id: "weekly-summary",
  name: "项目周报 Agent",
  description: "汇总项目任务状态、阻塞、风险和待决策事项。",
  permission: PERMISSIONS.WORKFLOW_SUMMARY_RUN,
  inputSchema: weeklySummaryInputSchema,
  async run(ctx) {
    const { input, tools, knowledgeBase, llm, record } = ctx;
    const projectName = input.projectName || "未命名项目";
    const tasks = await tools.tracker.listTasks({ projectName });
    const blocked = tasks.filter((task) => task.status === "blocked");
    const done = tasks.filter((task) => task.status === "done");
    const open = tasks.filter((task) => task.status === "open");

    const knowledgeHits = knowledgeBase.search("周报 进展 风险 阻塞", { tags: ["summary"] });

    await record({
      type: "workflow.step",
      step: "aggregate_project_state",
      taskCount: tasks.length,
      blockedCount: blocked.length
    });

    const stats = {
      total: tasks.length,
      done: done.length,
      open: open.length,
      blocked: blocked.length
    };
    const summaryDraft = await llm.summarizeWeeklyReport({
      projectName,
      reportingWindow: input.reportingWindow,
      stats,
      blockedTasks: blocked,
      tasks,
      knowledgeHits
    });

    const document = await tools.docs.create({
      title: summaryDraft.title || `${projectName} 周报 - ${input.reportingWindow || "当前周期"}`,
      body: summaryDraft.body,
      tags: ["summary", projectName]
    });

    return {
      status: "summarized",
      summary: "已生成项目周报。",
      actions: [
        { type: "document_created", documentId: document.documentId }
      ],
      artifacts: {
        document,
        stats,
        highlights: summaryDraft.highlights || [],
        knowledgeHits
      }
    };
  }
};
