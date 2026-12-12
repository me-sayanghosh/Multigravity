import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
  Account,
  InstalledSkill,
  InstalledPlugin,
  MarketplacePlugin,
  PluginActionResult,
  AccountAuthMethod,
  AccountProject,
  AddAccountOptions,
  AppSettings,
  BootStatePayload,
  ChangeReviewState,
  ChangeSet,
  CreateTaskInput,
  DiagnosticBundlePayload,
  EffortLevel,
  AccountIdentity,
  Automation,
  AutomationInput,
  EngineHealthStatus,
  LocalPermissionMode,
  Message,
  ModelDescriptor,
  PromptAttachment,
  Task,
  WorkspaceEditorFileItem,
  WorkspaceRootMode,
} from '@multigravity/shared';
import {
  APP_NAME,
  DEFAULT_MODEL_ID,
  deriveDefaultAccountLabel,
  getErrorMessage,
  isAccountAuthMethod,
  isGenericAccountLabel,
} from '@multigravity/shared';
import { ALL_MIGRATIONS } from '../db/migrations.js';
import {
  AccountProjectRepository,
  AccountRepository,
  ChangeSetRepository,
  MessageRepository,
  PairedDeviceRepository,
  SettingsRepository,
  TaskQueueRepository,
  TaskRepository,
  UsageRepository,
  WorkspacePresetRepository,
  WorkspaceRootRepository,
} from '../db/repositories.js';
import { openSqliteDatabase, type SqliteConnection } from '../db/sqlite.js';
import type { IAgentEngineAdapter } from '../engine/adapter.js';
import { ModelCatalogService } from '../engine/model-catalog.js';
import { ProfileDirectoryManager } from '../engine/profile-manager.js';
import { SkillsService } from './skills-service.js';
import { PluginCatalog, PluginIntegrityError } from './plugin-catalog.js';
import { AutomationService } from './automation-service.js';
import { EngineProcessSupervisor } from '../engine/supervisor.js';
import { collectWorktreeDiff } from '../workspace/diff-collector.js';
import {
  listTaskWorkspaceFiles,
  readTaskWorkspaceFile,
  writeTaskWorkspaceFile,
} from '../workspace/editor-files.js';
import { applyApprovedTaskRoots } from '../workspace/worktree-apply.js';
import { GitWorktreeManager } from '../workspace/worktree-manager.js';
import { AccountStateMachine } from './account-state-machine.js';
import { ApprovalManager, shouldAutoApproveForMode } from './approval-manager.js';
import { ChatCompactionService } from './compaction.js';
import { AppEventBus } from './event-bus.js';
import { buildDiagnosticBundle } from './diagnostics.js';
import { RedactedLogger } from './logger.js';
import { NotificationService, type NotificationDriver } from './notification-service.js';
import { PidRegistry, type KillProcessFn } from './orphan-cleanup.js';
import { PowerManager, type PowerSaveBlockerDriver } from './power-manager.js';
import { RemoteBridge } from './remote-bridge.js';
import { AccountTaskQueueService } from './task-queue.js';
import { TokenMeterService } from './token-meter.js';
import { AppUpdaterManager, type AutoUpdaterDriver } from './updater.js';

export interface AppCoreOptions {
  dataDir: string;
  dbPath?: string;
  appVersion?: string;
  adapter: IAgentEngineAdapter;
  /** Test hook: replaces the marketplace catalog reader/downloader. */
  pluginCatalog?: PluginCatalog;
  powerDriver?: PowerSaveBlockerDriver;
  updaterDriver?: AutoUpdaterDriver;
  notificationDriver?: NotificationDriver;
  onNotificationFocus?: (accountId: string, taskId: string) => void;
  onAuthFocus?: () => void;
  onSettingsUpdated?: (settings: AppSettings) => void;
  confirmRemoteCommand?: (req: {
    deviceId: string;
    accountId: string;
    prompt: string;
    reasons: string[];
  }) => Promise<boolean>;
  killFn?: KillProcessFn;
}

export class AppCore {
  readonly conn: SqliteConnection;
  readonly accounts: AccountRepository;
  readonly accountProjects: AccountProjectRepository;
  readonly tasks: TaskRepository;
  readonly queueRepo: TaskQueueRepository;
  readonly messages: MessageRepository;
  readonly workspaceRoots: WorkspaceRootRepository;
  readonly changeSets: ChangeSetRepository;
  readonly settings: SettingsRepository;
  readonly usage: UsageRepository;
  readonly pairedDevices: PairedDeviceRepository;
  readonly presets: WorkspacePresetRepository;
  readonly skills: SkillsService;
  readonly pluginCatalog: PluginCatalog;
  readonly automations: AutomationService;
  private automationTimer: NodeJS.Timeout | null = null;
  private readonly automationsInFlight = new Set<string>();
  readonly worktrees: GitWorktreeManager;
  readonly profiles: ProfileDirectoryManager;
  readonly pidRegistry: PidRegistry;
  readonly compaction: ChatCompactionService;
  readonly bus: AppEventBus;
  readonly logger: RedactedLogger;
  readonly notifications: NotificationService;
  readonly powerManager: PowerManager;
  readonly remoteBridge: RemoteBridge;
  readonly taskQueue: AccountTaskQueueService;
  readonly tokenMeter: TokenMeterService;
  readonly updater: AppUpdaterManager;
  readonly supervisor: EngineProcessSupervisor;
  readonly stateMachine: AccountStateMachine;
  readonly approvals: ApprovalManager;
  private readonly adapter: IAgentEngineAdapter;
  private readonly appVersion: string;
  private readonly modelCatalog: ModelCatalogService;
  private readonly onAuthFocus?: () => void;
  private readonly onSettingsUpdated?: (settings: AppSettings) => void;
  private readonly taskWorkingDirs = new Map<string, { cwd: string; extraDirs: string[] }>();
  private activeAuthController: AbortController | null = null;
  private shuttingDown = false;

