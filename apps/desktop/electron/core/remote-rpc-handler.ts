import path from 'node:path';
import {
  DEFAULT_MODEL_ID,
  getErrorMessage,
  type EffortLevel,
  type QueuedTaskFolder,
} from '@multigravity/shared';
import { redactSecrets } from '../engine/profile-manager.js';
import type { AppCore } from './app-core.js';
import { buildSanitizedSnapshot } from './remote-sanitizer.js';

const RAW_ALLOWED_REMOTE_ACTIONS = new Set([
  'ping',
  'get_snapshot',
  'get_models',
  'list_tasks',
  'list_messages',
  'list_queue',
  'enqueue_task',
  'reorder_queue',
  'remove_queued_task',
  'stop_task',
  'respond_approval',
  'get_diff',
  'review_diff',
  'send_prompt',
  'register_push_subscription',
]);

export const ALLOWED_REMOTE_ACTIONS: ReadonlySet<string> = Object.freeze(
  new Proxy(RAW_ALLOWED_REMOTE_ACTIONS, {
    get(target, prop) {
      if (prop === 'add' || prop === 'delete' || prop === 'clear') return undefined;
      const val = Reflect.get(target, prop, target);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  })
);

export type RemoteConfirmationHandler = (req: {
  deviceId: string;
  accountId: string;
  prompt: string;
  reasons: string[];
}) => Promise<boolean>;

export interface RemoteRpcRequest {
  kind: 'rpc_request';
  requestId: string;
  action: string;
  payload?: Record<string, unknown>;
  sentAt?: number;
}

const DESTRUCTIVE_PROMPT_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brm\s+-[a-z]*r[a-z]*f\b|\brm\s+-[a-z]*f[a-z]*r\b/i, reason: 'destructive rm -rf' },
  { pattern: /(?:^|\s)sudo\s+/i, reason: 'privileged sudo execution' },
  { pattern: /\bmkfs(?:\.[a-z0-9]+)?\b|\bdd\s+if=/i, reason: 'raw disk modification' },
  { pattern: /\bgit\s+push\s+(?:--force|-f)\b/i, reason: 'force git push' },
  { pattern: /\bdrop\s+(?:table|database)\b/i, reason: 'destructive SQL DROP' },
  {
    pattern: /(?:^|\s)(?:\/etc\/|\/System\/|~\/\.ssh\/?|\.\.\/\.\.|\/Users\/[^/\s]+\/\.ssh)/i,
    reason: 'sensitive or out-of-root host path reference',
  },
];

export function assessRemotePromptRisk(prompt: string): { risky: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const rule of DESTRUCTIVE_PROMPT_PATTERNS) {
    if (rule.pattern.test(prompt)) {
      reasons.push(rule.reason);
    }
  }
  return { risky: reasons.length > 0, reasons };
}

function resolveAllowedFoldersForAccount(
  core: AppCore,
  accountId: string,
  requestedFolders: unknown
): { ok: true; folders: QueuedTaskFolder[] } | { ok: false; rejectedPath: string } {
  if (!Array.isArray(requestedFolders) || requestedFolders.length === 0) {
    return { ok: true, folders: [] };
  }
  const knownRoots = new Set<string>();
  for (const t of core.tasks.listByAccount(accountId)) {
    for (const r of core.workspaceRoots.listByTask(t.id)) {
      knownRoots.add(path.resolve(r.folderPath));
    }
  }

  const validated: QueuedTaskFolder[] = [];
  for (const item of requestedFolders) {
    if (!item || typeof item !== 'object') {
      return { ok: false, rejectedPath: String(item) };
    }
    const rawPath = String((item as { folderPath?: unknown }).folderPath ?? '');
    const resolved = path.resolve(rawPath);
    if (!rawPath || rawPath.includes('..') || !knownRoots.has(resolved)) {
      return { ok: false, rejectedPath: rawPath || '(empty)' };
    }
    validated.push({
      folderPath: resolved,
      mode: (item as { mode?: unknown }).mode === 'read_only' ? 'read_only' : 'editable',
    });
  }
  return { ok: true, folders: validated };
}

