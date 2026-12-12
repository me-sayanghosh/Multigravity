import { randomUUID } from 'node:crypto';
import type { AccountStatus, ApprovalRequestPayload, TaskState } from '@multigravity/shared';
import type { AccountRepository, MessageRepository, TaskRepository } from '../db/repositories.js';
import type { EngineEvent } from '../engine/adapter.js';
import { redactSecrets } from '../engine/profile-manager.js';
import type { AppEventBus } from './event-bus.js';

interface ActiveAssistantBuffer {
  messageId: string;
  content: string;
}

export class AccountStateMachine {
  private readonly buffers = new Map<string, ActiveAssistantBuffer>();

  constructor(
    private readonly accounts: AccountRepository,
    private readonly tasks: TaskRepository,
    private readonly messages: MessageRepository,
    private readonly bus: AppEventBus
  ) {}

  /**
   * An account can run several tasks at once, so its badge reflects the most urgent sibling:
   * approval needed > running > the requested terminal status (done/idle/error/quota).
   */
  resolveAccountStatus(accountId: string, requested: AccountStatus): AccountStatus {
    if (requested === 'error' || requested === 'quota_hit') return requested;
    const siblings = this.tasks.listByAccount(accountId);
    if (siblings.some((t) => t.state === 'waiting_approval')) return 'waiting_approval';
    if (siblings.some((t) => t.state === 'running')) return 'running';
    return requested;
  }

  /** Persists + publishes the aggregate account status after a task state change. */
  syncAccountStatus(accountId: string, requested: AccountStatus): void {
    const account = this.accounts.updateStatus(
      accountId,
      this.resolveAccountStatus(accountId, requested)
    );
    this.bus.publish({
      type: 'account:status',
      accountId,
      status: account.status,
      timestamp: Date.now(),
    });
  }

  transitionAccountAndTask(accountId: string, taskId: string, status: AccountStatus): void {
    const taskState: TaskState = status === 'idle' ? 'done' : status;
    const task = this.tasks.updateState(taskId, taskState);
    this.syncAccountStatus(accountId, status);
    this.bus.publish({ type: 'task:updated', task });
  }

  handleUserPrompt(
    accountId: string,
    taskId: string,
    prompt: string,
    metadata?: Record<string, unknown>
  ): void {
    const userMsg = this.messages.append({
      taskId,
      role: 'user',
      content: prompt,
      metadata,
    });
    this.bus.publish({ type: 'message:added', accountId, message: userMsg });
    this.transitionAccountAndTask(accountId, taskId, 'running');
  }

  handleApprovalDecision(
    accountId: string,
    taskId: string,
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ): void {
    this.bus.publish({
      type: 'approval:resolved',
      approvalId,
      accountId,
      taskId,
      approved,
    });
    if (approved) {
      if (editedCommand) {
        const note = this.messages.append({
          taskId,
          role: 'approval',
          content: `Approved with edited command: ${editedCommand}`,
        });
        this.bus.publish({ type: 'message:added', accountId, message: note });
      }
      this.transitionAccountAndTask(accountId, taskId, 'running');
    } else {
      const msg = this.messages.append({
        taskId,
        role: 'approval',
        content: 'Action rejected by user.',
      });
      this.bus.publish({ type: 'message:added', accountId, message: msg });
    }
  }

  handleEngineEvent(accountId: string, taskId: string, event: EngineEvent): void {
    switch (event.type) {
      case 'session_ready': {
        this.tasks.setConversationId(taskId, event.conversationId);
        const updated = this.tasks.getById(taskId);
        if (updated) this.bus.publish({ type: 'task:updated', task: updated });
        break;
      }

      case 'text_delta': {
        let buf = this.buffers.get(taskId);
        if (!buf) {
          const msg = this.messages.append({
            id: randomUUID(),
            taskId,
            role: 'assistant',
            content: '',
          });
          buf = { messageId: msg.id, content: '' };
          this.buffers.set(taskId, buf);
          this.bus.publish({ type: 'message:added', accountId, message: msg });
        }
        buf.content += event.delta;
        this.messages.updateContent(buf.messageId, buf.content);
        this.bus.publish({
          type: 'message:delta',
          accountId,
          taskId,
          messageId: buf.messageId,
          delta: event.delta,
          contentLength: buf.content.length,
          timestamp: Date.now(),
        });
        break;
      }

      case 'tool_call': {
        if (event.status === 'done' || event.status === 'failed') {
          const msg = this.messages.append({
            taskId,
            role: 'tool',
            content: event.output ? `${event.title}\n${event.output}` : event.title,
            metadata: { toolCallId: event.toolCallId, status: event.status },
          });
          this.bus.publish({ type: 'message:added', accountId, message: msg });
        }
        break;
      }

      case 'permission_request': {
        this.transitionAccountAndTask(accountId, taskId, 'waiting_approval');
        const approval: ApprovalRequestPayload = {
          ...event.request,
          accountId,
          taskId,
        };
        this.bus.publish({ type: 'approval:requested', approval });
        break;
      }

      case 'turn_done': {
        this.buffers.delete(taskId);
        const task = this.tasks.getById(taskId);
        if (task && task.state !== 'quota_hit' && task.state !== 'error') {
          const nextStatus: AccountStatus = event.stopReason === 'cancelled' ? 'idle' : 'done';
          const taskState: TaskState = event.stopReason === 'cancelled' ? 'cancelled' : 'done';
          const updatedTask = this.tasks.updateState(taskId, taskState);
          this.syncAccountStatus(accountId, nextStatus);
          this.bus.publish({ type: 'task:updated', task: updatedTask });
        }
        break;
      }

      case 'quota_hit': {
        this.buffers.delete(taskId);
        const safeMsg = redactSecrets(event.message);
        this.transitionAccountAndTask(accountId, taskId, 'quota_hit');
        const sysMsg = this.messages.append({
          taskId,
          role: 'system',
          content: `Quota hit: ${safeMsg}`,
        });
        this.bus.publish({ type: 'message:added', accountId, message: sysMsg });
        this.bus.publish({
          type: 'engine:error',
          accountId,
          taskId,
          code: 'QUOTA_HIT',
          message: safeMsg,
        });
        break;
      }

      case 'auth_required':
      case 'error': {
        this.buffers.delete(taskId);
        const safeMsg = redactSecrets(event.message);
        this.transitionAccountAndTask(accountId, taskId, 'error');
        const sysMsg = this.messages.append({
          taskId,
          role: 'system',
          content: `Engine error: ${safeMsg}`,
        });
        this.bus.publish({ type: 'message:added', accountId, message: sysMsg });
        this.bus.publish({
          type: 'engine:error',
          accountId,
          taskId,
          code: event.type === 'auth_required' ? 'AUTH_REQUIRED' : event.code,
          message: safeMsg,
        });
        break;
      }

      case 'exit': {
        this.buffers.delete(taskId);
        const task = this.tasks.getById(taskId);
        if (task && (task.state === 'running' || task.state === 'waiting_approval')) {
          const message = `Engine exited unexpectedly (code=${String(event.code)}, signal=${String(event.signal)})`;
          this.transitionAccountAndTask(accountId, taskId, 'error');
          this.bus.publish({
            type: 'engine:error',
            accountId,
            taskId,
            code: 'ENGINE_EXIT',
            message,
          });
        }
        break;
      }
    }
  }
}
