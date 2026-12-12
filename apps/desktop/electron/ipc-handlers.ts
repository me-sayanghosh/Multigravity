import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dialog, shell, type BrowserWindow, type IpcMain } from 'electron';
import QRCode from 'qrcode';
import {
  IPC_CHANNELS,
  inferAttachmentKindAndMime,
  isAccountAuthMethod,
  isLocalPermissionMode,
  type AddAccountOptions,
  type AppSettings,
  type AutomationInput,
  type CreateTaskInput,
  type EffortLevel,
  type EnqueueTaskInput,
  type LocalPermissionMode,
  type PromptAttachment,
  type SaveWorkspacePresetInput,
  type TaskExportOptions,
  type WorkspaceRootMode,
} from '@multigravity/shared';
import type { AppCore } from './core/app-core.js';
import { writeDiagnosticBundleFile } from './core/diagnostics.js';
import { buildTaskExportBundle } from './core/task-exporter.js';
import { listFoldersSuggestions } from './workspace/editor-files.js';
import { scanFolderStats } from './workspace/folder-scanner.js';
import { WorktreeApplyConflictError } from './workspace/worktree-apply.js';

const VALID_REVIEW_DECISIONS = new Set(['approved', 'rejected', 'changes_requested']);
const VALID_WORKSPACE_MODES = new Set<WorkspaceRootMode>(['editable', 'read_only']);
const VALID_EFFORT_LEVELS = new Set<EffortLevel>(['low', 'medium', 'high', 'xhigh', 'fixed']);
const ALLOWED_EXTERNAL_HOSTS = new Set([
  'one.google.com',
  'antigravity.google',
  'ai.google.dev',
  'gemini.google.com',
  'support.google.com',
]);

export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' && ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function buildPickedFileAttachment(filePath: string): PromptAttachment {
  const resolved = path.resolve(filePath);
  const name = path.basename(resolved);
  let size = 0;
  try {
    size = fs.statSync(resolved).size;
  } catch {
    size = 0;
  }
  const { kind, mimeType } = inferAttachmentKindAndMime(name);
  return {
    id: randomUUID(),
    name,
    filePath: resolved,
    mimeType,
    size,
    kind,
  };
}

function getRemoteStatusPayload(core: AppCore) {
  return {
    connected: core.remoteBridge.isConnected(),
    relayUrl: core.remoteBridge.getRelayUrl(),
    directEndpoint: core.remoteBridge.getDirectEndpoint(),
  };
}

function showSaveDialogWithWindow(
  getMainWindow: () => BrowserWindow | null,
  options: Electron.SaveDialogOptions
) {
  const win = getMainWindow();
  return win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options);
}

function showOpenDialogWithWindow(
  getMainWindow: () => BrowserWindow | null,
  options: Electron.OpenDialogOptions
) {
  const win = getMainWindow();
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options);
}

function assertNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid IPC argument: ${label} must be a non-empty string.`);
  }
  return value;
}

function assertPositiveNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid IPC argument: ${label} must be a positive number.`);
  }
  return value;
}

/**
 * Runs an IPC handler with structured logging while preserving Electron's
 * rejection contract so renderer `try { await bridge.* } catch` callers
 * receive real rejected `Error`s (instead of resolved `{ error }` objects).
 */
