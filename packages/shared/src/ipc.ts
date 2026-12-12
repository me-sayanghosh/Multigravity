import {
  DEFAULT_APPEARANCE_SETTINGS,
  DEFAULT_BROWSER_SETTINGS,
  DEFAULT_NETWORK_ACCESS_RULES,
  DEFAULT_TOOL_PERMISSIONS,
  DEFAULT_VOICE_SETTINGS,
  type Account,
  type AccountAuthMethod,
  type AccountProject,
  type AccountStatus,
  type AppearanceSettings,
  type BrowserSettings,
  type ChangeSet,
  type EffortLevel,
  type InterfaceLayout,
  type LocalPermissionMode,
  type Message,
  type NetworkAccessRulesConfig,
  type PairedDevice,
  type PromptAttachment,
  type QueuedMessageBehavior,
  type QueuedTaskFolder,
  type QueuedTaskItem,
  type SendMessageKey,
  type ShortcutOverridesMap,
  type Task,
  type ToolPermissionsConfig,
  type UsageRecord,
  type VoiceModeSettings,
  type WorkspaceFileSuggestion,
  type AccountIdentity,
  type InstalledPlugin,
  type MarketplacePlugin,
  type InstalledSkill,
  type PluginActionResult,
  type WorkspacePreset,
  type WorkspacePresetSlot,
  type WorkspaceRoot,
  type WorkspaceRootMode,
} from './entities.js';
import type { Automation, AutomationInput } from './automations.js';
import type { ModelDescriptor } from './models.js';

export const IPC_CHANNELS = {
  PING: 'mg:ping',
  APP_BOOT_STATE: 'mg:app:boot-state',
  ACCOUNTS_LIST: 'mg:accounts:list',
  ACCOUNTS_ADD: 'mg:accounts:add',
  ACCOUNTS_CANCEL_AUTH: 'mg:accounts:cancel-auth',
  ACCOUNTS_RENAME: 'mg:accounts:rename',
  ACCOUNTS_REMOVE: 'mg:accounts:remove',
  ACCOUNTS_REAUTH: 'mg:accounts:reauth',
  ACCOUNTS_MODELS: 'mg:accounts:models',
  ACCOUNTS_REFRESH_MODELS: 'mg:accounts:refresh-models',
  TASKS_LIST: 'mg:tasks:list',
  TASKS_CREATE: 'mg:tasks:create',
  TASKS_SEND_PROMPT: 'mg:tasks:send-prompt',
  TASKS_UPDATE_CONFIG: 'mg:tasks:update-config',
  TASKS_UPDATE_PERMISSION: 'mg:tasks:update-permission',
  TASKS_STOP: 'mg:tasks:stop',
  TASKS_RENAME: 'mg:tasks:rename',
  TASKS_SET_PINNED: 'mg:tasks:set-pinned',
  TASKS_SET_ARCHIVED: 'mg:tasks:set-archived',
  TASKS_DELETE: 'mg:tasks:delete',
  TASKS_EXPORT: 'mg:tasks:export',
  QUEUE_LIST: 'mg:queue:list',
  QUEUE_ENQUEUE: 'mg:queue:enqueue',
  QUEUE_REORDER: 'mg:queue:reorder',
  QUEUE_REMOVE: 'mg:queue:remove',
  MESSAGES_LIST: 'mg:messages:list',
  FILES_PICK: 'mg:files:pick',
  FOLDERS_PICK: 'mg:folders:pick',
  FOLDERS_LIST_FILES: 'mg:folders:list-files',
  FOLDERS_SCAN: 'mg:folders:scan',
  FOLDERS_LIST_BY_ACCOUNT: 'mg:folders:list-by-account',
  FOLDERS_CONNECT_ACCOUNT: 'mg:folders:connect-account',
  FOLDERS_DISCONNECT_ACCOUNT: 'mg:folders:disconnect-account',
  FOLDERS_LIST_BY_TASK: 'mg:folders:list-by-task',
  FOLDERS_UPDATE_IGNORE: 'mg:folders:update-ignore',
  APPROVAL_RESPOND: 'mg:approval:respond',
  DIFF_GET: 'mg:diff:get',
  DIFF_REVIEW: 'mg:diff:review',
  EDITOR_LIST_FILES: 'mg:editor:list-files',
  EDITOR_READ_FILE: 'mg:editor:read-file',
  EDITOR_WRITE_FILE: 'mg:editor:write-file',
  SKILLS_LIST: 'mg:skills:list',
  SKILLS_INSTALL: 'mg:skills:install',
  SKILLS_REMOVE: 'mg:skills:remove',
  PLUGINS_LIST: 'mg:plugins:list',
  PLUGINS_INSTALL: 'mg:plugins:install',
  PLUGINS_SET_ENABLED: 'mg:plugins:set-enabled',
  PLUGINS_UNINSTALL: 'mg:plugins:uninstall',
  PLUGINS_CATALOG: 'mg:plugins:catalog',
  ACCOUNTS_IDENTITIES: 'mg:accounts:identities',
  AUTOMATIONS_LIST: 'mg:automations:list',
  AUTOMATIONS_CREATE: 'mg:automations:create',
  AUTOMATIONS_UPDATE: 'mg:automations:update',
  AUTOMATIONS_DELETE: 'mg:automations:delete',
  AUTOMATIONS_RUN_NOW: 'mg:automations:run-now',
  PLUGINS_INSTALL_CATALOG: 'mg:plugins:install-catalog',
  PRESETS_LIST: 'mg:presets:list',
  PRESETS_SAVE: 'mg:presets:save',
  PRESETS_LAUNCH: 'mg:presets:launch',
  PRESETS_DELETE: 'mg:presets:delete',
  USAGE_GET_TASK: 'mg:usage:task',
  USAGE_GET_ACCOUNT: 'mg:usage:account',
  SETTINGS_GET: 'mg:settings:get',
  SETTINGS_UPDATE: 'mg:settings:update',
  ENGINE_HEALTH: 'mg:engine:health',
  DIAGNOSTICS_EXPORT: 'mg:diagnostics:export',
  UPDATER_STATUS: 'mg:updater:status',
  UPDATER_CHECK: 'mg:updater:check',
  UPDATER_DOWNLOAD: 'mg:updater:download',
  UPDATER_INSTALL: 'mg:updater:install',
  REMOTE_LIST_DEVICES: 'mg:remote:list-devices',
  REMOTE_PAIR_CREATE: 'mg:remote:create-pairing',
  REMOTE_RENAME_DEVICE: 'mg:remote:rename-device',
  REMOTE_REVOKE_DEVICE: 'mg:remote:revoke-device',
  REMOTE_UPDATE_TTL: 'mg:remote:update-ttl',
  REMOTE_STATUS: 'mg:remote:status',
  REMOTE_CONNECT: 'mg:remote:connect',
  REMOTE_DISCONNECT: 'mg:remote:disconnect',
  REMOTE_DIRECT_START: 'mg:remote:direct-start',
  REMOTE_DIRECT_STOP: 'mg:remote:direct-stop',
  SHELL_OPEN_EXTERNAL: 'mg:shell:open-external',
  SYSTEM_OPEN_NOTIFICATION_PREFS: 'mg:system:open-notification-prefs',
  APP_EVENT: 'mg:event',
} as const;

