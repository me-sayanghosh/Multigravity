import type { EnqueueTaskInput, QueuedTaskItem } from '@multigravity/shared';
import type { AccountRepository, TaskQueueRepository } from '../db/repositories.js';
import type { AppEventBus } from './event-bus.js';

export interface QueueDispatchDelegate {
  createAndRunQueuedItem(item: QueuedTaskItem): Promise<void>;
}

/**
 * Manages strict per-account FIFO task queues and dispatches the next queued item
 * when an account transitions back to an idle/done state (FR14).
 */
export class AccountTaskQueueService {
  private readonly dispatchingAccounts = new Set<string>();

  constructor(
    private readonly queueRepo: TaskQueueRepository,
    private readonly accounts: AccountRepository,
    private readonly bus: AppEventBus,
    private readonly delegate: QueueDispatchDelegate
  ) {}

  listByAccount(accountId: string): QueuedTaskItem[] {
    return this.queueRepo.listByAccount(accountId);
  }

  async enqueue(input: EnqueueTaskInput): Promise<QueuedTaskItem[]> {
    this.queueRepo.enqueue(input);
    const items = this.queueRepo.listByAccount(input.accountId);
    this.bus.publish({ type: 'queue:updated', accountId: input.accountId, items });
    await this.dispatchNextIfIdle(input.accountId);
    return this.queueRepo.listByAccount(input.accountId);
  }

  reorder(accountId: string, orderedIds: readonly string[]): QueuedTaskItem[] {
    const items = this.queueRepo.reorder(accountId, orderedIds);
    this.bus.publish({ type: 'queue:updated', accountId, items });
    return items;
  }

  remove(accountId: string, itemId: string): QueuedTaskItem[] {
    const items = this.queueRepo.remove(accountId, itemId);
    this.bus.publish({ type: 'queue:updated', accountId, items });
    return items;
  }

  async dispatchNextIfIdle(accountId: string): Promise<QueuedTaskItem | null> {
    if (this.dispatchingAccounts.has(accountId)) return null;
    this.dispatchingAccounts.add(accountId);
    let firstDispatched: QueuedTaskItem | null = null;
    try {
      while (true) {
        const acc = this.accounts.getById(accountId);
        if (!acc || (acc.status !== 'idle' && acc.status !== 'done')) {
          break;
        }
        const next = this.queueRepo.shiftNext(accountId);
        if (!next) break;
        if (!firstDispatched) firstDispatched = next;
        this.bus.publish({
          type: 'queue:updated',
          accountId,
          items: this.queueRepo.listByAccount(accountId),
        });
        await this.delegate.createAndRunQueuedItem(next);
      }
      return firstDispatched;
    } finally {
      this.dispatchingAccounts.delete(accountId);
    }
  }
}
