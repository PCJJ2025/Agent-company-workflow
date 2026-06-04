import { clone, createId, nowIso } from "./utils.mjs";

export class AuditLog {
  constructor({ store } = {}) {
    this.store = store;
    this.events = [];
    this.subscribers = new Set();
  }

  // 订阅审计事件（Agent 运行日志）。返回取消订阅函数。
  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  notify(entry) {
    for (const fn of this.subscribers) {
      try {
        fn(entry);
      } catch {
        // 订阅者异常不影响审计写入。
      }
    }
  }

  async record(event) {
    const entry = {
      eventId: createId("audit"),
      timestamp: nowIso(),
      ...event
    };

    this.notify(entry);

    if (this.store) {
      return await this.store.insertAuditEvent(entry);
    }

    this.events.push(entry);
    return clone(entry);
  }

  async list({ type, workflowId, limit = 200 } = {}) {
    if (this.store) {
      return await this.store.listAuditEvents({ type, workflowId, limit });
    }

    let items = this.events;
    if (type) {
      items = items.filter((event) => event.type === type);
    }
    if (workflowId) {
      items = items.filter((event) => event.workflowId === workflowId);
    }
    return clone(items.slice(-limit).reverse());
  }

  async reset() {
    if (!this.store) {
      this.events = [];
    }
  }
}
