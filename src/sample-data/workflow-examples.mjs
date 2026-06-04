// 每个工作流的"填充示例"库——前端「填充示例」下拉从这里读取。
// 每个示例有 name（菜单显示）与 input（按字段填充）。
// 字段需与 src/core/workflow-fields.mjs 对齐。

export const workflowExamples = {
  "requirements-intake": [
    {
      name: "跨部门需求流转自动化",
      input: {
        title: "跨部门需求流转自动化",
        background: "多个部门在飞书和 Jira 之间手工同步任务，信息丢失严重。",
        objective: "缩短需求流转时长 30%",
        scope: "需求受理、任务拆解、评审提醒",
        acceptanceCriteria: "需求单完整率 > 95%，任务自动创建成功率 > 98%",
        deadline: "2026-06-30",
        dependencies: ["Jira", "飞书"],
        affectedTeams: ["产品", "研发", "测试"],
        projectName: "内部协同 Agent",
        iterations: 2
      }
    },
    {
      name: "客户工单智能分类",
      input: {
        title: "客户工单智能分类与分派",
        background: "客服每天手工给上千条工单打标签并转派，平均耗时 4 分钟/单，错派率高。",
        objective: "工单自动分类准确率 > 90%，平均处理时长降低 40%",
        scope: "工单接入、意图识别、自动分派、超时升级",
        acceptanceCriteria: "分类准确率 > 90%，错派率 < 5%，首次响应 < 2 分钟",
        deadline: "2026-07-15",
        dependencies: ["客服系统", "知识库", "飞书"],
        affectedTeams: ["客服", "产品", "研发"],
        projectName: "智能客服 Agent",
        iterations: 3
      }
    },
    {
      name: "移动端首页改版",
      input: {
        title: "移动端首页信息流改版",
        background: "现有首页转化率低于行业基准，信息层级混乱，老用户找不到核心入口。",
        objective: "首页点击转化率提升 20%",
        scope: "首页布局重构、个性化推荐位、A/B 实验框架",
        acceptanceCriteria: "核心入口点击率 +20%，崩溃率不升高，A/B 实验可灰度",
        deadline: "2026-08-01",
        dependencies: ["推荐服务", "埋点平台", "设计系统"],
        affectedTeams: ["产品", "设计", "研发", "测试"],
        projectName: "移动端改版"
      }
    }
  ],
  "blocker-escalation": [
    {
      name: "接口定义未冻结",
      input: {
        title: "接口定义未完成导致开发阻塞",
        description: "订单导出接口字段还未冻结，接口协议没有最终版本。",
        projectName: "内部协同 Agent",
        currentOwnerRole: "backend_lead",
        blockerAgeHours: 28,
        customerImpact: "medium",
        relatedTaskId: "task-2"
      }
    },
    {
      name: "测试环境数据缺失",
      input: {
        title: "测试环境缺少联调数据，回归无法开展",
        description: "预发环境的脱敏数据集还没就绪，QA 无法执行端到端回归。",
        projectName: "智能客服 Agent",
        currentOwnerRole: "ops",
        blockerAgeHours: 12,
        customerImpact: "low",
        relatedTaskId: "task-5"
      }
    },
    {
      name: "第三方支付联调阻塞",
      input: {
        title: "第三方支付回调签名不一致，联调中断",
        description: "支付网关沙箱返回的签名与文档不符，已多次邮件未得到对方明确答复。",
        projectName: "移动端改版",
        currentOwnerRole: "engineer",
        blockerAgeHours: 40,
        customerImpact: "high",
        relatedTaskId: "task-10"
      }
    }
  ],
  "weekly-summary": [
    {
      name: "内部协同 Agent · W22",
      input: { projectName: "内部协同 Agent", reportingWindow: "2026-W22" }
    },
    {
      name: "智能客服 Agent · W23",
      input: { projectName: "智能客服 Agent", reportingWindow: "2026-W23" }
    },
    {
      name: "移动端改版 · W24",
      input: { projectName: "移动端改版", reportingWindow: "2026-W24" }
    }
  ],
  "release-gate": [
    {
      name: "全部就绪（应放行）",
      input: {
        releaseName: "协同 Agent v1.0",
        projectName: "内部协同 Agent",
        testPassed: true,
        monitoringReady: true,
        rollbackReady: true,
        approvalsComplete: true,
        changeWindowBooked: true,
        manualApprovalConfirmed: true
      }
    },
    {
      name: "回滚未就绪（应拦截）",
      input: {
        releaseName: "支付服务 v2.3",
        projectName: "移动端改版",
        testPassed: true,
        monitoringReady: true,
        rollbackReady: false,
        approvalsComplete: false,
        changeWindowBooked: true,
        manualApprovalConfirmed: false
      }
    }
  ]
};
