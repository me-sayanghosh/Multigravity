import type { EffortLevel, LocalPermissionMode, PromptAttachment } from '@multigravity/shared';
import type { PidRegistry } from '../core/orphan-cleanup.js';
import type {
  EngineEvent,
  EngineSessionHandle,
  EngineSessionOptions,
  IAgentEngineAdapter,
} from './adapter.js';

export interface SupervisedEngineEvent {
  accountId: string;
  taskId: string;
  event: EngineEvent;
}

interface ActiveSlot {
  accountId: string;
  taskId: string;
  handle: EngineSessionHandle;
  unsubscribe: () => void;
}

/**
 * Supervises one engine process per TASK (not per account), so a single account can run several
 * conversations in parallel like Antigravity does, while accounts stay fully isolated by profile.
 */
export class EngineProcessSupervisor {
  private readonly slots = new Map<string, ActiveSlot>();
  private readonly listeners = new Set<(payload: SupervisedEngineEvent) => void>();

  constructor(
    private readonly adapter: IAgentEngineAdapter,
    private readonly pidRegistry?: PidRegistry
  ) {}

  onEvent(listener: (payload: SupervisedEngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(payload: SupervisedEngineEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch {
        // Isolate subscriber errors so one bad listener never breaks engine supervision
      }
    }
  }

  /** True when any task of the account has a live engine process. */
  hasActiveSession(accountId: string): boolean {
    return this.listAccountTaskIds(accountId).length > 0;
  }

  hasTaskSession(taskId: string): boolean {
    return this.slots.has(taskId);
  }

  activeCount(): number {
    return this.slots.size;
  }

  listAccountTaskIds(accountId: string): string[] {
    return Array.from(this.slots.values())
      .filter((slot) => slot.accountId === accountId)
      .map((slot) => slot.taskId);
  }

  async startTaskSession(options: EngineSessionOptions): Promise<EngineSessionHandle> {
    if (this.slots.has(options.taskId)) {
      await this.stopTask(options.taskId);
    }

    const handle = await this.adapter.startSession(options);
    if (handle.pid) {
      this.pidRegistry?.register({
        pid: handle.pid,
        accountId: options.accountId,
        taskId: options.taskId,
        startedAt: Date.now(),
      });
    }
    const unsubscribe = handle.onEvent((event) => {
      this.emit({ accountId: options.accountId, taskId: options.taskId, event });
      if (event.type === 'exit') {
        if (handle.pid) this.pidRegistry?.unregister(handle.pid);
        const cur = this.slots.get(options.taskId);
        if (cur && cur.handle === handle) {
          cur.unsubscribe();
          this.slots.delete(options.taskId);
        }
      }
    });

    this.slots.set(options.taskId, {
      accountId: options.accountId,
      taskId: options.taskId,
      handle,
      unsubscribe,
    });

    return handle;
  }

  private requireSlot(taskId: string): ActiveSlot {
    const slot = this.slots.get(taskId);
    if (!slot) {
      throw new Error(`No active engine session for task ${taskId}`);
    }
    return slot;
  }

  async sendPrompt(
    taskId: string,
    prompt: string,
    attachments: readonly PromptAttachment[] = []
  ): Promise<void> {
    await this.requireSlot(taskId).handle.sendPrompt(prompt, attachments);
  }

  async respondToPermission(taskId: string, requestId: string, approved: boolean): Promise<void> {
    await this.requireSlot(taskId).handle.respondToPermission(requestId, approved);
  }

  async setModelAndEffort(taskId: string, model: string, effort: EffortLevel): Promise<void> {
    await this.slots.get(taskId)?.handle.setModelAndEffort(model, effort);
  }

  async setPermissionMode(taskId: string, mode: LocalPermissionMode): Promise<void> {
    await this.slots.get(taskId)?.handle.setPermissionMode?.(mode);
  }

  async stopTask(taskId: string): Promise<void> {
    const slot = this.slots.get(taskId);
    if (!slot) return;
    this.slots.delete(taskId);
    try {
      await slot.handle.stop();
    } finally {
      if (slot.handle.pid) this.pidRegistry?.unregister(slot.handle.pid);
      slot.unsubscribe();
    }
  }

  async stopAccount(accountId: string): Promise<void> {
    await Promise.allSettled(this.listAccountTaskIds(accountId).map((id) => this.stopTask(id)));
  }

  async stopAll(): Promise<void> {
    const ids = Array.from(this.slots.keys());
    await Promise.allSettled(ids.map((id) => this.stopTask(id)));
  }
}