export interface RemotePairingPayload {
  pairingUrl: string;
  qrDataUrl: string;
  expiresAt: number;
  roomId: string;
  relayUrl: string;
}

export interface RemoteBridgeStatus {
  connected: boolean;
  relayUrl: string | null;
  directEndpoint?: string | null;
}

export interface WorkspaceEditorFileItem {
  id: string;
  rootFolderPath: string;
  relativePath: string;
  readOnly: boolean;
}

export interface TaskExportOptions {
  format: 'json' | 'markdown';
  includeDiff?: boolean;
  includeUsage?: boolean;
}

export interface TaskExportResult {
  savedPath: string | null;
  format: 'json' | 'markdown';
  content: string;
}

export type UpdateStatusKind =
  'idle' | 'checking' | 'available' | 'not_available' | 'downloading' | 'downloaded' | 'error';

export interface UpdateStatePayload {
  status: UpdateStatusKind;
  currentVersion: string;
  availableVersion?: string;
  progressPercent?: number;
  errorMessage?: string;
  checkedAt?: number;
}

export interface FolderUsageEntry {
  folderPath: string;
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface TokenMeterSnapshot {
  accountId: string;
  taskId: string;
  effort: EffortLevel;
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  taskTotalTokens: number;
  accountTotalTokens: number;
  folderBreakdown: FolderUsageEntry[];
}

export interface LinuxDiagnosticsInfo {
  checkedOnPlatform: string;
  applicable: boolean;
  dbusSessionAvailable: boolean;
  secretServiceAvailable: boolean;
  keyringProvider: 'gnome-keyring' | 'kwallet' | 'secret-tool' | 'none';
  warnings: string[];
}

export interface DiagnosticBundlePayload {
  generatedAt: string;
  appVersion: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  linuxEnvironment?: LinuxDiagnosticsInfo;
  engineHealth: Omit<EngineHealthStatus, 'binaryPath'> & { binaryDetected: boolean };
  dbStats: {
    accounts: number;
    tasks: number;
    workspaceRoots: number;
    messages: number;
    changeSets: number;
    usageRecords: number;
    pairedDevices: number;
  };
  recentLogs: string[];
}

export interface AppSettings {
  keepAwake: boolean;
  keepInMenuBar?: boolean;
  customAgyPath: string | null;
  trustedFolders: string[];
  remoteRelayUrl?: string | null;
  remoteDirectHost?: string | null;
  remoteControlEnabled?: boolean;
  deviceName?: string | null;
  permissionMode?: LocalPermissionMode;
  interfaceLayout?: InterfaceLayout;
  toolPermissions?: ToolPermissionsConfig;
  networkRules?: NetworkAccessRulesConfig;
  queuedMessageBehavior?: QueuedMessageBehavior;
  sendMessageKey?: SendMessageKey;
  voiceMode?: VoiceModeSettings;
  appearance?: AppearanceSettings;
  notificationsEnabled?: boolean;
  notificationSoundEnabled?: boolean;
  notificationVolume?: number;
  browser?: BrowserSettings;
  shortcuts?: ShortcutOverridesMap;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  keepAwake: false,
  keepInMenuBar: true,
  customAgyPath: null,
  trustedFolders: [],
  remoteRelayUrl: null,
  remoteDirectHost: null,
  remoteControlEnabled: false,
  deviceName: null,
  permissionMode: 'default',
  interfaceLayout: 'engineering',
  toolPermissions: { ...DEFAULT_TOOL_PERMISSIONS },
  networkRules: {
    ...DEFAULT_NETWORK_ACCESS_RULES,
    allowedDomains: [...DEFAULT_NETWORK_ACCESS_RULES.allowedDomains],
    deniedDomains: [...DEFAULT_NETWORK_ACCESS_RULES.deniedDomains],
  },
  queuedMessageBehavior: 'queue',
  sendMessageKey: 'enter',
  voiceMode: { ...DEFAULT_VOICE_SETTINGS },
  appearance: {
    ...DEFAULT_APPEARANCE_SETTINGS,
    lightTheme: { ...DEFAULT_APPEARANCE_SETTINGS.lightTheme },
    darkTheme: { ...DEFAULT_APPEARANCE_SETTINGS.darkTheme },
  },
  notificationsEnabled: true,
  notificationSoundEnabled: false,
  notificationVolume: 100,
  browser: { ...DEFAULT_BROWSER_SETTINGS },
  shortcuts: {},
};

export interface EngineHealthStatus {
  installed: boolean;
  binaryPath: string | null;
  version: string | null;
  pinnedVersion: string;
  supportedRange?: string;
  compatible: boolean;
  errorMessage?: string;
}

export interface CreateTaskInput {
  accountId: string;
  title: string;
  model: string;
  effort: EffortLevel;
  permissionMode?: LocalPermissionMode;
  projectFolder?: string | null;
  folders: Array<{
    folderPath: string;
    mode: WorkspaceRootMode;
    ignorePatterns?: string[];
  }>;
}

export interface EnqueueTaskInput {
  accountId: string;
  title: string;
  prompt: string;
  model: string;
  effort: EffortLevel;
  permissionMode?: LocalPermissionMode;
  projectFolder?: string | null;
  folders: QueuedTaskFolder[];
}

export interface ApprovalRequestPayload {
  id: string;
  accountId: string;
  taskId: string;
  title: string;
  kind: 'execute' | 'write' | 'delete' | 'outside_root' | 'other';
  riskLevel: 'medium' | 'high';
  commandOrPath: string;
  createdAt: number;
}

export type AppEvent =
  | { type: 'account:updated'; account: Account }
  | { type: 'account:status'; accountId: string; status: AccountStatus; timestamp: number }
  | { type: 'account:removed'; accountId: string }
  | { type: 'account:project-added'; accountId: string; project: AccountProject }
  | { type: 'account:project-removed'; accountId: string; folderPath: string }
  | { type: 'task:updated'; task: Task }
  | { type: 'task:removed'; accountId: string; taskId: string }
  | { type: 'message:added'; accountId: string; message: Message }
  | { type: 'messages:replaced'; accountId: string; taskId: string; messages: Message[] }
  | {
      type: 'message:delta';
      accountId: string;
      taskId: string;
      messageId: string;
      delta: string;
      /** Total length of the message content right after this delta (lets clients dedupe). */
      contentLength?: number;
      timestamp: number;
    }
  | { type: 'approval:requested'; approval: ApprovalRequestPayload }
  | {
      type: 'approval:resolved';
      approvalId: string;
      accountId: string;
      taskId: string;
      approved: boolean;
    }
  | { type: 'changeset:updated'; changeSet: ChangeSet }
  | { type: 'queue:updated'; accountId: string; items: QueuedTaskItem[] }
  | { type: 'usage:recorded'; usage: UsageRecord }
  | { type: 'settings:updated'; settings: AppSettings }
  | { type: 'engine:health'; engineHealth: EngineHealthStatus }
  | { type: 'ui:focus-task'; accountId: string; taskId: string }
  | { type: 'updater:status'; update: UpdateStatePayload }
  | {
      type: 'engine:error';
      accountId: string;
      taskId: string | null;
      code: string;
      message: string;
    };

export interface FolderScanResult {
  folderPath: string;
  fileCount: number;
  totalBytes: number;
  truncated: boolean;
  exceedsWarningThreshold: boolean;
  warningReason?: string;
}

export interface BootStatePayload {
  appName: string;
  version: string;
  engineHealth: EngineHealthStatus;
  accounts: Account[];
  accountProjects?: AccountProject[];
  tasks: Task[];
  pendingApprovals: ApprovalRequestPayload[];
  settings?: AppSettings;
}

export interface AddAccountOptions {
  authMethod?: AccountAuthMethod;
}

export interface SaveWorkspacePresetInput {
  id?: string;
  name: string;
  slots: WorkspacePresetSlot[];
}

export interface MultiGravityBridge {
  ping(): Promise<{ ok: true; timestamp: number }>;
  getBootState(): Promise<BootStatePayload>;
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  getEngineHealth(): Promise<EngineHealthStatus>;
  getTaskUsage(taskId: string): Promise<TokenMeterSnapshot>;
  getAccountUsage(accountId: string): Promise<{
    accountId: string;
    tokensIn: number;
    tokensOut: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    totalTokens: number;
  }>;
  exportDiagnosticBundle(): Promise<{ savedPath: string | null; bundle: DiagnosticBundlePayload }>;
  getUpdateStatus(): Promise<UpdateStatePayload>;
  checkForUpdates(): Promise<UpdateStatePayload>;
  downloadUpdate(): Promise<{ ok: true }>;
  installUpdate(): Promise<{ ok: true }>;
  listAccounts(): Promise<Account[]>;
  addAccount(label?: string, options?: AddAccountOptions): Promise<Account>;
  cancelAccountAuth?: () => Promise<{ ok: boolean }>;
  renameAccount(accountId: string, label: string): Promise<Account>;
  removeAccount(accountId: string): Promise<{ ok: true }>;
  reauthAccount(accountId: string): Promise<Account>;
  getAccountModels(accountId: string): Promise<ModelDescriptor[]>;
  refreshAccountModels(accountId: string): Promise<ModelDescriptor[]>;
  listTasks(accountId?: string): Promise<Task[]>;
  createTask(input: CreateTaskInput): Promise<Task>;
  sendPrompt(
    taskId: string,
    prompt: string,
    attachments?: PromptAttachment[]
  ): Promise<{ ok: true }>;
  updateTaskConfig(taskId: string, model: string, effort: EffortLevel): Promise<Task>;
  updateTaskPermissionMode(taskId: string, permissionMode: LocalPermissionMode): Promise<Task>;
  stopTask(taskId: string): Promise<{ ok: true }>;
  exportTaskHistory(taskId: string, options: TaskExportOptions): Promise<TaskExportResult>;
  listQueuedTasks(accountId: string): Promise<QueuedTaskItem[]>;
  enqueueTask(input: EnqueueTaskInput): Promise<QueuedTaskItem[]>;
  reorderQueuedTasks(accountId: string, orderedIds: string[]): Promise<QueuedTaskItem[]>;
  removeQueuedTask(accountId: string, itemId: string): Promise<QueuedTaskItem[]>;
  listMessages(taskId: string): Promise<Message[]>;
  pickFiles(): Promise<PromptAttachment[]>;
  getPathForFile?: (file: unknown) => string;
  pickFolders(): Promise<string[]>;
  listFolderFiles(folderPaths: string[]): Promise<WorkspaceFileSuggestion[]>;
  scanFolders(
    folders: Array<{ folderPath: string; ignorePatterns?: string[] }>
  ): Promise<FolderScanResult[]>;
  listTaskFolders(taskId: string): Promise<WorkspaceRoot[]>;
  listAccountFolders(accountId: string): Promise<AccountProject[]>;
  connectAccountFolder(
    accountId: string,
    folderPath: string,
    defaultMode?: WorkspaceRootMode
  ): Promise<AccountProject>;
  disconnectAccountFolder(accountId: string, folderPath: string): Promise<{ ok: true }>;
  updateTaskFolderIgnore(
    taskId: string,
    folderPath: string,
    ignorePatterns: string[]
  ): Promise<WorkspaceRoot[]>;
  respondToApproval(
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ): Promise<{ ok: true }>;
  getTaskDiff(taskId: string): Promise<ChangeSet | null>;
  reviewTaskDiff(
    changeSetId: string,
    decision: 'approved' | 'rejected' | 'changes_requested',
    comment?: string
  ): Promise<ChangeSet>;
  listTaskEditorFiles(taskId: string): Promise<WorkspaceEditorFileItem[]>;
  readTaskEditorFile(taskId: string, rootFolderPath: string, relativePath: string): Promise<string>;
  writeTaskEditorFile(
    taskId: string,
    rootFolderPath: string,
    relativePath: string,
    content: string
  ): Promise<ChangeSet | null>;
  listPlugins(): Promise<InstalledPlugin[]>;
  listMarketplacePlugins(): Promise<MarketplacePlugin[]>;
  renameTask(taskId: string, title: string): Promise<Task>;
  setTaskPinned(taskId: string, pinned: boolean): Promise<Task>;
  setTaskArchived(taskId: string, archived: boolean): Promise<Task>;
  deleteTask(taskId: string): Promise<void>;
  listAccountIdentities(): Promise<Record<string, AccountIdentity>>;
  listAutomations(): Promise<Automation[]>;
  createAutomation(input: AutomationInput): Promise<Automation>;
  updateAutomation(id: string, patch: Partial<AutomationInput>): Promise<Automation>;
  deleteAutomation(id: string): Promise<void>;
  runAutomationNow(id: string): Promise<{ taskId: string }>;
  installMarketplacePlugin(id: string): Promise<PluginActionResult>;
  installPlugin(target: string): Promise<PluginActionResult>;
  setPluginEnabled(name: string, enabled: boolean): Promise<PluginActionResult>;
  uninstallPlugin(name: string): Promise<PluginActionResult>;
  listSkills(): Promise<InstalledSkill[]>;
  installSkillFromGithub(link: string): Promise<InstalledSkill[]>;
  removeSkill(name: string): Promise<{ ok: true }>;
  listWorkspacePresets(): Promise<WorkspacePreset[]>;
  saveWorkspacePreset(input: SaveWorkspacePresetInput): Promise<WorkspacePreset>;
  launchWorkspacePreset(presetId: string): Promise<Task[]>;
  deleteWorkspacePreset(presetId: string): Promise<{ ok: true }>;
  listPairedDevices(): Promise<PairedDevice[]>;
  createPairingSession(options?: {
    relayUrl?: string;
    pwaBaseUrl?: string;
  }): Promise<RemotePairingPayload>;
  renamePairedDevice(deviceId: string, label: string): Promise<PairedDevice>;
  revokePairedDevice(deviceId: string): Promise<PairedDevice>;
  updatePairedDeviceTtl(deviceId: string, sessionTtlMs: number): Promise<PairedDevice>;
  getRemoteStatus(): Promise<RemoteBridgeStatus>;
  connectRemoteRelay(relayUrl: string): Promise<RemoteBridgeStatus>;
  disconnectRemoteRelay(): Promise<RemoteBridgeStatus>;
  startDirectRemote(bindHost: string, port?: number): Promise<RemoteBridgeStatus>;
  stopDirectRemote(): Promise<RemoteBridgeStatus>;
  openExternalUrl?: (url: string) => Promise<{ ok: boolean }>;
  openNotificationPreferences?: () => Promise<{ ok: boolean }>;
  onEvent(listener: (event: AppEvent) => void): () => void;
}

/**
 * Applies a streamed delta to message content idempotently. A client may already hold content that
 * includes this delta (e.g. a `listMessages` snapshot taken after the delta was emitted but before
 * the batched event was delivered); `contentLength` lets it skip or trim instead of duplicating.
 */
export function applyMessageDelta(current: string, delta: string, contentLength?: number): string {
  if (contentLength === undefined) return current + delta;
  if (current.length >= contentLength) return current;
  const start = contentLength - delta.length;
  if (current.length > start) return current + delta.slice(current.length - start);
  return current + delta;
}
