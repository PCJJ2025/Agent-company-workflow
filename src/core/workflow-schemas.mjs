export const requirementsIntakeInputSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    title: { type: "string", minLength: 1 },
    background: { type: "string", minLength: 1 },
    objective: { type: "string", minLength: 1 },
    scope: { type: "string", minLength: 1 },
    acceptanceCriteria: { type: "string", minLength: 1 },
    deadline: { type: "string", minLength: 1 },
    dependencies: {
      type: "array",
      items: { type: "string", minLength: 1 }
    },
    affectedTeams: {
      type: "array",
      items: { type: "string", minLength: 1 }
    },
    projectName: { type: "string", minLength: 1 }
  }
};

export const blockerEscalationInputSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    title: { type: "string", minLength: 1 },
    description: { type: "string", minLength: 1 },
    projectName: { type: "string", minLength: 1 },
    currentOwnerRole: { type: "string", minLength: 1 },
    blockerAgeHours: { type: "number", min: 0 },
    customerImpact: { type: "string", enum: ["low", "medium", "high"] },
    relatedTaskId: { type: "string", minLength: 1 }
  }
};

export const releaseGateInputSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    releaseName: { type: "string", minLength: 1 },
    projectName: { type: "string", minLength: 1 },
    testPassed: { type: "boolean" },
    monitoringReady: { type: "boolean" },
    rollbackReady: { type: "boolean" },
    approvalsComplete: { type: "boolean" },
    changeWindowBooked: { type: "boolean" },
    manualApprovalConfirmed: { type: "boolean" }
  }
};

export const weeklySummaryInputSchema = {
  type: "object",
  additionalProperties: true,
  properties: {
    projectName: { type: "string", minLength: 1 },
    reportingWindow: { type: "string", minLength: 1 }
  }
};
