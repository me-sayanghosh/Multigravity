import type { AppEvent } from '@multigravity/shared';
import type { AccountRepository } from '../db/repositories.js';
import { redactSecrets } from '../engine/profile-manager.js';

export interface NotificationDriver {
  isSupported(): boolean;
  show(options: { title: string; body: string; onClick: () => void }): void;
}

function createNoopNotificationDriver(): NotificationDriver {
  return {
    isSupported: () => false,
    show: () => undefined,
  };
}

type NotificationKind = 'task_done' | 'approval_needed' | 'quota_hit';

interface NotificationServiceOptions {
  driver?: NotificationDriver;
  accounts: AccountRepository;
  onFocusTask?: (accountId: string, taskId: string) => void;
  cooldownMs?: number;
  nowFn?: () => number;
  enabled?: boolean;
}

/**
 * Emits throttled, deduplicated native desktop notifications on task_done,
 * approval_needed, and quota_hit events with click-to-focus routing (FR13).
 */
export class NotificationService {
  private readonly driver: NotificationDriver;
  private readonly accounts: AccountRepository;
  private readonly onFocusTask?: (accountId: string, taskId: string) => void;
  private readonly cooldownMs: number;
  private readonly nowFn: () => number;
  private readonly lastShownByAccountKind = new Map<string, number>();
  private readonly dedupeKeys = new Set<string>();
  private readonly activeTasks = new Set<string>();
  private enabled: boolean;

  constructor(options: NotificationServiceOptions) {
    this.driver = options.driver ?? createNoopNotificationDriver();
    this.accounts = options.accounts;
    this.onFocusTask = options.onFocusTask;
    this.cooldownMs = options.cooldownMs ?? 3000;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.enabled = options.enabled ?? true;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  handleEvent(event: AppEvent): boolean {
    if (!this.enabled || !this.driver.isSupported()) {
      if (
        event.type === 'task:updated' &&
        (event.task.state === 'running' || event.task.state === 'waiting_approval')
      ) {
        this.activeTasks.add(event.task.id);
      } else if (event.type === 'task:updated' && event.task.state === 'done') {
        this.activeTasks.delete(event.task.id);
      }
      return false;
    }

    if (event.type === 'approval:requested') {
      const apr = event.approval;
      const acc = this.accounts.getById(apr.accountId);
      return this.dispatch({
        kind: 'approval_needed',
        accountId: apr.accountId,
        taskId: apr.taskId,
        dedupeKey: `approval:${apr.id}`,
        title: `Approval needed · ${acc?.label ?? apr.accountId}`,
        body: redactSecrets(`${apr.kind.toUpperCase()}: ${apr.commandOrPath}`),
      });
    }

    if (event.type === 'task:updated') {
      const task = event.task;
      if (task.state === 'running' || task.state === 'waiting_approval') {
        this.activeTasks.add(task.id);
        return false;
      }
      if (task.state === 'done' && this.activeTasks.delete(task.id)) {
        const acc = this.accounts.getById(task.accountId);
        return this.dispatch({
          kind: 'task_done',
          accountId: task.accountId,
          taskId: task.id,
          dedupeKey: `done:${task.id}:${task.finishedAt ?? ''}`,
          title: `Task completed · ${acc?.label ?? task.accountId}`,
          body: redactSecrets(task.title),
        });
      }
      return false;
    }

    if (event.type === 'engine:error' && event.code === 'QUOTA_HIT') {
      const acc = this.accounts.getById(event.accountId);
      const taskId = event.taskId ?? '';
      return this.dispatch({
        kind: 'quota_hit',
        accountId: event.accountId,
        taskId,
        dedupeKey: `quota:${event.accountId}:${taskId}:${Math.floor(this.nowFn() / this.cooldownMs)}`,
        title: `Quota limit reached · ${acc?.label ?? event.accountId}`,
        body: redactSecrets(event.message),
      });
    }

    return false;
  }

  private dispatch(params: {
    kind: NotificationKind;
    accountId: string;
    taskId: string;
    dedupeKey: string;
    title: string;
    body: string;
  }): boolean {
    if (this.dedupeKeys.has(params.dedupeKey)) {
      return false;
    }

    const now = this.nowFn();
    const throttleKey = `${params.accountId}:${params.kind}`;
    const last = this.lastShownByAccountKind.get(throttleKey);
    if (last !== undefined && now - last < this.cooldownMs) {
      return false;
    }

    this.dedupeKeys.add(params.dedupeKey);
    if (this.dedupeKeys.size > 500) {
      const first = this.dedupeKeys.values().next().value;
      if (first) this.dedupeKeys.delete(first);
    }
    this.lastShownByAccountKind.set(throttleKey, now);

    this.driver.show({
      title: params.title,
      body: params.body,
      onClick: () => {
        this.onFocusTask?.(params.accountId, params.taskId);
      },
    });
    return true;
  }
}