  constructor(options: AppCoreOptions) {
    this.adapter = options.adapter;
    this.appVersion = options.appVersion ?? '0.1.0';
    this.onAuthFocus = options.onAuthFocus;
    this.onSettingsUpdated = options.onSettingsUpdated;
    this.modelCatalog = new ModelCatalogService(this.adapter);
    const dbPath = options.dbPath ?? `${options.dataDir}/multigravity.sqlite`;
    this.conn = openSqliteDatabase(dbPath);
    this.conn.runMigrations(ALL_MIGRATIONS);

    this.accounts = new AccountRepository(this.conn.db);
    this.accountProjects = new AccountProjectRepository(this.conn.db);
    this.tasks = new TaskRepository(this.conn.db);
    this.queueRepo = new TaskQueueRepository(this.conn.db);
    this.messages = new MessageRepository(this.conn.db);
    this.workspaceRoots = new WorkspaceRootRepository(this.conn.db);
    this.changeSets = new ChangeSetRepository(this.conn.db);
    this.settings = new SettingsRepository(this.conn.db);
    this.usage = new UsageRepository(this.conn.db);
    this.pairedDevices = new PairedDeviceRepository(this.conn.db);
    this.presets = new WorkspacePresetRepository(this.conn.db);
    this.skills = new SkillsService(options.dataDir);
    this.automations = new AutomationService(options.dataDir);
    this.pluginCatalog =
      options.pluginCatalog ??
      new PluginCatalog(() => [
        path.join(os.homedir(), '.gemini', 'antigravity', 'cache', 'marketplaces'),
        ...this.accounts
          .list()
          .map((a) =>
            path.join(a.profileFolder, '.gemini', 'antigravity', 'cache', 'marketplaces')
          ),
      ]);
    this.remoteBridge = new RemoteBridge({
      core: this,
      pairedDevices: this.pairedDevices,
      db: this.conn.db,
      confirmRemoteCommand: options.confirmRemoteCommand,
    });
    this.worktrees = new GitWorktreeManager(options.dataDir);
    this.profiles = new ProfileDirectoryManager(options.dataDir);
    this.pidRegistry = new PidRegistry(options.dataDir);
    this.bus = new AppEventBus();
    this.compaction = new ChatCompactionService(this.messages, this.bus);
    this.logger = new RedactedLogger(options.dataDir);
    const initialSettings = this.settings.getSettings();
    this.powerManager = new PowerManager(options.powerDriver);
    this.powerManager.setKeepAwakeEnabled(initialSettings.keepAwake);
    this.adapter.setCustomBinaryPath?.(initialSettings.customAgyPath);
    this.tokenMeter = new TokenMeterService(this.usage, this.tasks, this.workspaceRoots, this.bus);
    this.taskQueue = new AccountTaskQueueService(this.queueRepo, this.accounts, this.bus, {
      createAndRunQueuedItem: async (item) => {
        const task = await this.createTask({
          accountId: item.accountId,
          title: item.title,
          model: item.model,
          effort: item.effort,
          projectFolder: item.folders[0]?.folderPath ?? null,
          folders: item.folders,
        });
        await this.sendPrompt(task.id, item.prompt);
      },
    });
    this.updater = new AppUpdaterManager(this.appVersion, this.bus, options.updaterDriver);
    this.notifications = new NotificationService({
      driver: options.notificationDriver,
      accounts: this.accounts,
      enabled: initialSettings.notificationsEnabled ?? true,
      onFocusTask: (accountId, taskId) => {
        this.bus.publish({ type: 'ui:focus-task', accountId, taskId });
        options.onNotificationFocus?.(accountId, taskId);
      },
    });
    this.supervisor = new EngineProcessSupervisor(this.adapter, this.pidRegistry);
    this.stateMachine = new AccountStateMachine(this.accounts, this.tasks, this.messages, this.bus);
    this.approvals = new ApprovalManager();

    const cleanedPids = this.pidRegistry.cleanupOrphans(options.killFn);
    const activeShortTaskIds = new Set(
      this.tasks.listAll().map((t) => t.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'task')
    );
    const cleanedWorktrees = this.worktrees.pruneStaleDirectories(activeShortTaskIds);

    this.logger.info('app-core', 'Initialized AppCore', {
      appVersion: this.appVersion,
      cleanedPidsCount: cleanedPids.length,
      cleanedWorktreesCount: cleanedWorktrees.length,
    });

    this.bus.subscribe((event) => {
      if (event.type === 'task:updated') {
        this.reconcilePowerBlocker();
      }
      if (event.type === 'account:status' && (event.status === 'done' || event.status === 'idle')) {
        queueMicrotask(() => {
          void this.taskQueue.dispatchNextIfIdle(event.accountId);
        });
      }
      this.notifications.handleEvent(event);
    });

    this.syncSkillsToAllProfiles();

    // Recover from any unclean shutdown before UI mounts
    this.tasks.markInterruptedTasksAsError();
    for (const account of this.accounts.list()) {
      if (account.status === 'running' || account.status === 'waiting_approval') {
        this.accounts.updateStatus(account.id, 'error');
      }
    }

    this.supervisor.onEvent(({ accountId, taskId, event }) => {
      if (event.type === 'tool_call') {
        this.tokenMeter.recordToolRead(taskId, event.title, event.output ?? '');
      } else if (event.type === 'usage') {
        this.tokenMeter.recordInterimUsage(taskId, event.usage);
      } else if (event.type === 'turn_done') {
        const task = this.tasks.getById(taskId);
        this.tokenMeter.commitTurnUsage(accountId, taskId, task?.effort ?? 'medium', event.usage);
      }
      if (event.type === 'permission_request') {
        const dirs = this.taskWorkingDirs.get(taskId);
        const allowedRoots = dirs ? [dirs.cwd, ...dirs.extraDirs] : [];
        const task = this.tasks.getById(taskId);
        const mode =
          task?.permissionMode ?? this.settings.getSettings().permissionMode ?? 'default';
        if (shouldAutoApproveForMode(event.request, mode, allowedRoots)) {
          void this.supervisor.respondToPermission(taskId, event.request.id, true);
          return;
        }
        const approval = this.approvals.register(event.request, accountId, taskId, allowedRoots);
        this.stateMachine.handleEngineEvent(accountId, taskId, {
          type: 'permission_request',
          request: approval,
        });
        return;
      }
      this.stateMachine.handleEngineEvent(accountId, taskId, event);
    });
  }

