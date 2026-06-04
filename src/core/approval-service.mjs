import { NotFoundError, ValidationError } from "./errors.mjs";
import { clone } from "./utils.mjs";

function matchesFilter(approval, filter = {}) {
  return Object.entries(filter).every(([key, value]) => approval[key] === value);
}

function canViewApproval(actor, approval) {
  return (
    approval.requesterUserId === actor.userId ||
    approval.requiredApproverRole === actor.role ||
    approval.decidedByUserId === actor.userId
  );
}

export class ApprovalService {
  constructor({ toolbox }) {
    this.toolbox = toolbox;
  }

  async listForActor(actor, filter = {}) {
    const approvals = await this.toolbox.approvals.list();
    return approvals
      .filter((approval) => canViewApproval(actor, approval))
      .filter((approval) => matchesFilter(approval, filter))
      .map((approval) => clone(approval));
  }

  async getForActor(actor, approvalId) {
    const approval = await this.toolbox.approvals.get(approvalId);
    if (!approval || !canViewApproval(actor, approval)) {
      throw new NotFoundError("Approval not found", { approvalId });
    }
    return clone(approval);
  }

  async approve(approvalId, actor, notes = "") {
    const approval = await this.getForActor(actor, approvalId);
    if (approval.status !== "pending") {
      throw new ValidationError("Approval is not pending", [
        { path: "approval.status", message: `must be pending, got ${approval.status}` }
      ]);
    }
    return await this.toolbox.approvals.approve(approvalId, actor, notes);
  }

  async reject(approvalId, actor, notes = "") {
    const approval = await this.getForActor(actor, approvalId);
    if (approval.status !== "pending") {
      throw new ValidationError("Approval is not pending", [
        { path: "approval.status", message: `must be pending, got ${approval.status}` }
      ]);
    }
    return await this.toolbox.approvals.reject(approvalId, actor, notes);
  }
}