async function withIpcErrorLogging<T>(
  core: AppCore,
  channel: string,
  fn: () => T | Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err: unknown) {
    const message =
      err instanceof WorktreeApplyConflictError
        ? `Merge conflict: ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
    core.logger.error('ipc', `IPC handler failed: ${channel}`, { error: message });
    throw err instanceof WorktreeApplyConflictError
      ? new Error(message)
      : err instanceof Error
        ? err
        : new Error(message);
  }
}

export function registerAppIpcHandlers(
  ipc: IpcMain,
  core: AppCore,
  getMainWindow: () => BrowserWindow | null
): () => void {
  const unsubscribeBus = core.bus.subscribe((event) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.APP_EVENT, event);
    }
  });

  ipc.handle(IPC_CHANNELS.PING, async () => ({
    ok: true as const,
    timestamp: Date.now(),
  }));

  ipc.handle(IPC_CHANNELS.APP_BOOT_STATE, () => core.getBootState());
  ipc.handle(IPC_CHANNELS.SETTINGS_GET, () => core.getSettings());
  ipc.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_e, patch: Partial<AppSettings>) => {
    if (patch.permissionMode !== undefined && !isLocalPermissionMode(patch.permissionMode)) {
      throw new Error(`Invalid permission mode: ${String(patch.permissionMode)}`);
    }
    return core.updateSettings(patch);
  });
  ipc.handle(IPC_CHANNELS.ENGINE_HEALTH, () => core.checkEngineHealth());
  ipc.handle(IPC_CHANNELS.DIAGNOSTICS_EXPORT, async () => {
    const bundle = await core.generateDiagnosticBundle();
    const res = await showSaveDialogWithWindow(getMainWindow, {
      defaultPath: `multigravity-diagnostics-${Date.now()}.json`,
    });
    if (res.canceled || !res.filePath) {
      return { savedPath: null, bundle };
    }
    writeDiagnosticBundleFile(res.filePath, bundle);
    return { savedPath: res.filePath, bundle };
  });
  ipc.handle(IPC_CHANNELS.UPDATER_STATUS, () => core.updater.getState());
  ipc.handle(IPC_CHANNELS.UPDATER_CHECK, () => core.updater.checkForUpdates());
  ipc.handle(IPC_CHANNELS.UPDATER_DOWNLOAD, () =>
    core.updater.downloadUpdate().then(() => ({ ok: true as const }))
  );
  ipc.handle(IPC_CHANNELS.UPDATER_INSTALL, () => {
    core.updater.quitAndInstall();
    return { ok: true as const };
  });
  ipc.handle(IPC_CHANNELS.REMOTE_LIST_DEVICES, () => core.pairedDevices.listAll());
  ipc.handle(
    IPC_CHANNELS.REMOTE_PAIR_CREATE,
    async (_e, options?: { relayUrl?: string; pwaBaseUrl?: string }) => {
      const ticket = await core.remoteBridge.createPairingSession(options);
      const qrDataUrl = await QRCode.toDataURL(ticket.pairingUrl, {
        width: 220,
        margin: 2,
      });
      return {
        pairingUrl: ticket.pairingUrl,
        qrDataUrl,
        expiresAt: ticket.expiresAt,
        roomId: ticket.roomId,
        relayUrl: ticket.relayUrl,
      };
    }
  );
  ipc.handle(IPC_CHANNELS.REMOTE_RENAME_DEVICE, (_e, deviceId: string, label: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.REMOTE_RENAME_DEVICE, () =>
      core.pairedDevices.rename(
        assertNonEmptyString(deviceId, 'deviceId'),
        assertNonEmptyString(label, 'label')
      )
    )
  );
  ipc.handle(IPC_CHANNELS.REMOTE_REVOKE_DEVICE, (_e, deviceId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.REMOTE_REVOKE_DEVICE, () =>
      core.remoteBridge.revokeDevice(assertNonEmptyString(deviceId, 'deviceId'))
    )
  );
  ipc.handle(IPC_CHANNELS.REMOTE_UPDATE_TTL, (_e, deviceId: string, sessionTtlMs: number) =>
    withIpcErrorLogging(core, IPC_CHANNELS.REMOTE_UPDATE_TTL, () =>
      core.pairedDevices.updateSessionTtl(
        assertNonEmptyString(deviceId, 'deviceId'),
        assertPositiveNumber(sessionTtlMs, 'sessionTtlMs')
      )
    )
  );
  ipc.handle(IPC_CHANNELS.REMOTE_STATUS, () => getRemoteStatusPayload(core));
  ipc.handle(IPC_CHANNELS.REMOTE_CONNECT, async (_e, relayUrl: string) => {
    await core.remoteBridge.connect(relayUrl);
    core.updateSettings({ remoteRelayUrl: relayUrl });
    return getRemoteStatusPayload(core);
  });
  ipc.handle(IPC_CHANNELS.REMOTE_DISCONNECT, async () => {
    await core.remoteBridge.stop();
    core.updateSettings({ remoteRelayUrl: null });
    return getRemoteStatusPayload(core);
  });
  ipc.handle(IPC_CHANNELS.REMOTE_DIRECT_START, async (_e, bindHost: string, port?: number) => {
    await core.remoteBridge.startDirectTransport(bindHost, port);
    core.updateSettings({ remoteDirectHost: bindHost });
    return getRemoteStatusPayload(core);
  });
  ipc.handle(IPC_CHANNELS.REMOTE_DIRECT_STOP, async () => {
    await core.remoteBridge.stopDirectTransport();
    core.updateSettings({ remoteDirectHost: null });
    return getRemoteStatusPayload(core);
  });
  ipc.handle(IPC_CHANNELS.ACCOUNTS_LIST, () => core.accounts.list());
  ipc.handle(IPC_CHANNELS.ACCOUNTS_ADD, (_e, label?: string, options?: AddAccountOptions) =>
    withIpcErrorLogging(core, IPC_CHANNELS.ACCOUNTS_ADD, () => {
      if (options?.authMethod !== undefined && !isAccountAuthMethod(options.authMethod)) {
        throw new Error(`Invalid account auth method: ${String(options.authMethod)}`);
      }
      const validatedLabel =
        label === undefined || label === null ? undefined : assertNonEmptyString(label, 'label');
      return core.addAccount(validatedLabel, options);
    })
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_CANCEL_AUTH, () =>
    withIpcErrorLogging(core, IPC_CHANNELS.ACCOUNTS_CANCEL_AUTH, () => core.cancelAccountAuth())
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_RENAME, (_e, accountId: string, label: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.ACCOUNTS_RENAME, () =>
      core.renameAccount(
        assertNonEmptyString(accountId, 'accountId'),
        assertNonEmptyString(label, 'label')
      )
    )
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_REMOVE, (_e, accountId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.ACCOUNTS_REMOVE, () =>
      core.removeAccount(assertNonEmptyString(accountId, 'accountId'))
    )
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_REAUTH, (_e, accountId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.ACCOUNTS_REAUTH, () =>
      core.reauthAccount(assertNonEmptyString(accountId, 'accountId'))
    )
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_MODELS, (_e, accountId: string) =>
    core.getAccountModels(accountId)
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_REFRESH_MODELS, (_e, accountId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.ACCOUNTS_REFRESH_MODELS, () =>
      core.refreshAccountModels(assertNonEmptyString(accountId, 'accountId'))
    )
  );
  ipc.handle(IPC_CHANNELS.TASKS_LIST, (_e, accountId?: string) =>
    accountId ? core.tasks.listByAccount(accountId) : core.tasks.listAll()
  );
  ipc.handle(IPC_CHANNELS.TASKS_CREATE, (_e, input: CreateTaskInput) =>
    withIpcErrorLogging(core, IPC_CHANNELS.TASKS_CREATE, () => {
      if (input.projectFolder !== undefined && input.projectFolder !== null) {
        assertNonEmptyString(input.projectFolder, 'projectFolder');
      }
      if (input.permissionMode !== undefined && !isLocalPermissionMode(input.permissionMode)) {
        throw new Error(`Invalid permission mode: ${String(input.permissionMode)}`);
      }
      return core.createTask({
        ...input,
        accountId: assertNonEmptyString(input.accountId, 'accountId'),
        title: assertNonEmptyString(input.title, 'title'),
      });
    })
  );
  ipc.handle(
    IPC_CHANNELS.TASKS_SEND_PROMPT,
    (_e, taskId: string, prompt: string, attachments?: PromptAttachment[]) =>
      withIpcErrorLogging(core, IPC_CHANNELS.TASKS_SEND_PROMPT, async () => {
        await core.sendPrompt(
          assertNonEmptyString(taskId, 'taskId'),
          assertNonEmptyString(prompt, 'prompt'),
          Array.isArray(attachments) ? attachments : []
        );
        return { ok: true as const };
      })
  );
  ipc.handle(
    IPC_CHANNELS.TASKS_UPDATE_CONFIG,
    (_e, taskId: string, model: string, effort: EffortLevel) =>
      withIpcErrorLogging(core, IPC_CHANNELS.TASKS_UPDATE_CONFIG, async () => {
        if (!VALID_EFFORT_LEVELS.has(effort)) {
          throw new Error(`Invalid effort level: ${String(effort)}`);
        }
        return core.updateTaskModelAndEffort(
          assertNonEmptyString(taskId, 'taskId'),
          assertNonEmptyString(model, 'model'),
          effort
        );
      })
  );
  ipc.handle(
    IPC_CHANNELS.TASKS_UPDATE_PERMISSION,
    (_e, taskId: string, permissionMode: LocalPermissionMode) =>
      withIpcErrorLogging(core, IPC_CHANNELS.TASKS_UPDATE_PERMISSION, async () => {
        if (!isLocalPermissionMode(permissionMode)) {
          throw new Error(`Invalid permission mode: ${String(permissionMode)}`);
        }
        return core.updateTaskPermissionMode(
          assertNonEmptyString(taskId, 'taskId'),
          permissionMode
        );
      })
  );
  ipc.handle(IPC_CHANNELS.TASKS_STOP, (_e, taskId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.TASKS_STOP, async () => {
      await core.stopTask(assertNonEmptyString(taskId, 'taskId'));
      return { ok: true as const };
    })
  );
  ipc.handle(IPC_CHANNELS.TASKS_RENAME, (_e, taskId: string, title: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.TASKS_RENAME, () =>
      core.renameTask(assertNonEmptyString(taskId, 'taskId'), String(title ?? ''))
    )
  );
  ipc.handle(IPC_CHANNELS.TASKS_SET_PINNED, (_e, taskId: string, pinned: boolean) =>
    withIpcErrorLogging(core, IPC_CHANNELS.TASKS_SET_PINNED, () =>
      core.setTaskPinned(assertNonEmptyString(taskId, 'taskId'), Boolean(pinned))
    )
  );
  ipc.handle(IPC_CHANNELS.TASKS_SET_ARCHIVED, (_e, taskId: string, archived: boolean) =>
    withIpcErrorLogging(core, IPC_CHANNELS.TASKS_SET_ARCHIVED, () =>
      core.setTaskArchived(assertNonEmptyString(taskId, 'taskId'), Boolean(archived))
    )
  );
  ipc.handle(IPC_CHANNELS.TASKS_DELETE, (_e, taskId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.TASKS_DELETE, () =>
      core.deleteTask(assertNonEmptyString(taskId, 'taskId'))
    )
  );
  ipc.handle(IPC_CHANNELS.TASKS_EXPORT, async (_e, taskId: string, options: TaskExportOptions) => {
    const built = buildTaskExportBundle(core, taskId, options);
    const res = await showSaveDialogWithWindow(getMainWindow, {
      defaultPath: built.suggestedFilename,
    });
    if (res.canceled || !res.filePath) {
      return { savedPath: null, format: built.format, content: built.content };
    }
    fs.writeFileSync(res.filePath, built.content, 'utf8');
    return { savedPath: res.filePath, format: built.format, content: built.content };
  });
  ipc.handle(IPC_CHANNELS.QUEUE_LIST, (_e, accountId: string) =>
    core.taskQueue.listByAccount(accountId)
  );
  ipc.handle(IPC_CHANNELS.QUEUE_ENQUEUE, (_e, input: EnqueueTaskInput) =>
    withIpcErrorLogging(core, IPC_CHANNELS.QUEUE_ENQUEUE, () => {
      if (input.projectFolder !== undefined && input.projectFolder !== null) {
        assertNonEmptyString(input.projectFolder, 'projectFolder');
      }
      return core.taskQueue.enqueue({
        ...input,
        accountId: assertNonEmptyString(input.accountId, 'accountId'),
        prompt: assertNonEmptyString(input.prompt, 'prompt'),
      });
    })
  );
  ipc.handle(IPC_CHANNELS.QUEUE_REORDER, (_e, accountId: string, orderedIds: string[]) =>
    core.taskQueue.reorder(accountId, orderedIds)
  );
  ipc.handle(IPC_CHANNELS.QUEUE_REMOVE, (_e, accountId: string, itemId: string) =>
    core.taskQueue.remove(accountId, itemId)
  );
  ipc.handle(IPC_CHANNELS.MESSAGES_LIST, (_e, taskId: string) => core.listMessages(taskId));
  ipc.handle(IPC_CHANNELS.FOLDERS_LIST_BY_ACCOUNT, (_e, accountId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.FOLDERS_LIST_BY_ACCOUNT, () =>
      core.listAccountFolders(assertNonEmptyString(accountId, 'accountId'))
    )
  );
  ipc.handle(
    IPC_CHANNELS.FOLDERS_CONNECT_ACCOUNT,
    (_e, accountId: string, folderPath: string, defaultMode?: WorkspaceRootMode) =>
      withIpcErrorLogging(core, IPC_CHANNELS.FOLDERS_CONNECT_ACCOUNT, () => {
        if (defaultMode !== undefined && !VALID_WORKSPACE_MODES.has(defaultMode)) {
          throw new Error(`Invalid workspace folder mode: ${String(defaultMode)}`);
        }
        return core.connectAccountFolder(
          assertNonEmptyString(accountId, 'accountId'),
          assertNonEmptyString(folderPath, 'folderPath'),
          defaultMode
        );
      })
  );
  ipc.handle(IPC_CHANNELS.FOLDERS_DISCONNECT_ACCOUNT, (_e, accountId: string, folderPath: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.FOLDERS_DISCONNECT_ACCOUNT, () => {
      core.disconnectAccountFolder(
        assertNonEmptyString(accountId, 'accountId'),
        assertNonEmptyString(folderPath, 'folderPath')
      );
      return { ok: true as const };
    })
  );
  ipc.handle(IPC_CHANNELS.FOLDERS_LIST_BY_TASK, (_e, taskId: string) =>
    core.workspaceRoots.listByTask(taskId)
  );
  ipc.handle(
    IPC_CHANNELS.FOLDERS_UPDATE_IGNORE,
    (_e, taskId: string, folderPath: string, ignorePatterns: string[]) =>
      core.workspaceRoots.updateIgnorePatterns(taskId, folderPath, ignorePatterns)
  );
  ipc.handle(
    IPC_CHANNELS.FOLDERS_SCAN,
    (_e, folders: Array<{ folderPath: string; ignorePatterns?: string[] }>) =>
      Promise.all(
        folders.map((f) =>
          scanFolderStats(f.folderPath, f.ignorePatterns).catch(() => ({
            folderPath: f.folderPath,
            fileCount: 0,
            totalBytes: 0,
            truncated: false,
            exceedsWarningThreshold: false,
          }))
        )
      )
  );
  ipc.handle(
    IPC_CHANNELS.APPROVAL_RESPOND,
    (_e, approvalId: string, approved: boolean, editedCommand?: string) =>
      withIpcErrorLogging(core, IPC_CHANNELS.APPROVAL_RESPOND, async () => {
        await core.respondToApproval(
          assertNonEmptyString(approvalId, 'approvalId'),
          Boolean(approved),
          editedCommand
        );
        return { ok: true as const };
      })
  );
  ipc.handle(IPC_CHANNELS.DIFF_GET, (_e, taskId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.DIFF_GET, () =>
      core.refreshTaskDiff(assertNonEmptyString(taskId, 'taskId'))
    )
  );
  ipc.handle(IPC_CHANNELS.USAGE_GET_TASK, (_e, taskId: string) =>
    core.tokenMeter.getTaskSnapshot(taskId)
  );
  ipc.handle(IPC_CHANNELS.USAGE_GET_ACCOUNT, (_e, accountId: string) =>
    core.tokenMeter.getAccountSummary(accountId)
  );
  ipc.handle(
    IPC_CHANNELS.DIFF_REVIEW,
    (
      _e,
      changeSetId: string,
      decision: 'approved' | 'rejected' | 'changes_requested',
      comment?: string
    ) =>
      withIpcErrorLogging(core, IPC_CHANNELS.DIFF_REVIEW, () => {
        if (!VALID_REVIEW_DECISIONS.has(decision)) {
          throw new Error(`Invalid diff review decision: ${String(decision)}`);
        }
        return core.reviewTaskDiff(
          assertNonEmptyString(changeSetId, 'changeSetId'),
          decision,
          comment
        );
      })
  );
  ipc.handle(IPC_CHANNELS.EDITOR_LIST_FILES, (_e, taskId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.EDITOR_LIST_FILES, () =>
      core.listTaskEditorFiles(assertNonEmptyString(taskId, 'taskId'))
    )
  );
  ipc.handle(
    IPC_CHANNELS.EDITOR_READ_FILE,
    (_e, taskId: string, rootFolderPath: string, relativePath: string) =>
      withIpcErrorLogging(core, IPC_CHANNELS.EDITOR_READ_FILE, () =>
        core.readTaskEditorFile(
          assertNonEmptyString(taskId, 'taskId'),
          assertNonEmptyString(rootFolderPath, 'rootFolderPath'),
          assertNonEmptyString(relativePath, 'relativePath')
        )
      )
  );
  ipc.handle(
    IPC_CHANNELS.EDITOR_WRITE_FILE,
    (_e, taskId: string, rootFolderPath: string, relativePath: string, content: string) =>
      withIpcErrorLogging(core, IPC_CHANNELS.EDITOR_WRITE_FILE, () =>
        core.writeTaskEditorFile(
          assertNonEmptyString(taskId, 'taskId'),
          assertNonEmptyString(rootFolderPath, 'rootFolderPath'),
          assertNonEmptyString(relativePath, 'relativePath'),
          typeof content === 'string' ? content : ''
        )
      )
  );
  ipc.handle(IPC_CHANNELS.PLUGINS_LIST, () => core.listPlugins());
  ipc.handle(IPC_CHANNELS.PLUGINS_INSTALL, (_e, target: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.PLUGINS_INSTALL, () =>
      core.installPlugin(assertNonEmptyString(target, 'target'))
    )
  );
  ipc.handle(IPC_CHANNELS.PLUGINS_SET_ENABLED, (_e, name: string, enabled: boolean) =>
    withIpcErrorLogging(core, IPC_CHANNELS.PLUGINS_SET_ENABLED, () =>
      core.setPluginEnabled(assertNonEmptyString(name, 'name'), Boolean(enabled))
    )
  );
  ipc.handle(IPC_CHANNELS.PLUGINS_UNINSTALL, (_e, name: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.PLUGINS_UNINSTALL, () =>
      core.uninstallPlugin(assertNonEmptyString(name, 'name'))
    )
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_IDENTITIES, () => core.listAccountIdentities());
  ipc.handle(IPC_CHANNELS.AUTOMATIONS_LIST, () => core.listAutomations());
  ipc.handle(IPC_CHANNELS.AUTOMATIONS_CREATE, (_e, input: AutomationInput) =>
    withIpcErrorLogging(core, IPC_CHANNELS.AUTOMATIONS_CREATE, () => core.createAutomation(input))
  );
  ipc.handle(IPC_CHANNELS.AUTOMATIONS_UPDATE, (_e, id: string, patch: Partial<AutomationInput>) =>
    withIpcErrorLogging(core, IPC_CHANNELS.AUTOMATIONS_UPDATE, () =>
      core.updateAutomation(assertNonEmptyString(id, 'id'), patch ?? {})
    )
  );
  ipc.handle(IPC_CHANNELS.AUTOMATIONS_DELETE, (_e, id: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.AUTOMATIONS_DELETE, () =>
      core.deleteAutomation(assertNonEmptyString(id, 'id'))
    )
  );
  ipc.handle(IPC_CHANNELS.AUTOMATIONS_RUN_NOW, (_e, id: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.AUTOMATIONS_RUN_NOW, () =>
      core.runAutomationNow(assertNonEmptyString(id, 'id'))
    )
  );
  ipc.handle(IPC_CHANNELS.PLUGINS_CATALOG, () => core.listMarketplacePlugins());
  ipc.handle(IPC_CHANNELS.PLUGINS_INSTALL_CATALOG, (_e, id: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.PLUGINS_INSTALL_CATALOG, () =>
      core.installMarketplacePlugin(assertNonEmptyString(id, 'id'))
    )
  );
  ipc.handle(IPC_CHANNELS.SKILLS_LIST, () => core.listSkills());
  ipc.handle(IPC_CHANNELS.SKILLS_INSTALL, (_e, link: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.SKILLS_INSTALL, () =>
      core.installSkillFromGithub(assertNonEmptyString(link, 'link'))
    )
  );
  ipc.handle(IPC_CHANNELS.SKILLS_REMOVE, (_e, name: string) => {
    core.removeSkill(assertNonEmptyString(name, 'name'));
    return { ok: true };
  });
  ipc.handle(IPC_CHANNELS.PRESETS_LIST, () => core.presets.list());
  ipc.handle(IPC_CHANNELS.PRESETS_SAVE, (_e, input: SaveWorkspacePresetInput) =>
    core.presets.save(input)
  );
  ipc.handle(IPC_CHANNELS.PRESETS_LAUNCH, (_e, presetId: string) =>
    withIpcErrorLogging(core, IPC_CHANNELS.PRESETS_LAUNCH, () =>
      core.launchWorkspacePreset(assertNonEmptyString(presetId, 'presetId'))
    )
  );
  ipc.handle(IPC_CHANNELS.PRESETS_DELETE, (_e, presetId: string) => {
    core.presets.delete(presetId);
    return { ok: true as const };
  });
  ipc.handle(IPC_CHANNELS.FILES_PICK, async () => {
    if (process.env['MG_E2E_MOCK'] === '1' && process.env['MG_E2E_PICKED_FILES']) {
      return process.env['MG_E2E_PICKED_FILES']
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .map(buildPickedFileAttachment);
    }
    const res = await showOpenDialogWithWindow(getMainWindow, {
      properties: ['openFile', 'multiSelections'],
    });
    return res.canceled ? [] : res.filePaths.map(buildPickedFileAttachment);
  });
  ipc.handle(IPC_CHANNELS.FOLDERS_LIST_FILES, (_e, folderPaths: string[]) =>
    listFoldersSuggestions(Array.isArray(folderPaths) ? folderPaths : [])
  );
  ipc.handle(IPC_CHANNELS.FOLDERS_PICK, async () => {
    if (process.env['MG_E2E_MOCK'] === '1' && process.env['MG_E2E_PICKED_FOLDER']) {
      return [process.env['MG_E2E_PICKED_FOLDER']];
    }
    const res = await showOpenDialogWithWindow(getMainWindow, {
      properties: ['openDirectory', 'multiSelections'],
    });
    return res.canceled ? [] : res.filePaths;
  });
  ipc.handle(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, async (_e, rawUrl: string) => {
    const url = assertNonEmptyString(rawUrl, 'url');
    if (!isAllowedExternalUrl(url)) {
      throw new Error(`Blocked untrusted external URL: ${url}`);
    }
    await shell.openExternal(url);
    return { ok: true };
  });
  ipc.handle(IPC_CHANNELS.SYSTEM_OPEN_NOTIFICATION_PREFS, async () => {
    if (process.platform === 'darwin') {
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.notifications');
      return { ok: true };
    }
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:notifications');
      return { ok: true };
    }
    return { ok: false };
  });

  return unsubscribeBus;
}