  private async reconcileGenericAccountLabels(): Promise<void> {
    if (!this.adapter.getAccountProfile) return;
    const currentAccounts = this.accounts.list();
    for (const acc of currentAccounts) {
      if (!isGenericAccountLabel(acc.label)) continue;
      try {
        const profile = await this.adapter.getAccountProfile(acc.profileFolder);
        if (!profile.email && !profile.displayName) continue;
        const otherLabels = this.accounts
          .list()
          .filter((item) => item.id !== acc.id)
          .map((item) => item.label);
        const resolved = deriveDefaultAccountLabel(
          acc.authMethod ?? 'oauth-personal',
          otherLabels,
          profile.email,
          profile.displayName
        );
        if (resolved && !isGenericAccountLabel(resolved) && resolved !== acc.label) {
          const updated = this.accounts.rename(acc.id, resolved);
          this.bus.publish({ type: 'account:updated', account: updated });
        }
      } catch {
        // Non-fatal if profile status probe fails
      }
    }
  }

  async getBootState(): Promise<BootStatePayload> {
    const [engineHealth] = await Promise.all([
      this.checkEngineHealth(),
      this.reconcileGenericAccountLabels(),
    ]);
    return {
      appName: APP_NAME,
      version: this.appVersion,
      engineHealth,
      accounts: this.accounts.list(),
      accountProjects: this.accountProjects.listAll(),
      tasks: this.tasks.listAll(),
      pendingApprovals: this.approvals.listPending(),
      settings: this.getSettings(),
    };
  }

  getSettings(): AppSettings {
    const raw = this.settings.getSettings();
    const defaultHost = os.hostname().replace(/\.local$/i, '') || 'local-device';
    return {
      ...raw,
      deviceName: raw.deviceName?.trim() || defaultHost,
    };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const saved = this.settings.updateSettings(patch);
    const defaultHost = os.hostname().replace(/\.local$/i, '') || 'local-device';
    const next: AppSettings = {
      ...saved,
      deviceName: saved.deviceName?.trim() || defaultHost,
    };
    this.powerManager.setKeepAwakeEnabled(next.keepAwake);
    this.notifications.setEnabled(next.notificationsEnabled ?? true);
    if ('customAgyPath' in patch) {
      this.adapter.setCustomBinaryPath?.(next.customAgyPath);
      void this.checkEngineHealth();
    }
    this.reconcilePowerBlocker();
    this.onSettingsUpdated?.(next);
    this.bus.publish({ type: 'settings:updated', settings: next });
    return next;
  }

  private reconcilePowerBlocker(): void {
    const activeCount = this.tasks
      .listAll()
      .filter((t) => t.state === 'running' || t.state === 'waiting_approval').length;
    this.powerManager.reconcile(activeCount);
  }

  async checkEngineHealth(): Promise<EngineHealthStatus> {
    const health = await this.adapter.checkHealth();
    if (health.installed && !health.compatible) {
      this.logger.warn('engine', 'Installed agy version mismatches pinned range', {
        version: health.version,
        pinnedVersion: health.pinnedVersion,
        supportedRange: health.supportedRange,
      });
    }
    this.bus.publish({ type: 'engine:health', engineHealth: health });
    return health;
  }

  async generateDiagnosticBundle(): Promise<DiagnosticBundlePayload> {
    const engineHealth = await this.checkEngineHealth();
    return buildDiagnosticBundle({
      appVersion: this.appVersion,
      engineHealth,
      db: this.conn.db,
      logger: this.logger,
    });
  }

  cancelAccountAuth(): { ok: boolean } {
    if (!this.activeAuthController) {
      return { ok: false };
    }
    this.activeAuthController.abort();
    this.activeAuthController = null;
    return { ok: true };
  }

