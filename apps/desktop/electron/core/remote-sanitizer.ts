import type { AppEvent } from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { AppCore } from './app-core.js';

export interface PushNotificationSpec {
  eventType: 'task_done' | 'approval_needed' | 'quota_hit';
  title: string;
  body: string;
  accountId: string;
  taskId: string;
  dedupeKey: string;
}

export function sanitizeRemoteAppEvent(event: AppEvent): AppEvent {
  switch (event.type) {
    case 'task:updated':
      return {
        ...event,
        task: { ...event.task, title: redactSecrets(event.task.title) },
      };
    case 'account:project-added':
      return {
        ...event,
        project: { ...event.project, displayName: redactSecrets(event.project.displayName) },
      };
    case 'message:added':
      return {
        ...event,
        message: { ...event.message, content: redactSecrets(event.message.content) },
      };
    case 'message:delta': {
      // Redaction can change the delta length, so the desktop-only dedupe length is not forwarded
      const rest: Record<string, unknown> = { ...event };
      delete rest['contentLength'];
      return { ...(rest as typeof event), delta: redactSecrets(event.delta) };
    }
    case 'messages:replaced':
      return {
        ...event,
        messages: event.messages.map((m) => ({ ...m, content: redactSecrets(m.content) })),
      };
    case 'approval:requested':
      return {
        ...event,
        approval: {
          ...event.approval,
          title: redactSecrets(event.approval.title),
          commandOrPath: redactSecrets(event.approval.commandOrPath),
        },
      };
    default:
      return event;
  }
}

export function buildSanitizedSnapshot(core: AppCore): Record<string, unknown> {
  return {
    accounts: core.accounts.list().map((a) => ({
      id: a.id,
      label: a.label,
      status: a.status,
      updatedAt: a.updatedAt,
    })),
    tasks: core.tasks.listAll().map((t) => ({
      ...t,
      title: redactSecrets(t.title),
    })),
    pendingApprovals: core.approvals.listPending().map((a) => ({
      ...a,
      title: redactSecrets(a.title),
      commandOrPath: redactSecrets(a.commandOrPath),
    })),
  };
}

export function buildPushNotificationSpec(event: AppEvent): PushNotificationSpec | null {
  if (event.type === 'task:updated') {
    if (event.task.state === 'done') {
      return {
        eventType: 'task_done',
        title: 'Task Completed',
        body: 'A task finished on your MultiGravity desktop.',
        accountId: event.task.accountId,
        taskId: event.task.id,
        dedupeKey: `task_done:${event.task.id}:${event.task.finishedAt ?? event.task.createdAt}`,
      };
    }
    if (event.task.state === 'quota_hit') {
      return {
        eventType: 'quota_hit',
        title: 'Account Quota Reached',
        body: 'An active account paused after hitting its model quota.',
        accountId: event.task.accountId,
        taskId: event.task.id,
        dedupeKey: `quota_hit:${event.task.id}`,
      };
    }
    return null;
  }

  if (event.type === 'approval:requested') {
    return {
      eventType: 'approval_needed',
      title: 'Approval Needed',
      body: 'An agent action requires your approval in MultiGravity Remote.',
      accountId: event.approval.accountId,
      taskId: event.approval.taskId,
      dedupeKey: `approval_needed:${event.approval.id}`,
    };
  }

  return null;
}
