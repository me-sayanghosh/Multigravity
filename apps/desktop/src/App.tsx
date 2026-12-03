import { useEffect, useState } from 'react';
import {
  APP_NAME,
  type Account,
  type EffortLevel,
  type LocalPermissionMode,
  type PairedDevice,
  type PromptAttachment,
  type RemoteBridgeStatus,
  type WorkspaceFileSuggestion,
  type WorkspacePreset,
  type WorkspacePresetSlot,
} from '@multigravity/shared';
import { AccountRail } from './components/AccountRail';
import { AccountsSettings } from './components/AccountsSettings';
import { AppShell } from './components/AppShell';
import { DiffReview } from './components/DiffReview';
import { EngineCompatibilityModal } from './components/EngineCompatibilityModal';
import type { DraftFolderAttachment } from './components/AttachmentPreviewStrip';
import { OverviewScreen } from './components/OverviewScreen';
import { ShortcutHelpModal } from './components/ShortcutHelpModal';
import { StatusBadge } from './components/StatusBadge';
import { TaskView } from './components/TaskView';
import {
  WorkspaceCodeEditor,
  type OpenEditorTab,
  type WorkspaceFileEntry,
} from './components/WorkspaceCodeEditor';
import {
  WorkspaceTrustDialog,
  type PendingTrustCandidate,
} from './components/WorkspaceTrustDialog';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { mergeUniqueAttachments } from './lib/composerAttachments';
import { useAppStore } from './store/appStore';
import { useBridgeEvents } from './store/useBridgeEvents';

