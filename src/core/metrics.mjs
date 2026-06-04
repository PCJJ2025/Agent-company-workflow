import { clone, nowIso } from "./utils.mjs";

export class MetricsStore {
  constructor({ store } = {}) {
    this.store = store;
    this.workflowStats = new Map();
  }

  async recordRun({ workflowId, status, durationMs, estimatedCostUnits }) {
    if (this.store) {
      await this.store.insertWorkflowRun({
        workflowId,
        status,
        durationMs,
        estimatedCostUnits,
        createdAt: nowIso()
      });
      return;
    }

    const stats = this.workflowStats.get(workflowId) || {
      workflowId,
      runs: 0,
      success: 0,
      invalid: 0,
      denied: 0,
      failed: 0,
      manualReview: 0,
      totalDurationMs: 0,
      totalCostUnits: 0
    };

    stats.runs += 1;
    stats.totalDurationMs += durationMs;
    stats.totalCostUnits += estimatedCostUnits;

    if (status === "completed" || status === "ready_for_review" || status === "escalated" || status === "summarized" || status === "approved") {
      stats.success += 1;
    } else if (status === "manual_review_required" || status === "blocked") {
      stats.manualReview += 1;
    } else if (status === "invalid") {
      stats.invalid += 1;
    } else if (status === "denied") {
      stats.denied += 1;
    } else {
      stats.failed += 1;
    }

    this.workflowStats.set(workflowId, stats);
  }

  async snapshot() {
    if (this.store) {
      return await this.store.snapshotMetrics();
    }

    return clone(
      Array.from(this.workflowStats.values()).map((item) => ({
        ...item,
        averageDurationMs: item.runs === 0 ? 0 : Math.round(item.totalDurationMs / item.runs),
        averageCostUnits: item.runs === 0 ? 0 : Number((item.totalCostUnits / item.runs).toFixed(2)),
        successRate: item.runs === 0 ? 0 : Number((item.success / item.runs).toFixed(2))
      }))
    );
  }

  async reset() {
    if (!this.store) {
      this.workflowStats = new Map();
    }
  }
}
