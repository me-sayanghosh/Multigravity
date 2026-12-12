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

  hasActiveSession(accountId: string): boolean {
    return this.slots.has(accountId);
  }

  activeCount(): number {
    return this.slots.size;
  }

  getActiveTaskId(accountId: string): string | null {
    return this.slots.get(accountId)?.taskId ?? null;
  }

  async startTaskSession(options: EngineSessionOptions): Promise<EngineSessionHandle> {
    const existing = this.slots.get(options.accountId);
    if (existing) {
      await this.stopAccount(options.accountId);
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
        const cur = this.slots.get(options.accountId);
        if (cur && cur.handle === handle) {
          cur.unsubscribe();
          this.slots.delete(options.accountId);
        }
      }
    });

    this.slots.set(options.accountId, {
      accountId: options.accountId,
      taskId: options.taskId,
      handle,
      unsubscribe,
    });

    return handle;
  }

  async sendPrompt(
    accountId: string,
    prompt: string,
    attachments: readonly PromptAttachment[] = []
  ): Promise<void> {
    const slot = this.slots.get(accountId);
    if (!slot) {
      throw new Error(`No active engine session for account ${accountId}`);
    }
    await slot.handle.sendPrompt(prompt, attachments);
  }

  async respondToPermission(
    accountId: string,
    requestId: string,
    approved: boolean
  ): Promise<void> {
    const slot = this.slots.get(accountId);
    if (!slot) {
      throw new Error(`No active engine session for account ${accountId}`);
    }
    await slot.handle.respondToPermission(requestId, approved);
  }

  async setModelAndEffort(accountId: string, model: string, effort: EffortLevel): Promise<void> {
    const slot = this.slots.get(accountId);
    if (!slot) return;
    await slot.handle.setModelAndEffort(model, effort);
  }

  async setPermissionMode(accountId: string, mode: LocalPermissionMode): Promise<void> {
    const slot = this.slots.get(accountId);
    if (!slot) return;
    await slot.handle.setPermissionMode?.(mode);
  }

  async stopAccount(accountId: string): Promise<void> {
    const slot = this.slots.get(accountId);
    if (!slot) return;
    this.slots.delete(accountId);
    try {
      await slot.handle.stop();
    } finally {
      if (slot.handle.pid) this.pidRegistry?.unregister(slot.handle.pid);
      slot.unsubscribe();
    }
  }

  async stopAll(): Promise<void> {
    const ids = Array.from(this.slots.keys());
    await Promise.allSettled(ids.map((id) => this.stopAccount(id)));
  }
}