  async addAccount(label?: string, options?: AddAccountOptions): Promise<Account> {
    const existingAccounts = this.accounts.list();
    const authMethod: AccountAuthMethod =
      options?.authMethod && isAccountAuthMethod(options.authMethod)
        ? options.authMethod
        : 'oauth-personal';

    const explicitLabel = label?.trim();
    if (explicitLabel) {
      const dup = existingAccounts.some(
        (acc) => acc.label.toLowerCase() === explicitLabel.toLowerCase()
      );
      if (dup) {
        throw new Error(`Account label "${explicitLabel}" is already in use.`);
      }
    }

    if (this.activeAuthController) {
      this.activeAuthController.abort();
    }
    const controller = new AbortController();
    this.activeAuthController = controller;

    const accountId = randomUUID();
    const profileFolder = this.profiles.ensureProfileDirectory(accountId);

    try {
      const auth = await this.adapter.authenticateInteractive(profileFolder, {
        methodId: authMethod,
        signal: controller.signal,
      });
      if (!auth.authenticated) {
        throw new Error(
          auth.error ||
            (authMethod === 'oauth-business'
              ? 'Business account sign-in did not complete.'
              : 'Google sign-in did not complete.')
        );
      }

      if (auth.email) {
        const duplicate = await this.findAccountByEmail(auth.email, existingAccounts);
        if (duplicate) {
          throw new Error(
            `${auth.email} is already added as "${duplicate.label}". ` +
              'Sign in with a different Google account to add another one.'
          );
        }
      }

      const resolvedLabel =
        explicitLabel ||
        deriveDefaultAccountLabel(
          authMethod,
          this.accounts.list().map((a) => a.label),
          auth.email,
          auth.displayName
        );

      const account = this.accounts.create({
        id: accountId,
        label: resolvedLabel,
        profileFolder,
        authMethod,
      });

      this.skills.syncProfile(profileFolder);
      this.bus.publish({ type: 'account:updated', account });
      this.onAuthFocus?.();

      try {
        await this.modelCatalog.refresh(account.id, profileFolder);
      } catch {
        // Non-fatal if model refresh fails immediately after auth
      }

      return account;
    } catch (err) {
      this.profiles.removeProfileDirectory(accountId);
      throw err;
    } finally {
      if (this.activeAuthController === controller) {
        this.activeAuthController = null;
      }
    }
  }

  /** Looks up which already-added account (if any) is signed in as `email` in its own profile. */
  private async findAccountByEmail(
    email: string,
    candidates: readonly Account[]
  ): Promise<Account | undefined> {
    const wanted = email.trim().toLowerCase();
    if (!this.adapter.getAccountProfile) return undefined;
    const lookups = await Promise.all(
      candidates.map(async (acc) => {
        try {
          const info = await this.adapter.getAccountProfile!(acc.profileFolder);
          return info.email?.trim().toLowerCase() === wanted ? acc : undefined;
        } catch {
          return undefined;
        }
      })
    );
    return lookups.find((acc): acc is Account => acc !== undefined);
  }

