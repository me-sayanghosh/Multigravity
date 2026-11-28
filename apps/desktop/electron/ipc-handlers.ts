import fs from 'node:fs';
import { dialog, type BrowserWindow, type IpcMain } from 'electron';
import QRCode from 'qrcode';
import {
  IPC_CHANNELS,
  type AppSettings,
  type CreateTaskInput,
  type EnqueueTaskInput,
  type TaskExportOptions,
} from '@multigravity/shared';
import type { AppCore } from './core/app-core.js';
import { writeDiagnosticBundleFile } from './core/diagnostics.js';
import { buildTaskExportBundle } from './core/task-exporter.js';
import { scanFolderStats } from './workspace/folder-scanner.js';
import { WorktreeApplyConflictError } from './workspace/worktree-apply.js';

/**
 * Wraps an async IPC handler so unhandled rejections are surfaced as structured
 * `{ error: string }` objects instead of disappearing silently into Electron's
 * unhandled-rejection machinery.  WorktreeApplyConflictError gets a human-friendly
 * prefix so the UI banner can distinguish it from generic errors.
 */
function safeHandle<T>(fn: () => T | Promise<T>): Promise<T | { error: string; code?: string }> {
  return Promise.resolve()
    .then(() => fn())
    .catch((err: unknown) => {
      if (err instanceof WorktreeApplyConflictError) {
        return {
          error: `Merge conflict: ${err.message}`,
          code: 'WORKTREE_CONFLICT',
        };
      }
      return {
        error: err instanceof Error ? err.message : String(err),
      };
    });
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
  ipc.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_e, patch: Partial<AppSettings>) =>
    core.updateSettings(patch)
  );
  ipc.handle(IPC_CHANNELS.ENGINE_HEALTH, () => core.checkEngineHealth());
  ipc.handle(IPC_CHANNELS.DIAGNOSTICS_EXPORT, async () => {
    const bundle = await core.generateDiagnosticBundle();
    const win = getMainWindow();
    const defaultName = `multigravity-diagnostics-${Date.now()}.json`;
    const res = win
      ? await dialog.showSaveDialog(win, { defaultPath: defaultName })
      : await dialog.showSaveDialog({ defaultPath: defaultName });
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
    core.pairedDevices.rename(deviceId, label)
  );
  ipc.handle(IPC_CHANNELS.REMOTE_REVOKE_DEVICE, (_e, deviceId: string) =>
    core.remoteBridge.revokeDevice(deviceId)
  );
  ipc.handle(IPC_CHANNELS.REMOTE_UPDATE_TTL, (_e, deviceId: string, sessionTtlMs: number) =>
    core.pairedDevices.updateSessionTtl(deviceId, sessionTtlMs)
  );
  ipc.handle(IPC_CHANNELS.REMOTE_STATUS, () => ({
    connected: core.remoteBridge.isConnected(),
    relayUrl: core.remoteBridge.getRelayUrl(),
    directEndpoint: core.remoteBridge.getDirectEndpoint(),
  }));
  ipc.handle(IPC_CHANNELS.REMOTE_CONNECT, async (_e, relayUrl: string) => {
    await core.remoteBridge.connect(relayUrl);
    core.updateSettings({ remoteRelayUrl: relayUrl });
    return {
      connected: core.remoteBridge.isConnected(),
      relayUrl: core.remoteBridge.getRelayUrl(),
      directEndpoint: core.remoteBridge.getDirectEndpoint(),
    };
  });
  ipc.handle(IPC_CHANNELS.REMOTE_DISCONNECT, async () => {
    await core.remoteBridge.stop();
    core.updateSettings({ remoteRelayUrl: null });
    return {
      connected: core.remoteBridge.isConnected(),
      relayUrl: core.remoteBridge.getRelayUrl(),
      directEndpoint: core.remoteBridge.getDirectEndpoint(),
    };
  });
  ipc.handle(IPC_CHANNELS.REMOTE_DIRECT_START, async (_e, bindHost: string, port?: number) => {
    await core.remoteBridge.startDirectTransport(bindHost, port);
    core.updateSettings({ remoteDirectHost: bindHost });
    return {
      connected: core.remoteBridge.isConnected(),
      relayUrl: core.remoteBridge.getRelayUrl(),
      directEndpoint: core.remoteBridge.getDirectEndpoint(),
    };
  });
  ipc.handle(IPC_CHANNELS.REMOTE_DIRECT_STOP, async () => {
    await core.remoteBridge.stopDirectTransport();
    core.updateSettings({ remoteDirectHost: null });
    return {
      connected: core.remoteBridge.isConnected(),
      relayUrl: core.remoteBridge.getRelayUrl(),
      directEndpoint: core.remoteBridge.getDirectEndpoint(),
    };
  });
  ipc.handle(IPC_CHANNELS.ACCOUNTS_LIST, () => core.accounts.list());
  ipc.handle(IPC_CHANNELS.ACCOUNTS_ADD, (_e, label: string) =>
    safeHandle(() => core.addAccount(label))
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_RENAME, (_e, accountId: string, label: string) =>
    safeHandle(() => core.renameAccount(accountId, label))
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_REMOVE, (_e, accountId: string) =>
    safeHandle(() => core.removeAccount(accountId))
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_REAUTH, (_e, accountId: string) =>
    safeHandle(() => core.reauthAccount(accountId))
  );
  ipc.handle(IPC_CHANNELS.ACCOUNTS_MODELS, (_e, accountId: string) =>
    core.getAccountModels(accountId)
  );
  ipc.handle(IPC_CHANNELS.TASKS_LIST, (_e, accountId?: string) =>
    accountId ? core.tasks.listByAccount(accountId) : core.tasks.listAll()
  );
  ipc.handle(IPC_CHANNELS.TASKS_CREATE, (_e, input: CreateTaskInput) =>
    safeHandle(() => core.createTask(input))
  );
  ipc.handle(IPC_CHANNELS.TASKS_SEND_PROMPT, (_e, taskId: string, prompt: string) =>
    safeHandle(() => core.sendPrompt(taskId, prompt).then(() => ({ ok: true as const })))
  );
  ipc.handle(IPC_CHANNELS.TASKS_STOP, (_e, taskId: string) =>
    safeHandle(() => core.stopTask(taskId).then(() => ({ ok: true as const })))
  );
  ipc.handle(IPC_CHANNELS.TASKS_EXPORT, async (_e, taskId: string, options: TaskExportOptions) => {
    const built = buildTaskExportBundle(core, taskId, options);
    const win = getMainWindow();
    const res = win
      ? await dialog.showSaveDialog(win, { defaultPath: built.suggestedFilename })
      : await dialog.showSaveDialog({ defaultPath: built.suggestedFilename });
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
    safeHandle(() => core.taskQueue.enqueue(input))
  );
  ipc.handle(IPC_CHANNELS.QUEUE_REORDER, (_e, accountId: string, orderedIds: string[]) =>
    core.taskQueue.reorder(accountId, orderedIds)
  );
  ipc.handle(IPC_CHANNELS.QUEUE_REMOVE, (_e, accountId: string, itemId: string) =>
    core.taskQueue.remove(accountId, itemId)
  );
  ipc.handle(IPC_CHANNELS.MESSAGES_LIST, (_e, taskId: string) => core.listMessages(taskId));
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
      Promise.all(folders.map((f) => scanFolderStats(f.folderPath, f.ignorePatterns)))
  );
  ipc.handle(
    IPC_CHANNELS.APPROVAL_RESPOND,
    (_e, approvalId: string, approved: boolean, editedCommand?: string) =>
      safeHandle(() =>
        core
          .respondToApproval(approvalId, approved, editedCommand)
          .then(() => ({ ok: true as const }))
      )
  );
  ipc.handle(IPC_CHANNELS.DIFF_GET, (_e, taskId: string) =>
    safeHandle(() => core.refreshTaskDiff(taskId))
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
    ) => safeHandle(() => core.reviewTaskDiff(changeSetId, decision, comment))
  );
  ipc.handle(IPC_CHANNELS.EDITOR_LIST_FILES, (_e, taskId: string) =>
    safeHandle(() => core.listTaskEditorFiles(taskId))
  );
  ipc.handle(
    IPC_CHANNELS.EDITOR_READ_FILE,
    (_e, taskId: string, rootFolderPath: string, relativePath: string) =>
      safeHandle(() => core.readTaskEditorFile(taskId, rootFolderPath, relativePath))
  );
  ipc.handle(
    IPC_CHANNELS.EDITOR_WRITE_FILE,
    (_e, taskId: string, rootFolderPath: string, relativePath: string, content: string) =>
      // WorktreeApplyConflictError is caught by safeHandle and surfaced as { error, code }
      safeHandle(() => core.writeTaskEditorFile(taskId, rootFolderPath, relativePath, content))
  );
  ipc.handle(IPC_CHANNELS.PRESETS_LIST, () => core.presets.list());
  ipc.handle(
    IPC_CHANNELS.PRESETS_SAVE,
    (
      _e,
      input: {
        id?: string;
        name: string;
        slots: Array<{
          accountId: string;
          title?: string;
          model: string;
          effort: 'low' | 'medium' | 'high' | 'xhigh' | 'fixed';
          folders: Array<{
            folderPath: string;
            mode: 'editable' | 'read_only';
            ignorePatterns?: string[];
          }>;
        }>;
      }
    ) => core.presets.save(input)
  );
  ipc.handle(IPC_CHANNELS.PRESETS_LAUNCH, (_e, presetId: string) =>
    safeHandle(() => core.launchWorkspacePreset(presetId))
  );
  ipc.handle(IPC_CHANNELS.PRESETS_DELETE, (_e, presetId: string) => {
    core.presets.delete(presetId);
    return { ok: true as const };
  });
  ipc.handle(IPC_CHANNELS.FOLDERS_PICK, async () => {
    if (process.env['MG_E2E_MOCK'] === '1' && process.env['MG_E2E_PICKED_FOLDER']) {
      return [process.env['MG_E2E_PICKED_FOLDER']];
    }
    const win = getMainWindow();
    const res = win
      ? await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections'] })
      : await dialog.showOpenDialog({ properties: ['openDirectory', 'multiSelections'] });
    return res.canceled ? [] : res.filePaths;
  });

  return unsubscribeBus;
}