export function App() {
  useBridgeEvents();

  const booted = useAppStore((s) => s.booted);
  const engineHealth = useAppStore((s) => s.engineHealth);
  const settings = useAppStore((s) => s.settings);
  const updateState = useAppStore((s) => s.updateState);
  const setUpdateState = useAppStore((s) => s.setUpdateState);
  const accountOrder = useAppStore((s) => s.accountOrder);
  const accountsById = useAppStore((s) => s.accountsById);
  const projectsByAccount = useAppStore((s) => s.projectsByAccount);
  const tasksByAccount = useAppStore((s) => s.tasksByAccount);
  const messagesByTask = useAppStore((s) => s.messagesByTask);
  const modelsByAccount = useAppStore((s) => s.modelsByAccount);
  const changeSetsByTask = useAppStore((s) => s.changeSetsByTask);
  const usageByTask = useAppStore((s) => s.usageByTask);
  const accountTokensByAccount = useAppStore((s) => s.accountTokensByAccount);
  const queueByAccount = useAppStore((s) => s.queueByAccount);
  const approvalsById = useAppStore((s) => s.approvalsById);
  const activeAccountId = useAppStore((s) => s.activeAccountId);
  const activeProjectByAccount = useAppStore((s) => s.activeProjectByAccount);
  const activeTaskByAccount = useAppStore((s) => s.activeTaskByAccount);
  const activeScreen = useAppStore((s) => s.activeScreen);
  const selectAccount = useAppStore((s) => s.selectAccount);
  const selectFolder = useAppStore((s) => s.selectFolder);
  const selectTask = useAppStore((s) => s.selectTask);
  const selectNewTask = useAppStore((s) => s.selectNewTask);
  const selectNewTaskInFolder = useAppStore((s) => s.selectNewTaskInFolder);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setMessagesForTask = useAppStore((s) => s.setMessagesForTask);
  const setModelsForAccount = useAppStore((s) => s.setModelsForAccount);
  const setChangeSetForTask = useAppStore((s) => s.setChangeSetForTask);
  const setTaskUsage = useAppStore((s) => s.setTaskUsage);
  const setAccountTotalTokens = useAppStore((s) => s.setAccountTotalTokens);
  const setQueueForAccount = useAppStore((s) => s.setQueueForAccount);
  const setSettings = useAppStore((s) => s.setSettings);
  const [foldersByAccount, setFoldersByAccount] = useState<Record<string, DraftFolderAttachment[]>>(
    {}
  );
  const [foldersByTask, setFoldersByTask] = useState<Record<string, DraftFolderAttachment[]>>({});
  const [attachmentsByScope, setAttachmentsByScope] = useState<Record<string, PromptAttachment[]>>(
    {}
  );
  const [folderFilesByScope, setFolderFilesByScope] = useState<
    Record<string, WorkspaceFileSuggestion[]>
  >({});
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [pendingTrust, setPendingTrust] = useState<{
    accountId: string;
    candidates: PendingTrustCandidate[];
  } | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [compatDismissed, setCompatDismissed] = useState(false);
  const [pairedDevices, setPairedDevices] = useState<PairedDevice[]>([]);
  const [remoteStatus, setRemoteStatus] = useState<RemoteBridgeStatus>({
    connected: false,
    relayUrl: null,
  });
  const [editorFiles, setEditorFiles] = useState<WorkspaceFileEntry[]>([]);
  const [editorTabs, setEditorTabs] = useState<OpenEditorTab[]>([]);
  const [activeEditorFileId, setActiveEditorFileId] = useState<string | null>(null);
  const [editorSaving, setEditorSaving] = useState(false);
  const [presets, setPresets] = useState<WorkspacePreset[]>([]);
  const [uiError, setUiError] = useState<string | null>(null);

  const reportError = (err: unknown) => {
    setUiError(err instanceof Error ? err.message : String(err));
  };

  const accounts = accountOrder
    .map((id) => accountsById[id])
    .filter((a): a is Account => Boolean(a));
  const activeAccount = activeAccountId ? (accountsById[activeAccountId] ?? null) : null;
  const activeTasks = activeAccount ? (tasksByAccount[activeAccount.id] ?? []) : [];
  const activeProjects = activeAccount ? (projectsByAccount[activeAccount.id] ?? []) : [];
  const activeTaskId = activeAccount
    ? activeTaskByAccount[activeAccount.id] === undefined
      ? (activeTasks[0]?.id ?? null)
      : (activeTaskByAccount[activeAccount.id] ?? null)
    : null;
  const activeProjectPath = activeAccount
    ? (activeProjectByAccount[activeAccount.id] ?? null)
    : null;
  const activeMessages = activeTaskId ? (messagesByTask[activeTaskId] ?? []) : [];
  const activeModels = activeAccount ? (modelsByAccount[activeAccount.id] ?? []) : [];
  const activeUsage = activeTaskId ? (usageByTask[activeTaskId] ?? null) : null;
  const activeAccountTokens = activeAccount ? (accountTokensByAccount[activeAccount.id] ?? 0) : 0;
  const activeQueue = activeAccount ? (queueByAccount[activeAccount.id] ?? []) : [];
  const activeApprovals = activeAccount
    ? Object.values(approvalsById).filter((a) => a.accountId === activeAccount.id)
    : [];
  const baseDraftFolders = activeAccount ? (foldersByAccount[activeAccount.id] ?? []) : [];
  const scopedProjectObj = activeProjectPath
    ? activeProjects.find((p) => p.folderPath === activeProjectPath)
    : undefined;
  const draftFoldersWithProject =
    activeProjectPath && !baseDraftFolders.some((f) => f.folderPath === activeProjectPath)
      ? [
          {
            folderPath: activeProjectPath,
            mode: scopedProjectObj?.defaultMode ?? ('editable' as const),
            ignorePatterns: ['node_modules', 'dist', 'build', '.git'],
          },
          ...baseDraftFolders,
        ]
      : baseDraftFolders;
  const activeDraftFolders = activeTaskId
    ? (foldersByTask[activeTaskId] ?? draftFoldersWithProject)
    : draftFoldersWithProject;
  const attachmentScopeKey = activeAccount
    ? `${activeAccount.id}::${activeTaskId ?? 'draft'}`
    : null;
  const activeAttachments = attachmentScopeKey
    ? (attachmentsByScope[attachmentScopeKey] ?? [])
    : [];
  const folderFilesScopeKey = activeDraftFolders
    .map((f) => f.folderPath)
    .sort()
    .join('|');
  const activeFolderFiles = folderFilesScopeKey
    ? (folderFilesByScope[folderFilesScopeKey] ?? [])
    : [];

  useEffect(() => {
    const bridge = window.multigravity;
    if (!bridge) return;
    if (activeScreen === 'accounts') {
      void bridge
        .listPairedDevices()
        .then(setPairedDevices)
        .catch(() => {});
      void bridge
        .getRemoteStatus()
        .then(setRemoteStatus)
        .catch(() => {});
    } else if (activeScreen === 'overview') {
      void bridge
        .listWorkspacePresets()
        .then(setPresets)
        .catch(() => {});
    }
  }, [activeScreen]);

  useEffect(() => {
    const bridge = window.multigravity;
    if (!bridge || !activeAccountId) return;
    if (!modelsByAccount[activeAccountId]) {
      void bridge
        .getAccountModels(activeAccountId)
        .then((models) => {
          setModelsForAccount(activeAccountId, models);
        })
        .catch(() => {
          // ignore if account not authenticated yet
        });
    }
    if (!queueByAccount[activeAccountId]) {
      void bridge.listQueuedTasks(activeAccountId).then((items) => {
        setQueueForAccount(activeAccountId, items);
      });
    }
  }, [activeAccountId, modelsByAccount, queueByAccount, setModelsForAccount, setQueueForAccount]);

  useEffect(() => {
    const bridge = window.multigravity;
    if (!bridge || !activeTaskId) return;
    if (!messagesByTask[activeTaskId]) {
      void bridge.listMessages(activeTaskId).then((msgs) => {
        setMessagesForTask(activeTaskId, msgs);
      });
    }
    if (!foldersByTask[activeTaskId]) {
      void bridge.listTaskFolders(activeTaskId).then((roots) => {
        setFoldersByTask((prev) => ({
          ...prev,
          [activeTaskId]: roots.map((r) => ({
            folderPath: r.folderPath,
            mode: r.mode,
            ignorePatterns: r.ignorePatterns,
          })),
        }));
      });
    }
    if (!usageByTask[activeTaskId]) {
      void bridge.getTaskUsage(activeTaskId).then((snap) => {
        setTaskUsage(activeTaskId, snap);
        if (snap.accountId) setAccountTotalTokens(snap.accountId, snap.accountTotalTokens);
      });
    }
    if (changeSetsByTask[activeTaskId] === undefined) {
      void bridge
        .getTaskDiff(activeTaskId)
        .then((cs) => {
          setChangeSetForTask(activeTaskId, cs);
        })
        .catch(() => {});
    }
  }, [
    activeTaskId,
    messagesByTask,
    foldersByTask,
    usageByTask,
    changeSetsByTask,
    setMessagesForTask,
    setChangeSetForTask,
    setTaskUsage,
    setAccountTotalTokens,
  ]);

  const attachDraftFolders = (
    accountId: string,
    items: PendingTrustCandidate[],
    mode: 'editable' | 'read_only'
  ) => {
    setFoldersByAccount((prev) => {
      const existing = prev[accountId] ?? [];
      const existingPaths = new Set(existing.map((f) => f.folderPath));
      const added: DraftFolderAttachment[] = items
        .filter((item) => !existingPaths.has(item.folderPath))
        .map((item) => ({
          folderPath: item.folderPath,
          mode,
          ignorePatterns: ['node_modules', 'dist', 'build', '.git'],
          scan: item.scan,
        }));
      return { ...prev, [accountId]: [...existing, ...added] };
    });
  };

  const isMissingIpcHandlerError = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err);
    return /no handler registered|is not a function/i.test(msg);
  };

  const applyEventBatch = useAppStore((s) => s.applyEventBatch);

  const connectTrustedFolders = async (
    accountId: string,
    items: PendingTrustCandidate[],
    mode: 'editable' | 'read_only'
  ) => {
    setUiError(null);
    attachDraftFolders(accountId, items, mode);
    const bridge = window.multigravity;
    let staleMainProcess = false;
    if (bridge) {
      for (const item of items) {
        try {
          if (typeof bridge.connectAccountFolder === 'function') {
            await bridge.connectAccountFolder(accountId, item.folderPath, mode);
          } else {
            staleMainProcess = true;
          }
        } catch (err) {
          if (isMissingIpcHandlerError(err)) {
            staleMainProcess = true;
            const now = Date.now();
            const displayName =
              item.folderPath.split(/[\\/]/).filter(Boolean).pop() ?? item.folderPath;
            applyEventBatch([
              {
                type: 'account:project-added',
                accountId,
                project: {
                  id: `local-${now}-${displayName}`,
                  accountId,
                  folderPath: item.folderPath,
                  displayName,
                  defaultMode: mode,
                  createdAt: now,
                  lastUsedAt: now,
                },
              },
            ]);
          } else {
            reportError(err);
          }
        }
      }
    }
    if (staleMainProcess) {
      setUiError(
        'Folder attached for this session. Restart the Multi-Gravity desktop app to update the background process.'
      );
    }
    const last = items[items.length - 1];
    if (last) {
      selectFolder(accountId, last.folderPath);
      setActiveScreen('task');
    }
  };

  const queueFolderTrustCheck = async (targetAccountId: string, folderPaths: string[]) => {
    const bridge = window.multigravity;
    if (!bridge || folderPaths.length === 0) return;
    setUiError(null);
    try {
      const scans = await bridge
        .scanFolders(folderPaths.map((folderPath) => ({ folderPath })))
        .catch(() => []);
      const scanMap = new Map(scans.map((s) => [s.folderPath, s]));
      const trustedSet = new Set(settings.trustedFolders ?? []);

      const trustedCandidates: PendingTrustCandidate[] = [];
      const untrustedCandidates: PendingTrustCandidate[] = [];
      for (const folderPath of folderPaths) {
        const entry = { folderPath, scan: scanMap.get(folderPath) };
        if (trustedSet.has(folderPath)) trustedCandidates.push(entry);
        else untrustedCandidates.push(entry);
      }

      if (trustedCandidates.length > 0) {
        await connectTrustedFolders(targetAccountId, trustedCandidates, 'editable');
      }
      if (untrustedCandidates.length > 0) {
        setPendingTrust({ accountId: targetAccountId, candidates: untrustedCandidates });
      }
    } catch (err) {
      reportError(err);
    }
  };

  const handleConnectFolderForAccount = async (targetAccountId: string) => {
    const bridge = window.multigravity;
    if (!bridge) return;
    setUiError(null);
    try {
      const picked = await bridge.pickFolders();
      await queueFolderTrustCheck(targetAccountId, picked);
    } catch (err) {
      reportError(err);
    }
  };

  const handlePickFolders = async () => {
    if (!activeAccount) return;
    await handleConnectFolderForAccount(activeAccount.id);
  };

  const handleToggleFolderMode = (folderPath: string) => {
    if (!activeAccount) return;
    const currentList = foldersByAccount[activeAccount.id] ?? [];
    const baseList = currentList.some((f) => f.folderPath === folderPath)
      ? currentList
      : draftFoldersWithProject;
    setFoldersByAccount((prev) => ({
      ...prev,
      [activeAccount.id]: baseList.map((f) =>
        f.folderPath === folderPath
          ? { ...f, mode: f.mode === 'editable' ? 'read_only' : 'editable' }
          : f
      ),
    }));
  };

  const handleUpdateFolderIgnore = (folderPath: string, patterns: string[]) => {
    if (!activeAccount) return;
    if (activeTaskId) {
      void window.multigravity
        ?.updateTaskFolderIgnore(activeTaskId, folderPath, patterns)
        .then((roots) => {
          setFoldersByTask((prev) => ({
            ...prev,
            [activeTaskId]: roots.map((r) => ({
              folderPath: r.folderPath,
              mode: r.mode,
              ignorePatterns: r.ignorePatterns,
            })),
          }));
        });
      return;
    }
    const currentList = foldersByAccount[activeAccount.id] ?? [];
    const baseList = currentList.some((f) => f.folderPath === folderPath)
      ? currentList
      : draftFoldersWithProject;
    setFoldersByAccount((prev) => ({
      ...prev,
      [activeAccount.id]: baseList.map((f) =>
        f.folderPath === folderPath ? { ...f, ignorePatterns: patterns } : f
      ),
    }));
  };

  const handleRemoveFolder = (folderPath: string) => {
    if (!activeAccount) return;
    setFoldersByAccount((prev) => ({
      ...prev,
      [activeAccount.id]: (prev[activeAccount.id] ?? []).filter((f) => f.folderPath !== folderPath),
    }));
    if (!activeTaskId && activeProjectPath === folderPath) {
      selectNewTaskInFolder(activeAccount.id, null);
    }
  };

  const handleDisconnectAccountFolder = async (accountId: string, folderPath: string) => {
    setUiError(null);
    try {
      await window.multigravity?.disconnectAccountFolder(accountId, folderPath);
      setFoldersByAccount((prev) => ({
        ...prev,
        [accountId]: (prev[accountId] ?? []).filter((f) => f.folderPath !== folderPath),
      }));
    } catch (err) {
      if (isMissingIpcHandlerError(err)) {
        applyEventBatch([{ type: 'account:project-removed', accountId, folderPath }]);
        setFoldersByAccount((prev) => ({
          ...prev,
          [accountId]: (prev[accountId] ?? []).filter((f) => f.folderPath !== folderPath),
        }));
      } else {
        reportError(err);
      }
    }
  };

  const appendAttachmentsToScope = (scopeKey: string, incoming: PromptAttachment[]) => {
    if (incoming.length === 0) return;
    setAttachmentsByScope((prev) => ({
      ...prev,
      [scopeKey]: mergeUniqueAttachments(prev[scopeKey] ?? [], incoming),
    }));
  };

  const handlePickFiles = async () => {
    const bridge = window.multigravity;
    if (!bridge || !attachmentScopeKey) return;
    setUiError(null);
    try {
      const picked = await bridge.pickFiles();
      appendAttachmentsToScope(attachmentScopeKey, picked);
    } catch (err) {
      reportError(err);
    }
  };

  const handleRequestFolderFiles = () => {
    const bridge = window.multigravity;
    if (!bridge || activeDraftFolders.length === 0 || !folderFilesScopeKey) return;
    if (folderFilesByScope[folderFilesScopeKey]) return;
    void bridge
      .listFolderFiles(activeDraftFolders.map((f) => f.folderPath))
      .then((files) => {
        setFolderFilesByScope((prev) => ({ ...prev, [folderFilesScopeKey]: files }));
      })
      .catch(() => {});
  };

  const handleRefreshModels = async () => {
    const bridge = window.multigravity;
    if (!bridge || !activeAccount || refreshingModels) return;
    setRefreshingModels(true);
    setUiError(null);
    try {
      const models = await bridge.refreshAccountModels(activeAccount.id);
      setModelsForAccount(activeAccount.id, models);
    } catch (err) {
      if (!isMissingIpcHandlerError(err)) {
        reportError(err);
      }
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleUpdateTaskModelAndEffort = async (
    taskId: string,
    model: string,
    effort: EffortLevel
  ) => {
    const bridge = window.multigravity;
    if (!bridge || !activeAccount) return;
    setUiError(null);
    try {
      const updated = await bridge.updateTaskConfig(taskId, model, effort);
      applyEventBatch([{ type: 'task:updated', task: updated }]);
    } catch (err) {
      if (isMissingIpcHandlerError(err)) {
        const existing = (tasksByAccount[activeAccount.id] ?? []).find((t) => t.id === taskId);
        if (existing) {
          applyEventBatch([{ type: 'task:updated', task: { ...existing, model, effort } }]);
        }
      } else {
        reportError(err);
      }
    }
  };

  const handleUpdatePermissionMode = async (mode: LocalPermissionMode, taskId?: string | null) => {
    const bridge = window.multigravity;
    if (!bridge) return;
    setUiError(null);
    try {
      const nextSettings = await bridge.updateSettings({ permissionMode: mode });
      setSettings(nextSettings);
      if (taskId) {
        const updated = await bridge.updateTaskPermissionMode(taskId, mode);
        applyEventBatch([{ type: 'task:updated', task: updated }]);
      }
    } catch (err) {
      if (isMissingIpcHandlerError(err)) {
        setSettings({ ...settings, permissionMode: mode });
        if (taskId && activeAccount) {
          const existing = (tasksByAccount[activeAccount.id] ?? []).find((t) => t.id === taskId);
          if (existing) {
            applyEventBatch([
              { type: 'task:updated', task: { ...existing, permissionMode: mode } },
            ]);
          }
        }
      } else {
        reportError(err);
      }
    }
  };

  const handleCreateAndSend = async (
    prompt: string,
    model: string,
    effort: EffortLevel,
    attachments: PromptAttachment[] = []
  ) => {
    const bridge = window.multigravity;
    if (!bridge || !activeAccount) return;
    setUiError(null);
    const draftScope = `${activeAccount.id}::draft`;
    try {
      const task = await bridge.createTask({
        accountId: activeAccount.id,
        title: prompt.slice(0, 48),
        model,
        effort,
        permissionMode: settings.permissionMode ?? 'default',
        projectFolder: activeProjectPath ?? activeDraftFolders[0]?.folderPath ?? null,
        folders: activeDraftFolders.map((f) => ({
          folderPath: f.folderPath,
          mode: f.mode,
          ignorePatterns: f.ignorePatterns,
        })),
      });
      selectTask(activeAccount.id, task.id);
      setAttachmentsByScope((prev) => ({ ...prev, [draftScope]: [] }));
      await bridge.sendPrompt(task.id, prompt, attachments);
    } catch (err) {
      reportError(err);
    }
  };

  const handleSendPrompt = async (
    taskId: string,
    prompt: string,
    attachments: PromptAttachment[] = []
  ) => {
    setUiError(null);
    const taskScope = activeAccount ? `${activeAccount.id}::${taskId}` : null;
    try {
      if (taskScope && attachments.length > 0) {
        setAttachmentsByScope((prev) => ({ ...prev, [taskScope]: [] }));
      }
      await window.multigravity?.sendPrompt(taskId, prompt, attachments);
    } catch (err) {
      reportError(err);
    }
  };

  const handleStopTask = async (taskId: string) => {
    setUiError(null);
    try {
      await window.multigravity?.stopTask(taskId);
    } catch (err) {
      reportError(err);
    }
  };

  const activeTask = activeAccount
    ? activeTaskId
      ? (activeTasks.find((t) => t.id === activeTaskId) ?? null)
      : null
    : null;
  const activeChangeSet = activeTaskId ? (changeSetsByTask[activeTaskId] ?? null) : null;

  const handleOpenDiff = async (taskId: string) => {
    setActiveScreen('diff');
    if (window.multigravity) {
      try {
        const cs = await window.multigravity.getTaskDiff(taskId);
        setChangeSetForTask(taskId, cs);
      } catch (err) {
        reportError(err);
      }
    }
  };

  const compatDialogOpen = Boolean(
    engineHealth?.installed && !engineHealth.compatible && !compatDismissed
  );
  const anyModalOpen = shortcutsOpen || Boolean(pendingTrust) || compatDialogOpen;

  useKeyboardNavigation({
    accounts,
    activeAccountId,
    activeTaskId,
    activeScreen,
    shortcutsOpen,
    modalOpen: anyModalOpen,
    pendingApprovals: activeApprovals,
    onSelectAccount: selectAccount,
    onNavigate: setActiveScreen,
    onOpenDiff: (taskId) => void handleOpenDiff(taskId),
    onToggleShortcutsHelp: () => setShortcutsOpen((prev) => !prev),
    onCloseShortcutsHelp: () => setShortcutsOpen(false),
    onCloseModals: () => {
      setShortcutsOpen(false);
      setPendingTrust(null);
      setCompatDismissed(true);
    },
    onRespondToApproval: (approvalId, approved) => {
      void window.multigravity?.respondToApproval(approvalId, approved).catch(reportError);
    },
  });

  return (
    <AppShell
      railContent={
        <AccountRail
          accounts={accounts}
          projectsByAccount={projectsByAccount}
          tasksByAccount={tasksByAccount}
          activeAccountId={activeAccountId}
          activeProjectByAccount={activeProjectByAccount}
          activeTaskId={activeTaskId}
          activeScreen={activeScreen}
          onSelectAccount={selectAccount}
          onSelectFolder={selectFolder}
          onConnectFolder={(accId) => void handleConnectFolderForAccount(accId)}
          onDisconnectFolder={(accId, fp) => void handleDisconnectAccountFolder(accId, fp)}
          onSelectTask={selectTask}
          onNewTask={selectNewTask}
          onNewTaskInFolder={selectNewTaskInFolder}
          onNavigate={setActiveScreen}
        />
      }
      topbarContent={
        <>
          <div className="mg-topbar-breadcrumb">
            {activeScreen === 'accounts' ? (
              <strong>Accounts &amp; Settings</strong>
            ) : activeScreen === 'overview' ? (
              <strong>Multi-Account Overview</strong>
            ) : activeAccount ? (
              <>
                <span>{activeAccount.label}</span>
                {(activeTask?.projectFolder ?? activeProjectPath) && (
                  <>
                    <span className="mg-breadcrumb-sep" aria-hidden="true">
                      /
                    </span>
                    <span className="mg-topbar-folder">
                      {(activeTask?.projectFolder ?? activeProjectPath ?? '')
                        .split(/[\\/]/)
                        .filter(Boolean)
                        .pop()}
                    </span>
                  </>
                )}
                <span className="mg-breadcrumb-sep" aria-hidden="true">
                  /
                </span>
                <strong>{activeTask ? activeTask.title : 'New Task'}</strong>
                {activeScreen === 'diff' && (
                  <>
                    <span className="mg-breadcrumb-sep" aria-hidden="true">
                      /
                    </span>
                    <span>Diff Review</span>
                  </>
                )}
                {activeScreen === 'editor' && (
                  <>
                    <span className="mg-breadcrumb-sep" aria-hidden="true">
                      /
                    </span>
                    <span>Code Editor</span>
                  </>
                )}
              </>
            ) : (
              <strong>{APP_NAME}</strong>
            )}
          </div>
          <div className="mg-topbar-right">
            <StatusBadge status={engineHealth?.compatible ? 'done' : 'idle'} compact />
            <span data-testid="ipc-status" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {booted
                ? engineHealth?.installed
                  ? `agy ${engineHealth.version ?? 'unknown'}`
                  : 'agy CLI missing'
                : 'Connecting...'}
            </span>
            <button
              type="button"
              className="mg-btn mg-btn--ghost"
              style={{ padding: '4px 8px', fontSize: 12 }}
              aria-label="Keyboard shortcuts (Cmd+/)"
              onClick={() => setShortcutsOpen(true)}
            >
              Shortcuts
            </button>
          </div>
        </>
      }
    >
      {uiError && (
        <div
          className="mg-callout mg-callout--danger"
          role="alert"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <span>{uiError}</span>
          <button
            type="button"
            className="mg-btn"
            aria-label="Dismiss error"
            onClick={() => setUiError(null)}
          >
            Dismiss
          </button>
        </div>
      )}
      {activeScreen === 'accounts' ? (
        <AccountsSettings
          accounts={accounts}
          engineHealth={engineHealth}
          settings={settings}
          updateState={updateState}
          onUpdateSettings={async (patch) => {
            await window.multigravity?.updateSettings(patch);
            if ('customAgyPath' in patch) {
              await window.multigravity?.getEngineHealth();
            }
          }}
          onCheckForUpdates={async () => {
            const next = await window.multigravity?.checkForUpdates();
            if (next) setUpdateState(next);
          }}
          onDownloadUpdate={async () => {
            await window.multigravity?.downloadUpdate();
          }}
          onInstallUpdate={async () => {
            await window.multigravity?.installUpdate();
          }}
          onExportDiagnostics={async () => {
            const res = await window.multigravity?.exportDiagnosticBundle();
            return res?.savedPath ?? null;
          }}
          pairedDevices={pairedDevices}
          remoteStatus={remoteStatus}
          onCreatePairing={async (relayUrl) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.createPairingSession({ relayUrl });
          }}
          onConnectRelay={async (relayUrl) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            const status = await bridge.connectRemoteRelay(relayUrl);
            setRemoteStatus(status);
          }}
          onDisconnectRelay={async () => {
            const bridge = window.multigravity;
            if (!bridge) return;
            const status = await bridge.disconnectRemoteRelay();
            setRemoteStatus(status);
          }}
          onStartDirectRemote={async (bindHost) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            const status = await bridge.startDirectRemote(bindHost);
            setRemoteStatus(status);
          }}
          onStopDirectRemote={async () => {
            const bridge = window.multigravity;
            if (!bridge) return;
            const status = await bridge.stopDirectRemote();
            setRemoteStatus(status);
          }}
          onRenamePairedDevice={async (deviceId, label) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            await bridge.renamePairedDevice(deviceId, label);
            setPairedDevices(await bridge.listPairedDevices());
          }}
          onUpdatePairedDeviceTtl={async (deviceId, ttlMs) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            await bridge.updatePairedDeviceTtl(deviceId, ttlMs);
            setPairedDevices(await bridge.listPairedDevices());
          }}
          onRevokePairedDevice={async (deviceId) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            await bridge.revokePairedDevice(deviceId);
            setPairedDevices(await bridge.listPairedDevices());
          }}
          onAddAccount={async (label) => {
            if (!window.multigravity) return;
            const created = await window.multigravity.addAccount(label);
            selectAccount(created.id);
          }}
          onRenameAccount={async (accountId, label) => {
            await window.multigravity?.renameAccount(accountId, label);
          }}
          onReauthAccount={async (accountId) => {
            await window.multigravity?.reauthAccount(accountId);
          }}
          onRemoveAccount={async (accountId) => {
            await window.multigravity?.removeAccount(accountId);
          }}
        />
      ) : activeScreen === 'overview' ? (
        <OverviewScreen
          accounts={accounts}
          tasksByAccount={tasksByAccount}
          activeTaskByAccount={activeTaskByAccount}
          usageByTask={usageByTask}
          accountTokensByAccount={accountTokensByAccount}
          queueByAccount={queueByAccount}
          presets={presets}
          onSavePreset={async (name) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            try {
              const slots: WorkspacePresetSlot[] = accounts.map((acc) => {
                const accTasks = tasksByAccount[acc.id] ?? [];
                const taskId = activeTaskByAccount[acc.id] ?? accTasks[0]?.id ?? null;
                const task = accTasks.find((t) => t.id === taskId) ?? accTasks[0];
                const folders = taskId
                  ? (foldersByTask[taskId] ?? foldersByAccount[acc.id] ?? [])
                  : (foldersByAccount[acc.id] ?? []);
                return {
                  accountId: acc.id,
                  title: `${name} (${acc.label})`,
                  model: task?.model ?? 'gemini-4-hydrogen',
                  effort: task?.effort ?? 'medium',
                  folders: folders.map((f) => ({
                    folderPath: f.folderPath,
                    mode: f.mode,
                    ignorePatterns: f.ignorePatterns,
                  })),
                };
              });
              await bridge.saveWorkspacePreset({ name, slots });
              setPresets(await bridge.listWorkspacePresets());
            } catch (err) {
              reportError(err);
            }
          }}
          onLaunchPreset={async (presetId) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            try {
              const created = await bridge.launchWorkspacePreset(presetId);
              const first = created[0];
              if (first) {
                selectAccount(first.accountId);
                selectTask(first.accountId, first.id);
                setActiveScreen('task');
              }
            } catch (err) {
              reportError(err);
            }
          }}
          onDeletePreset={async (presetId) => {
            const bridge = window.multigravity;
            if (!bridge) return;
            try {
              await bridge.deleteWorkspacePreset(presetId);
              setPresets(await bridge.listWorkspacePresets());
            } catch (err) {
              reportError(err);
            }
          }}
          onOpenAccount={(accountId) => {
            selectAccount(accountId);
            setActiveScreen('task');
          }}
          onStopTask={handleStopTask}
          onReorderQueue={async (accountId, orderedIds) => {
            await window.multigravity?.reorderQueuedTasks(accountId, orderedIds);
          }}
          onRemoveQueued={async (accountId, itemId) => {
            await window.multigravity?.removeQueuedTask(accountId, itemId);
          }}
        />
      ) : activeAccount && activeScreen === 'editor' && activeTask ? (
        <WorkspaceCodeEditor
          taskTitle={activeTask.title}
          files={editorFiles}
          tabs={editorTabs}
          activeFileId={activeEditorFileId}
          saving={editorSaving}
          onBack={() => setActiveScreen('task')}
          onSelectFile={async (file) => {
            if (editorTabs.some((t) => t.fileId === file.id)) {
              setActiveEditorFileId(file.id);
              return;
            }
            try {
              const content =
                (await window.multigravity?.readTaskEditorFile(
                  activeTask.id,
                  file.rootFolderPath,
                  file.relativePath
                )) ?? '';
              setEditorTabs((prev) => [
                ...prev,
                {
                  fileId: file.id,
                  rootFolderPath: file.rootFolderPath,
                  relativePath: file.relativePath,
                  content,
                  savedContent: content,
                  readOnly: file.readOnly,
                },
              ]);
              setActiveEditorFileId(file.id);
            } catch (err) {
              reportError(err);
            }
          }}
          onSelectTab={(fileId) => setActiveEditorFileId(fileId)}
          onCloseTab={(fileId) => {
            const remaining = editorTabs.filter((t) => t.fileId !== fileId);
            setEditorTabs(remaining);
            setActiveEditorFileId((prev) =>
              prev === fileId ? (remaining[0]?.fileId ?? null) : prev
            );
          }}
          onChangeContent={(fileId, content) => {
            setEditorTabs((prev) => prev.map((t) => (t.fileId === fileId ? { ...t, content } : t)));
          }}
          onSaveFile={async (fileId) => {
            const tab = editorTabs.find((t) => t.fileId === fileId);
            if (!tab || tab.readOnly || !window.multigravity) return;
            setEditorSaving(true);
            try {
              const updatedCs = await window.multigravity.writeTaskEditorFile(
                activeTask.id,
                tab.rootFolderPath,
                tab.relativePath,
                tab.content
              );
              setEditorTabs((prev) =>
                prev.map((t) => (t.fileId === fileId ? { ...t, savedContent: t.content } : t))
              );
              if (updatedCs) {
                setChangeSetForTask(activeTask.id, updatedCs);
              }
            } catch (err) {
              reportError(err);
            } finally {
              setEditorSaving(false);
            }
          }}
        />
      ) : activeAccount && activeScreen === 'diff' && activeTask ? (
        <DiffReview
          taskTitle={activeTask.title}
          changeSet={activeChangeSet}
          onBack={() => setActiveScreen('task')}
          onRefresh={async () => {
            if (!window.multigravity) return;
            const cs = await window.multigravity.getTaskDiff(activeTask.id);
            setChangeSetForTask(activeTask.id, cs);
          }}
          onReview={async (changeSetId, decision, comment) => {
            if (!window.multigravity) return;
            const updated = await window.multigravity.reviewTaskDiff(
              changeSetId,
              decision,
              comment
            );
            setChangeSetForTask(activeTask.id, updated);
            if (decision === 'changes_requested' && comment) {
              setActiveScreen('task');
              await window.multigravity.sendPrompt(
                activeTask.id,
                `Please address these review comments:\n${comment}`
              );
            }
          }}
        />
      ) : activeAccount && activeScreen === 'task' ? (
        <TaskView
          account={activeAccount}
          tasks={activeTasks}
          activeTaskId={activeTaskId}
          messages={activeMessages}
          models={activeModels}
          refreshingModels={refreshingModels}
          taskUsage={activeUsage}
          accountTotalTokens={activeAccountTokens}
          queuedItems={activeQueue}
          pendingApprovals={activeApprovals}
          changeSet={activeChangeSet}
          draftFolders={activeDraftFolders}
          draftAttachments={activeAttachments}
          folderFiles={activeFolderFiles}
          defaultPermissionMode={settings.permissionMode ?? 'default'}
          onRefreshModels={() => void handleRefreshModels()}
          onUpdateTaskModelAndEffort={handleUpdateTaskModelAndEffort}
          onUpdatePermissionMode={handleUpdatePermissionMode}
          onOpenExternalUrl={async (url) => {
            await window.multigravity?.openExternalUrl?.(url);
          }}
          onDropFolders={async (folderPaths) => {
            await queueFolderTrustCheck(activeAccount.id, folderPaths);
          }}
          onPickFiles={handlePickFiles}
          onDropOrPasteFiles={(items) => {
            if (attachmentScopeKey) appendAttachmentsToScope(attachmentScopeKey, items);
          }}
          onRemoveAttachment={(attachmentId) => {
            if (!attachmentScopeKey) return;
            setAttachmentsByScope((prev) => ({
              ...prev,
              [attachmentScopeKey]: (prev[attachmentScopeKey] ?? []).filter(
                (a) => a.id !== attachmentId
              ),
            }));
          }}
          onRequestFolderFiles={handleRequestFolderFiles}
          onEnqueueTask={async (prompt, model, effort) => {
            if (!window.multigravity) return;
            setUiError(null);
            try {
              await window.multigravity.enqueueTask({
                accountId: activeAccount.id,
                title: prompt.slice(0, 48),
                prompt,
                model,
                effort,
                projectFolder: activeProjectPath ?? activeDraftFolders[0]?.folderPath ?? null,
                folders: activeDraftFolders.map((f) => ({
                  folderPath: f.folderPath,
                  mode: f.mode,
                  ignorePatterns: f.ignorePatterns,
                })),
              });
            } catch (err) {
              reportError(err);
            }
          }}
          onReorderQueue={async (orderedIds) => {
            try {
              await window.multigravity?.reorderQueuedTasks(activeAccount.id, orderedIds);
            } catch (err) {
              reportError(err);
            }
          }}
          onRemoveQueued={async (itemId) => {
            try {
              await window.multigravity?.removeQueuedTask(activeAccount.id, itemId);
            } catch (err) {
              reportError(err);
            }
          }}
          onRespondToApproval={async (approvalId, approved, editedCommand) => {
            try {
              await window.multigravity?.respondToApproval(approvalId, approved, editedCommand);
            } catch (err) {
              reportError(err);
            }
          }}
          onPickFolders={handlePickFolders}
          onToggleFolderMode={handleToggleFolderMode}
          onUpdateFolderIgnore={handleUpdateFolderIgnore}
          onRemoveFolder={handleRemoveFolder}
          onSelectTask={(taskId) => selectTask(activeAccount.id, taskId)}
          onNewTask={() => selectNewTask(activeAccount.id)}
          onOpenDiff={(taskId) => void handleOpenDiff(taskId)}
          onOpenEditor={async (taskId) => {
            try {
              setEditorTabs([]);
              setActiveEditorFileId(null);
              const files = (await window.multigravity?.listTaskEditorFiles(taskId)) ?? [];
              setEditorFiles(files);
              setActiveScreen('editor');
            } catch (err) {
              reportError(err);
            }
          }}
          onExportTask={async (taskId, format) => {
            const res = await window.multigravity?.exportTaskHistory(taskId, {
              format,
              includeDiff: true,
              includeUsage: true,
            });
            return res?.savedPath ?? null;
          }}
          onCreateAndSend={handleCreateAndSend}
          onSendPrompt={handleSendPrompt}
          onStopTask={handleStopTask}
        />
      ) : (
        <section>
          <h1 style={{ marginTop: 0 }}>Welcome to {APP_NAME}</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Add a Google AI Pro account from Accounts to start running parallel agent tasks.
          </p>
        </section>
      )}
      <EngineCompatibilityModal
        engineHealth={engineHealth}
        dismissed={compatDismissed}
        onDismiss={() => setCompatDismissed(true)}
        onOpenAccounts={() => {
          setCompatDismissed(true);
          setActiveScreen('accounts');
        }}
      />
      <WorkspaceTrustDialog
        candidates={pendingTrust?.candidates ?? []}
        onCancel={() => setPendingTrust(null)}
        onConfirm={(mode, rememberTrust) => {
          if (!pendingTrust) return;
          void connectTrustedFolders(pendingTrust.accountId, pendingTrust.candidates, mode);
          if (rememberTrust) {
            const nextTrusted = Array.from(
              new Set([
                ...(settings.trustedFolders ?? []),
                ...pendingTrust.candidates.map((c) => c.folderPath),
              ])
            );
            void window.multigravity?.updateSettings({ trustedFolders: nextTrusted });
          }
          setPendingTrust(null);
        }}
      />
      <ShortcutHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </AppShell>
  );
}
