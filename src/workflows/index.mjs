import { blockerEscalationWorkflow } from "./blocker-escalation.mjs";
import { releaseGateWorkflow } from "./release-gate.mjs";
import { requirementsIntakeWorkflow } from "./requirements-intake.mjs";
import { weeklySummaryWorkflow } from "./weekly-summary.mjs";

export const workflows = [
  requirementsIntakeWorkflow,
  blockerEscalationWorkflow,
  weeklySummaryWorkflow,
  releaseGateWorkflow
];
