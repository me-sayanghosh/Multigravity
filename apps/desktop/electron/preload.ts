import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import {
  IPC_CHANNELS,
  type AddAccountOptions,
  type AppEvent,
  type CreateTaskInput,
  type EffortLevel,
  type EnqueueTaskInput,
  type LocalPermissionMode,
  type MultiGravityBridge,
  type PromptAttachment,
} from '@multigravity/shared';

function createMultiGravityBridge(): MultiGravityBridge {
  return {
    ping: () => ipcRenderer.invoke(IPC_CHANNELS.PING),
    getBootState: () => ipcRenderer.invoke(IPC_CHANNELS.APP_BOOT_STATE),
    getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    updateSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),
    getEngineHealth: () => ipcRenderer.invoke(IPC_CHANNELS.ENGINE_HEALTH),
    exportDiagnosticBundle: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_EXPORT),
    getUpdateStatus: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_STATUS),
    checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_CHECK),
    downloadUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_DOWNLOAD),
    installUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_INSTALL),
    listAccounts: () => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_LIST),
    addAccount: (label?: string, options?: AddAccountOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_ADD, label, options),
    cancelAccountAuth: () => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_CANCEL_AUTH),
    renameAccount: (accountId: string, label: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_RENAME, accountId, label),
    removeAccount: (accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_REMOVE, accountId),
    reauthAccount: (accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_REAUTH, accountId),
    getAccountModels: (accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_MODELS, accountId),
    refreshAccountModels: (accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_REFRESH_MODELS, accountId),
    listTasks: (accountId?: string) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_LIST, accountId),
    createTask: (input: CreateTaskInput) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_CREATE, input),
    sendPrompt: (taskId: string, prompt: string, attachments?: PromptAttachment[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_SEND_PROMPT, taskId, prompt, attachments),
    updateTaskConfig: (taskId: string, model: string, effort: EffortLevel) =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_UPDATE_CONFIG, taskId, model, effort),
    updateTaskPermissionMode: (taskId: string, permissionMode: LocalPermissionMode) =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_UPDATE_PERMISSION, taskId, permissionMode),
    stopTask: (taskId: string) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_STOP, taskId),
    exportTaskHistory: (taskId, options) =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_EXPORT, taskId, options),
    listQueuedTasks: (accountId: string) => ipcRenderer.invoke(IPC_CHANNELS.QUEUE_LIST, accountId),
    enqueueTask: (input: EnqueueTaskInput) => ipcRenderer.invoke(IPC_CHANNELS.QUEUE_ENQUEUE, input),
    reorderQueuedTasks: (accountId: string, orderedIds: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.QUEUE_REORDER, accountId, orderedIds),
    removeQueuedTask: (accountId: string, itemId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.QUEUE_REMOVE, accountId, itemId),
    listMessages: (taskId: string) => ipcRenderer.invoke(IPC_CHANNELS.MESSAGES_LIST, taskId),
    pickFiles: () => ipcRenderer.invoke(IPC_CHANNELS.FILES_PICK),
    getPathForFile: (file: unknown) => {
      try {
        return webUtils.getPathForFile(file as File);
      } catch {
        return '';
      }
    },
    pickFolders: () => ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_PICK),
    listFolderFiles: (folderPaths: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_LIST_FILES, folderPaths),
    scanFolders: (folders) => ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_SCAN, folders),
    listTaskFolders: (taskId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_LIST_BY_TASK, taskId),
    listAccountFolders: (accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_LIST_BY_ACCOUNT, accountId),
    connectAccountFolder: (accountId: string, folderPath: string, defaultMode) =>
      ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_CONNECT_ACCOUNT, accountId, folderPath, defaultMode),
    disconnectAccountFolder: (accountId: string, folderPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_DISCONNECT_ACCOUNT, accountId, folderPath),
    updateTaskFolderIgnore: (taskId: string, folderPath: string, ignorePatterns: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_UPDATE_IGNORE, taskId, folderPath, ignorePatterns),
    respondToApproval: (approvalId: string, approved: boolean, editedCommand?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.APPROVAL_RESPOND, approvalId, approved, editedCommand),
    getTaskDiff: (taskId: string) => ipcRenderer.invoke(IPC_CHANNELS.DIFF_GET, taskId),
    getTaskUsage: (taskId: string) => ipcRenderer.invoke(IPC_CHANNELS.USAGE_GET_TASK, taskId),
    getAccountUsage: (accountId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.USAGE_GET_ACCOUNT, accountId),
    reviewTaskDiff: (changeSetId, decision, comment) =>
      ipcRenderer.invoke(IPC_CHANNELS.DIFF_REVIEW, changeSetId, decision, comment),
    listTaskEditorFiles: (taskId) => ipcRenderer.invoke(IPC_CHANNELS.EDITOR_LIST_FILES, taskId),
    readTaskEditorFile: (taskId, rootFolderPath, relativePath) =>
      ipcRenderer.invoke(IPC_CHANNELS.EDITOR_READ_FILE, taskId, rootFolderPath, relativePath),
    writeTaskEditorFile: (taskId, rootFolderPath, relativePath, content) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.EDITOR_WRITE_FILE,
        taskId,
        rootFolderPath,
        relativePath,
        content
      ),
    listPlugins: () => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_LIST),
    installPlugin: (target) => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_INSTALL, target),
    setPluginEnabled: (name, enabled) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_SET_ENABLED, name, enabled),
    uninstallPlugin: (name) => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_UNINSTALL, name),
    renameTask: (taskId, title) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_RENAME, taskId, title),
    setTaskPinned: (taskId, pinned) =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_SET_PINNED, taskId, pinned),
    setTaskArchived: (taskId, archived) =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_SET_ARCHIVED, taskId, archived),
    deleteTask: (taskId) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_DELETE, taskId),
    listAccountIdentities: () => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_IDENTITIES),
    listAutomations: () => ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_LIST),
    createAutomation: (input) => ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_CREATE, input),
    updateAutomation: (id, patch) => ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_UPDATE, id, patch),
    deleteAutomation: (id) => ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_DELETE, id),
    runAutomationNow: (id) => ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_RUN_NOW, id),
    listMarketplacePlugins: () => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_CATALOG),
    installMarketplacePlugin: (id) => ipcRenderer.invoke(IPC_CHANNELS.PLUGINS_INSTALL_CATALOG, id),
    listSkills: () => ipcRenderer.invoke(IPC_CHANNELS.SKILLS_LIST),
    installSkillFromGithub: (link) => ipcRenderer.invoke(IPC_CHANNELS.SKILLS_INSTALL, link),
    removeSkill: (name) => ipcRenderer.invoke(IPC_CHANNELS.SKILLS_REMOVE, name),
    listWorkspacePresets: () => ipcRenderer.invoke(IPC_CHANNELS.PRESETS_LIST),
    saveWorkspacePreset: (input) => ipcRenderer.invoke(IPC_CHANNELS.PRESETS_SAVE, input),
    launchWorkspacePreset: (presetId) => ipcRenderer.invoke(IPC_CHANNELS.PRESETS_LAUNCH, presetId),
    deleteWorkspacePreset: (presetId) => ipcRenderer.invoke(IPC_CHANNELS.PRESETS_DELETE, presetId),
    listPairedDevices: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_LIST_DEVICES),
    createPairingSession: (options) => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_PAIR_CREATE, options),
    renamePairedDevice: (deviceId, label) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_RENAME_DEVICE, deviceId, label),
    revokePairedDevice: (deviceId) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_REVOKE_DEVICE, deviceId),
    updatePairedDeviceTtl: (deviceId, sessionTtlMs) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_UPDATE_TTL, deviceId, sessionTtlMs),
    getRemoteStatus: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_STATUS),
    connectRemoteRelay: (relayUrl) => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_CONNECT, relayUrl),
    disconnectRemoteRelay: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_DISCONNECT),
    startDirectRemote: (bindHost, port) =>
      ipcRenderer.invoke(IPC_CHANNELS.REMOTE_DIRECT_START, bindHost, port),
    stopDirectRemote: () => ipcRenderer.invoke(IPC_CHANNELS.REMOTE_DIRECT_STOP),
    openExternalUrl: (url: string) => ipcRenderer.invoke(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, url),
    openNotificationPreferences: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_OPEN_NOTIFICATION_PREFS),
    onEvent: (listener: (event: AppEvent) => void) => {
      const handler = (_event: IpcRendererEvent, payload: AppEvent) => {
        listener(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.APP_EVENT, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.APP_EVENT, handler);
      };
    },
  };
}

contextBridge.exposeInMainWorld('multigravity', createMultiGravityBridge());