async function verifyRemoteTaskPreflight(params: {
  core: AppCore;
  deviceId: string;
  accountId: string;
  prompt: string;
  requestedFolders: unknown;
  confirmRemoteCommand?: RemoteConfirmationHandler;
}): Promise<
  { ok: true; folders: QueuedTaskFolder[] } | { ok: false; code?: string; message?: string }
> {
  const folderCheck = resolveAllowedFoldersForAccount(
    params.core,
    params.accountId,
    params.requestedFolders
  );
  if (!folderCheck.ok) {
    return {
      ok: false,
      code: 'FORBIDDEN_OUT_OF_ROOT',
      message: `Folder is outside pre-attached workspace roots: ${folderCheck.rejectedPath}`,
    };
  }

  const assessment = assessRemotePromptRisk(params.prompt);
  if (!assessment.risky) {
    return { ok: true, folders: folderCheck.folders };
  }
  if (!params.confirmRemoteCommand) {
    return {
      ok: false,
      code: 'DESKTOP_CONFIRMATION_REQUIRED',
      message: `Destructive or out-of-root remote command requires local desktop confirmation (${assessment.reasons.join(', ')}).`,
    };
  }
  const confirmed = await params.confirmRemoteCommand({
    deviceId: params.deviceId,
    accountId: params.accountId,
    prompt: params.prompt,
    reasons: assessment.reasons,
  });
  if (!confirmed) {
    return {
      ok: false,
      code: 'DESKTOP_CONFIRMATION_DECLINED',
      message: 'Local desktop user declined risky remote command.',
    };
  }
  return { ok: true, folders: folderCheck.folders };
}

function dispatchPromptAsync(core: AppCore, taskId: string, prompt: string): void {
  void core.sendPrompt(taskId, prompt).catch((err) => {
    core.logger.warn('remote', 'Remote sendPrompt failed', {
      taskId,
      error: getErrorMessage(err),
    });
  });
}