  /** Plugins are per-profile in agy; merge them so the UI shows one list for all accounts. */
  async listPlugins(): Promise<InstalledPlugin[]> {
    const adapter = this.adapter;
    if (!adapter.listPlugins) return [];
    const merged = new Map<string, InstalledPlugin>();
    await Promise.all(
      this.accounts.list().map(async (account) => {
        try {
          for (const plugin of await adapter.listPlugins!(account.profileFolder)) {
            const entry = merged.get(plugin.name) ?? {
              ...plugin,
              installedOn: [],
              disabledOn: [],
            };
            entry.installedOn.push(account.label);
            if (!plugin.enabled) entry.disabledOn.push(account.label);
            merged.set(plugin.name, entry);
          }
        } catch (err) {
          this.logger.warn('plugins', 'Failed to list plugins for account', {
            accountId: account.id,
            error: getErrorMessage(err),
          });
        }
      })
    );
    return [...merged.values()]
      .map((p) => ({ ...p, enabled: p.disabledOn.length < p.installedOn.length }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async forEachAccount(
    action: (account: Account) => Promise<void>
  ): Promise<PluginActionResult> {
    const result: PluginActionResult = { succeeded: 0, failures: [] };
    await Promise.all(
      this.accounts.list().map(async (account) => {
        try {
          await action(account);
          result.succeeded += 1;
        } catch (err) {
          result.failures.push({
            accountId: account.id,
            accountLabel: account.label,
            error: getErrorMessage(err),
          });
        }
      })
    );
    return result;
  }

  async installPlugin(target: string): Promise<PluginActionResult> {
    const install = this.adapter.installPlugin?.bind(this.adapter);
    if (!install) throw new Error('This engine does not support plugins.');
    return this.forEachAccount((a) => install(a.profileFolder, target));
  }

  listMarketplacePlugins(): MarketplacePlugin[] {
    return this.pluginCatalog.list();
  }

  /** Downloads a verified catalog plugin once and installs it on every account. */
  async installMarketplacePlugin(id: string): Promise<PluginActionResult> {
    let fetched: Awaited<ReturnType<PluginCatalog['fetchToTemp']>>;
    try {
      fetched = await this.pluginCatalog.fetchToTemp(id);
    } catch (err) {
      if (!(err instanceof PluginIntegrityError)) throw err;
      // The cached catalog is older than the published package. Let agy resolve it by name
      // (it has its own up-to-date marketplace data) instead of trusting an unverifiable file.
      const byName = await this.installPlugin(`${err.plugin.name}@${err.plugin.marketplace}`);
      if (byName.succeeded > 0) return byName;
      const hint =
        'The plugin catalog saved on this computer is out of date for this plugin. Open Antigravity once so it refreshes, then try again.';
      return {
        succeeded: 0,
        failures: byName.failures.map((f) => ({
          ...f,
          error: `${hint} (${f.error.split('\n')[0]})`,
        })),
      };
    }
    const { dir, cleanup } = fetched;
    try {
      return await this.installPlugin(dir);
    } finally {
      cleanup();
    }
  }

  async setPluginEnabled(name: string, enabled: boolean): Promise<PluginActionResult> {
    const setEnabled = this.adapter.setPluginEnabled?.bind(this.adapter);
    if (!setEnabled) throw new Error('This engine does not support plugins.');
    const installed = await this.listPlugins();
    const holders = new Set(installed.find((p) => p.name === name)?.installedOn ?? []);
    const result: PluginActionResult = { succeeded: 0, failures: [] };
    const part = await this.forEachAccount(async (a) => {
      if (holders.has(a.label)) await setEnabled(a.profileFolder, name, enabled);
    });
    result.succeeded = part.succeeded;
    result.failures = part.failures;
    return result;
  }

  async uninstallPlugin(name: string): Promise<PluginActionResult> {
    const uninstall = this.adapter.uninstallPlugin?.bind(this.adapter);
    if (!uninstall) throw new Error('This engine does not support plugins.');
    return this.forEachAccount((a) => uninstall(a.profileFolder, name));
  }

  listSkills(): InstalledSkill[] {
    return this.skills.list();
  }

  async installSkillFromGithub(link: string): Promise<InstalledSkill[]> {
    const installed = await this.skills.installFromGithub(link);
    this.syncSkillsToAllProfiles();
    return installed;
  }

  removeSkill(name: string): void {
    this.skills.remove(name);
  }

  /** Every account profile reads the same shared skill library. */
  private syncSkillsToAllProfiles(): void {
    for (const account of this.accounts.list()) {
      try {
        this.skills.syncProfile(account.profileFolder);
      } catch (err) {
        this.logger.warn('skills', 'Failed to sync skills to profile', {
          accountId: account.id,
          error: getErrorMessage(err),
        });
      }
    }
  }

  renameAccount(accountId: string, label: string): Account {
    const updated = this.accounts.rename(accountId, label);
    this.bus.publish({ type: 'account:updated', account: updated });
    return updated;
  }

  async removeAccount(accountId: string): Promise<void> {
    await this.supervisor.stopAccount(accountId);
    this.approvals.clearAccount(accountId);
    this.modelCatalog.evict(accountId);
    this.accounts.remove(accountId);
    this.profiles.removeProfileDirectory(accountId);
    this.bus.publish({ type: 'account:removed', accountId });
  }

  private requireAccount(accountId: string): Account {
    const account = this.accounts.getById(accountId);
    if (!account) throw new Error(`Account not found: ${accountId}`);
    return account;
  }

  private requireTask(taskId: string): Task {
    const task = this.tasks.getById(taskId);
    if (!task) throw new Error(`Task not found: ${taskId}`);
    return task;
  }

  private resolveTaskWorkingDirs(taskId: string): { cwd: string; extraDirs: string[] } {
    let dirs = this.taskWorkingDirs.get(taskId);
    if (!dirs) {
      const savedRoots = this.workspaceRoots.listByTask(taskId);
      const resolvedDirs = savedRoots.map((r) =>
        r.mode === 'editable' && r.worktreePath ? r.worktreePath : r.folderPath
      );
      dirs = {
        cwd: resolvedDirs[0] ?? process.cwd(),
        extraDirs: resolvedDirs.slice(1),
      };
      this.taskWorkingDirs.set(taskId, dirs);
    }
    return dirs;
  }

  async reauthAccount(accountId: string): Promise<Account> {
    const account = this.requireAccount(accountId);
    await this.supervisor.stopAccount(accountId);
    const profileFolder = this.profiles.ensureProfileDirectory(accountId);
    if (this.activeAuthController) {
      this.activeAuthController.abort();
    }
    const controller = new AbortController();
    this.activeAuthController = controller;
    let authEmail: string | undefined;
    let authDisplayName: string | undefined;
    try {
      const auth = await this.adapter.authenticateInteractive(profileFolder, {
        methodId: account.authMethod ?? 'oauth-personal',
        signal: controller.signal,
      });
      if (!auth.authenticated) {
        throw new Error(auth.error || 'Re-authentication did not complete.');
      }
      authEmail = auth.email;
      authDisplayName = auth.displayName;
    } finally {
      if (this.activeAuthController === controller) {
        this.activeAuthController = null;
      }
    }
    try {
      await this.modelCatalog.refresh(accountId, profileFolder);
    } catch {
      // keep existing cache if refresh fails
    }
    const updatedStatus = this.accounts.updateStatus(accountId, 'idle');
    let updated = updatedStatus;
    if (isGenericAccountLabel(updatedStatus.label) && (authEmail || authDisplayName)) {
      const otherLabels = this.accounts
        .list()
        .filter((item) => item.id !== accountId)
        .map((item) => item.label);
      const nextLabel = deriveDefaultAccountLabel(
        updatedStatus.authMethod ?? 'oauth-personal',
        otherLabels,
        authEmail,
        authDisplayName
      );
      if (nextLabel && !isGenericAccountLabel(nextLabel) && nextLabel !== updatedStatus.label) {
        updated = this.accounts.rename(accountId, nextLabel);
      }
    }
    this.bus.publish({ type: 'account:updated', account: updated });
    this.onAuthFocus?.();
    return updated;
  }

  async getAccountModels(accountId: string): Promise<ModelDescriptor[]> {
    const account = this.requireAccount(accountId);
    return this.modelCatalog.getOrFetch(accountId, account.profileFolder);
  }

  async refreshAccountModels(accountId: string): Promise<ModelDescriptor[]> {
    const account = this.requireAccount(accountId);
    this.modelCatalog.evict(accountId);
    return this.modelCatalog.refresh(accountId, account.profileFolder);
  }

  listAccountFolders(accountId: string): AccountProject[] {
    this.requireAccount(accountId);
    return this.accountProjects.listByAccount(accountId);
  }

  connectAccountFolder(
    accountId: string,
    folderPath: string,
    defaultMode: WorkspaceRootMode = 'editable'
  ): AccountProject {
    this.requireAccount(accountId);
    const project = this.accountProjects.upsertConnect({
      accountId,
      folderPath,
      defaultMode,
    });
    this.bus.publish({ type: 'account:project-added', accountId, project });
    return project;
  }

  disconnectAccountFolder(accountId: string, folderPath: string): void {
    this.requireAccount(accountId);
    this.accountProjects.disconnect(accountId, folderPath);
    const affectedTasks = this.tasks
      .listByAccount(accountId)
      .filter((t) => t.projectFolder === folderPath);
    this.tasks.clearProjectFolder(accountId, folderPath);
    this.bus.publish({ type: 'account:project-removed', accountId, folderPath });
    for (const t of affectedTasks) {
      this.bus.publish({ type: 'task:updated', task: { ...t, projectFolder: null } });
    }
  }

  async createTask(input: CreateTaskInput): Promise<Task> {
    const account = this.requireAccount(input.accountId);

    const resolvedProjectFolder = input.projectFolder ?? input.folders[0]?.folderPath ?? null;
    const permissionMode = input.permissionMode ?? this.settings.getSettings().permissionMode;

    const task = this.tasks.create({
      accountId: input.accountId,
      title: input.title,
      model: input.model,
      effort: input.effort,
      permissionMode,
      projectFolder: resolvedProjectFolder,
      state: 'running',
    });

    for (const folder of input.folders) {
      this.connectAccountFolder(account.id, folder.folderPath, folder.mode);
    }
    if (
      resolvedProjectFolder &&
      !input.folders.some((f) => f.folderPath === resolvedProjectFolder)
    ) {
      this.connectAccountFolder(account.id, resolvedProjectFolder, 'editable');
    }

    const effectiveDirs: string[] = [];
    for (let i = 0; i < input.folders.length; i++) {
      const folder = input.folders[i]!;
      const root = this.workspaceRoots.attach({
        taskId: task.id,
        folderPath: folder.folderPath,
        mode: folder.mode,
        ignorePatterns: folder.ignorePatterns,
      });

      if (folder.mode === 'editable') {
        const alloc = await this.worktrees.createTaskWorktree(task.id, i, folder.folderPath);
        if (alloc.isGitRepo && alloc.branchName) {
          this.workspaceRoots.updateWorktree(root.id, alloc.worktreePath, alloc.branchName);
        }
        effectiveDirs.push(alloc.worktreePath);
      } else {
        effectiveDirs.push(folder.folderPath);
      }
    }

    const primaryFolder = effectiveDirs[0] ?? process.cwd();
    const extraDirs = effectiveDirs.slice(1);
    this.taskWorkingDirs.set(task.id, { cwd: primaryFolder, extraDirs });

    this.bus.publish({ type: 'task:updated', task });
    return task;
  }

  async updateTaskModelAndEffort(
    taskId: string,
    model: string,
    effort: EffortLevel
  ): Promise<Task> {
    this.requireTask(taskId);
    const updated = this.tasks.updateModelAndEffort(taskId, model, effort);
    if (this.supervisor.hasTaskSession(taskId)) {
      await this.supervisor.setModelAndEffort(taskId, updated.model, updated.effort);
    }
    this.bus.publish({ type: 'task:updated', task: updated });
    return updated;
  }

  async updateTaskPermissionMode(
    taskId: string,
    permissionMode: LocalPermissionMode
  ): Promise<Task> {
    this.requireTask(taskId);
    const updated = this.tasks.updatePermissionMode(taskId, permissionMode);
    if (this.supervisor.hasTaskSession(taskId)) {
      await this.supervisor.setPermissionMode(taskId, permissionMode);
    }
    this.bus.publish({ type: 'task:updated', task: updated });
    return updated;
  }

  async sendPrompt(
    taskId: string,
    prompt: string,
    attachments: readonly PromptAttachment[] = []
  ): Promise<void> {
    const task = this.requireTask(taskId);
    const account = this.requireAccount(task.accountId);

    const attachmentMeta =
      attachments.length > 0
        ? {
            attachments: attachments.map((att) => ({
              id: att.id,
              name: att.name,
              filePath: att.filePath,
              mimeType: att.mimeType,
              size: att.size,
              kind: att.kind,
              ...(att.kind === 'image' && att.dataBase64 && att.dataBase64.length <= 750_000
                ? { dataBase64: att.dataBase64 }
                : {}),
            })),
          }
        : undefined;

    this.stateMachine.handleUserPrompt(account.id, task.id, prompt, attachmentMeta);
    await this.compaction.compactIfNeeded(account.id, task.id);
    this.tokenMeter.beginTurn(task.id);

    try {
      if (!this.supervisor.hasTaskSession(task.id)) {
        this.skills.syncProfile(account.profileFolder);
        const dirs = this.resolveTaskWorkingDirs(task.id);
        await this.supervisor.startTaskSession({
          accountId: account.id,
          taskId: task.id,
          profileFolder: account.profileFolder,
          cwd: dirs.cwd,
          additionalDirectories: dirs.extraDirs,
          model: task.model,
          effort: task.effort,
          permissionMode: task.permissionMode,
          conversationId: task.conversationId,
        });
      }

      await this.supervisor.sendPrompt(task.id, prompt, attachments);
    } catch (err) {
      // Transition account & task out of 'running' if launching or sending to the engine fails
      const message = getErrorMessage(err);
      const latestTask = this.tasks.getById(task.id);
      if (
        latestTask &&
        (latestTask.state === 'running' || latestTask.state === 'waiting_approval')
      ) {
        this.stateMachine.handleEngineEvent(account.id, task.id, {
          type: 'error',
          code: 'ENGINE_SEND_FAILED',
          message,
        });
      }
      throw err;
    }
  }

  async stopTask(taskId: string): Promise<void> {
    const task = this.tasks.getById(taskId);
    if (!task) return;
    await this.supervisor.stopTask(task.id);
    this.approvals.clearTask(task.id);
    const updatedTask = this.tasks.updateState(task.id, 'cancelled');
    this.stateMachine.syncAccountStatus(task.accountId, 'idle');
    this.bus.publish({ type: 'task:updated', task: updatedTask });
  }

  renameTask(taskId: string, title: string): Task {
    this.requireTask(taskId);
    const task = this.tasks.rename(taskId, title);
    this.bus.publish({ type: 'task:updated', task });
    return task;
  }

  setTaskPinned(taskId: string, pinned: boolean): Task {
    this.requireTask(taskId);
    const task = this.tasks.setPinned(taskId, pinned);
    this.bus.publish({ type: 'task:updated', task });
    return task;
  }

  setTaskArchived(taskId: string, archived: boolean): Task {
    const current = this.requireTask(taskId);
    if (archived && (current.state === 'running' || current.state === 'waiting_approval')) {
      throw new Error('Stop this chat before archiving it.');
    }
    const task = this.tasks.setArchived(taskId, archived);
    this.bus.publish({ type: 'task:updated', task });
    return task;
  }

  /** Permanently removes a chat and its history; a running session is stopped first. */
  async deleteTask(taskId: string): Promise<void> {
    const task = this.requireTask(taskId);
    await this.supervisor.stopTask(task.id);
    this.approvals.clearTask(task.id);
    this.tasks.delete(task.id);
    this.stateMachine.syncAccountStatus(task.accountId, 'idle');
    this.bus.publish({ type: 'task:removed', accountId: task.accountId, taskId: task.id });
  }

  async respondToApproval(
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ): Promise<void> {
    const approval = this.approvals.consume(approvalId);
    if (!approval) return;
    if (editedCommand && editedCommand !== approval.commandOrPath) {
      this.logger.info('approval', 'User edited pending approval command', {
        approvalId,
        accountId: approval.accountId,
        taskId: approval.taskId,
      });
    }
    this.stateMachine.handleApprovalDecision(
      approval.accountId,
      approval.taskId,
      approvalId,
      approved,
      editedCommand
    );
    await this.supervisor.respondToPermission(approval.taskId, approvalId, approved);
  }

  listMessages(taskId: string): Message[] {
    return this.messages.listByTask(taskId);
  }

  async refreshTaskDiff(taskId: string): Promise<ChangeSet | null> {
    const roots = this.workspaceRoots.listByTask(taskId).filter((r) => r.mode === 'editable');
    if (roots.length === 0) return this.changeSets.getLatestByTask(taskId);

    const allFiles = [];
    const diffSections: string[] = [];
    for (const root of roots) {
      const target = root.worktreePath ?? root.folderPath;
      const collected = await collectWorktreeDiff(target);
      allFiles.push(...collected.files);
      if (collected.diff) diffSections.push(collected.diff);
    }

    if (allFiles.length === 0) {
      const existing = this.changeSets.getLatestByTask(taskId);
      if (existing && existing.files.length > 0) {
        const cleared = this.changeSets.upsertForTask({
          taskId,
          files: [],
          diff: '',
        });
        this.bus.publish({ type: 'changeset:updated', changeSet: cleared });
        return cleared;
      }
      return existing;
    }

    const changeSet = this.changeSets.upsertForTask({
      taskId,
      files: allFiles,
      diff: diffSections.join('\n\n'),
    });
    this.bus.publish({ type: 'changeset:updated', changeSet });
    return changeSet;
  }

  async reviewTaskDiff(
    changeSetId: string,
    decision: Exclude<ChangeReviewState, 'pending'>,
    comment?: string
  ): Promise<ChangeSet> {
    const existing = this.changeSets.getById(changeSetId);
    if (!existing) throw new Error(`ChangeSet not found: ${changeSetId}`);

    if (decision === 'approved' && existing.reviewState !== 'approved') {
      const roots = this.workspaceRoots.listByTask(existing.taskId);
      await applyApprovedTaskRoots(roots);
    }

    const updated = this.changeSets.updateReviewState(changeSetId, decision, comment);
    this.bus.publish({ type: 'changeset:updated', changeSet: updated });
    return updated;
  }

  async listTaskEditorFiles(taskId: string): Promise<WorkspaceEditorFileItem[]> {
    const roots = this.workspaceRoots.listByTask(taskId);
    return listTaskWorkspaceFiles(roots);
  }

  async readTaskEditorFile(
    taskId: string,
    rootFolderPath: string,
    relativePath: string
  ): Promise<string> {
    const roots = this.workspaceRoots.listByTask(taskId);
    return readTaskWorkspaceFile(roots, rootFolderPath, relativePath);
  }

  async writeTaskEditorFile(
    taskId: string,
    rootFolderPath: string,
    relativePath: string,
    content: string
  ): Promise<ChangeSet | null> {
    const roots = this.workspaceRoots.listByTask(taskId);
    await writeTaskWorkspaceFile(roots, rootFolderPath, relativePath, content);
    return this.refreshTaskDiff(taskId);
  }

  async launchWorkspacePreset(presetId: string): Promise<Task[]> {
    const preset = this.presets.getById(presetId);
    if (!preset) {
      throw new Error(`Workspace preset not found: ${presetId}`);
    }
    const createdTasks: Task[] = [];
    for (const slot of preset.slots) {
      const account = this.accounts.getById(slot.accountId);
      if (!account) continue;
      const task = await this.createTask({
        accountId: account.id,
        title: slot.title?.trim() || `${preset.name} (${account.label})`,
        model: slot.model,
        effort: slot.effort,
        folders: slot.folders,
      });
      createdTasks.push(task);
    }
    return createdTasks;
  }

  /** Google identity of every account (read from its isolated profile; never throws). */
  async listAccountIdentities(): Promise<Record<string, AccountIdentity>> {
    const probe = this.adapter.getAccountProfile?.bind(this.adapter);
    if (!probe) return {};
    const out: Record<string, AccountIdentity> = {};
    await Promise.all(
      this.accounts.list().map(async (acc) => {
        try {
          const info = await probe(acc.profileFolder);
          if (info.email || info.displayName) {
            out[acc.id] = { email: info.email, displayName: info.displayName };
          }
        } catch {
          /* not signed in yet */
        }
      })
    );
    return out;
  }

  listAutomations(): Automation[] {
    return this.automations.list();
  }

  createAutomation(input: AutomationInput): Automation {
    return this.automations.create(input);
  }

  updateAutomation(id: string, patch: Partial<AutomationInput>): Automation {
    return this.automations.update(id, patch);
  }

  deleteAutomation(id: string): void {
    this.automations.remove(id);
  }

  /** Account an automation runs on: the one it names, else the least busy account that can take work. */
  private pickAutomationAccount(automation: Automation): Account {
    if (automation.accountId) {
      const named = this.accounts.getById(automation.accountId);
      if (!named) throw new Error('The account for this automation was removed.');
      return named;
    }
    const usable = this.accounts
      .list()
      .filter((a) => a.status !== 'error' && a.status !== 'quota_hit');
    const idle = usable.find((a) => a.status === 'idle' || a.status === 'done');
    const pick = idle ?? usable[0];
    if (!pick) throw new Error('No account is available to run this automation.');
    return pick;
  }

  /** Starts the automation's chat now. Used by the scheduler and the "Run now" button. */
  async runAutomationNow(id: string, at: number = Date.now()): Promise<{ taskId: string }> {
    const automation = this.automations.get(id);
    if (!automation) throw new Error('Automation not found.');
    if (this.automationsInFlight.has(id)) throw new Error('This automation is already starting.');
    this.automationsInFlight.add(id);
    try {
      const account = this.pickAutomationAccount(automation);
      const folder = automation.projectFolder;
      const task = await this.createTask({
        accountId: account.id,
        title: automation.title,
        model: DEFAULT_MODEL_ID,
        effort: 'medium',
        projectFolder: folder,
        folders: folder ? [{ folderPath: folder, mode: 'editable' }] : [],
      });
      await this.sendPrompt(task.id, automation.prompt);
      this.automations.recordRun(id, { taskId: task.id }, at);
      return { taskId: task.id };
    } catch (err) {
      this.automations.recordRun(id, { error: getErrorMessage(err) }, at);
      throw err;
    } finally {
      this.automationsInFlight.delete(id);
    }
  }

  /** Runs everything that is due. Exposed for tests; the timer calls it every 30 seconds. */
  async tickAutomations(now: number = Date.now()): Promise<void> {
    for (const automation of this.automations.due(now)) {
      try {
        await this.runAutomationNow(automation.id, now);
      } catch (err) {
        this.logger.warn('automations', 'Scheduled automation failed to start', {
          automationId: automation.id,
          error: getErrorMessage(err),
        });
      }
    }
  }

  startAutomationScheduler(intervalMs = 30_000): void {
    if (this.automationTimer || this.shuttingDown) return;
    this.automationTimer = setInterval(() => void this.tickAutomations(), intervalMs);
    this.automationTimer.unref?.();
  }

  async restoreRemoteConnections(): Promise<void> {
    const current = this.settings.getSettings();
    if (current.remoteDirectHost) {
      await this.remoteBridge.startDirectTransport(current.remoteDirectHost).catch((err) => {
        this.logger.warn('remote', 'Failed to restore direct private remote transport', {
          host: current.remoteDirectHost,
          error: getErrorMessage(err),
        });
      });
    }
    if (current.remoteRelayUrl) {
      await this.remoteBridge.connect(current.remoteRelayUrl).catch((err) => {
        this.logger.warn('remote', 'Failed to restore relay connection on startup', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }
  }

  async shutdown(): Promise<void> {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    if (this.automationTimer) clearInterval(this.automationTimer);
    this.automationTimer = null;
    this.cancelAccountAuth();
    await this.remoteBridge.stop();
    this.powerManager.dispose();
    await this.supervisor.stopAll();
    this.conn.close();
  }
}