export async function executeRemoteRpcRequest(params: {
  core: AppCore;
  deviceId: string;
  req: RemoteRpcRequest;
  confirmRemoteCommand?: RemoteConfirmationHandler;
  respond: (ok: boolean, data?: unknown, errorCode?: string, errorMessage?: string) => Promise<void>;
}): Promise<void> {
  const { core, deviceId, req, confirmRemoteCommand, respond } = params;
  const payload = req.payload ?? {};

  if (!ALLOWED_REMOTE_ACTIONS.has(req.action)) {
    core.logger.warn('remote-security', 'Blocked forbidden remote RPC action', {
      deviceId,
      action: req.action,
    });
    await respond(
      false,
      undefined,
      'FORBIDDEN_REMOTE_ACTION',
      `Action "${req.action}" is prohibited over remote control.`
    );
    return;
  }

  try {
    switch (req.action) {
      case 'ping':
        await respond(true, { pongAt: Date.now() });
        return;
      case 'get_snapshot':
        await respond(true, buildSanitizedSnapshot(core));
        return;
      case 'get_models': {
        const accountId = String(payload.accountId ?? '');
        const models = await core.getAccountModels(accountId);
        await respond(true, { models });
        return;
      }
      case 'list_tasks': {
        const accountId = String(payload.accountId ?? '');
        await respond(true, { tasks: core.tasks.listByAccount(accountId) });
        return;
      }
      case 'list_messages': {
        const taskId = String(payload.taskId ?? '');
        const messages = core.listMessages(taskId).map((m) => ({
          ...m,
          content: redactSecrets(m.content),
        }));
        await respond(true, { messages });
        return;
      }
      case 'list_queue': {
        const accountId = String(payload.accountId ?? '');
        await respond(true, { items: core.taskQueue.listByAccount(accountId) });
        return;
      }
      case 'enqueue_task': {
        const accountId = String(payload.accountId ?? '');
        const prompt = String(payload.prompt ?? '');
        const preflight = await verifyRemoteTaskPreflight({
          core,
          deviceId,
          accountId,
          prompt,
          requestedFolders: payload.folders,
          confirmRemoteCommand,
        });
        if (!preflight.ok) {
          await respond(false, undefined, preflight.code, preflight.message);
          return;
        }
        const item = core.taskQueue.enqueue({
          accountId,
          title: String(payload.title ?? (prompt.slice(0, 80) || 'Remote Queued Task')),
          prompt,
          model: String(payload.model ?? DEFAULT_MODEL_ID),
          effort: (payload.effort as EffortLevel) ?? 'medium',
          folders: preflight.folders,
        });
        await respond(true, { item });
        return;
      }
      case 'reorder_queue': {
        const accountId = String(payload.accountId ?? '');
        const orderedIds = Array.isArray(payload.orderedIds)
          ? payload.orderedIds.map(String)
          : [];
        const items = core.taskQueue.reorder(accountId, orderedIds);
        await respond(true, { items });
        return;
      }
      case 'remove_queued_task': {
        const accountId = String(payload.accountId ?? '');
        const queueItemId = String(payload.queueItemId ?? '');
        const items = core.taskQueue.remove(accountId, queueItemId);
        await respond(true, { items });
        return;
      }
      case 'stop_task': {
        await core.stopTask(String(payload.taskId ?? ''));
        await respond(true, { stopped: true });
        return;
      }
      case 'respond_approval': {
        if (payload.skipApproval === true || payload.autoApproveAll === true) {
          await respond(
            false,
            undefined,
            'FORBIDDEN_REMOTE_ACTION',
            'Remote approval skipping is prohibited.'
          );
          return;
        }
        const approvalId = String(payload.approvalId ?? '');
        const approved = Boolean(payload.approved);
        const editedCommand =
          typeof payload.editedCommand === 'string' ? payload.editedCommand : undefined;
        await core.respondToApproval(approvalId, approved, editedCommand);
        await respond(true, { acknowledged: true });
        return;
      }
      case 'get_diff': {
        const changeSet = await core.refreshTaskDiff(String(payload.taskId ?? ''));
        await respond(true, { changeSet });
        return;
      }
      case 'review_diff': {
        const changeSetId = String(payload.changeSetId ?? '');
        const decision = payload.decision as 'approved' | 'rejected' | 'changes_requested';
        const comment = typeof payload.comment === 'string' ? payload.comment : undefined;
        const changeSet = await core.reviewTaskDiff(changeSetId, decision, comment);
        await respond(true, { changeSet });
        return;
      }
      case 'send_prompt': {
        const taskId = typeof payload.taskId === 'string' ? payload.taskId : null;
        const prompt = String(payload.prompt ?? '');
        const targetTask = taskId ? core.tasks.getById(taskId) : null;
        const accountId = targetTask?.accountId ?? String(payload.accountId ?? '');

        const preflight = await verifyRemoteTaskPreflight({
          core,
          deviceId,
          accountId,
          prompt,
          requestedFolders: payload.folders,
          confirmRemoteCommand,
        });
        if (!preflight.ok) {
          await respond(false, undefined, preflight.code, preflight.message);
          return;
        }

        if (taskId) {
          if (!targetTask) {
            await respond(false, undefined, 'TASK_NOT_FOUND', `Task not found: ${taskId}`);
            return;
          }
          dispatchPromptAsync(core, taskId, prompt);
          await respond(true, { taskId });
          return;
        }
        const task = await core.createTask({
          accountId,
          title: prompt.slice(0, 80) || 'Remote Task',
          model: String(payload.model ?? DEFAULT_MODEL_ID),
          effort: (payload.effort as EffortLevel) ?? 'medium',
          folders: preflight.folders,
        });
        dispatchPromptAsync(core, task.id, prompt);
        await respond(true, { task });
        return;
      }
      case 'register_push_subscription': {
        const json = payload.subscription ? JSON.stringify(payload.subscription) : null;
        const updated = core.pairedDevices.savePushSubscription(deviceId, json);
        await respond(true, { saved: Boolean(updated.pushSubscriptionJson) });
        return;
      }
      default:
        await respond(
          false,
          undefined,
          'FORBIDDEN_REMOTE_ACTION',
          `Prohibited action: ${req.action}`
        );
    }
  } catch (err) {
    await respond(false, undefined, 'RPC_EXECUTION_ERROR', getErrorMessage(err));
  }
}
