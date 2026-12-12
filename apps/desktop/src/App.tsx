import { useEffect, useState } from 'react';
import {
  APP_NAME,
  DEFAULT_MODEL_ID,
  getErrorMessage,
  getFolderDisplayName,
  summarizeChatTitle,
  type Account,
  type AccountIdentity,
  type EffortLevel,
  type LocalPermissionMode,
  type PromptAttachment,
  type WorkspacePresetSlot,
} from '@multigravity/shared';
import { AccountRail } from './components/AccountRail';
import { AccountsSettings } from './components/AccountsSettings';
import { AntigravityAppStartup } from './components/AntigravityAppStartup';
import { AppShell } from './components/AppShell';
import { ConversationHistoryScreen } from './components/ConversationHistoryScreen';
import { DiffReview } from './components/DiffReview';
import { EngineCompatibilityModal } from './components/EngineCompatibilityModal';
import { OverviewScreen } from './components/OverviewScreen';
import { AutomationsScreen } from './components/AutomationsScreen';
import { PluginsScreen } from './components/PluginsScreen';
import { SkillsScreen } from './components/SkillsScreen';
import { ShortcutHelpModal } from './components/ShortcutHelpModal';
import { SettingsModal } from './components/settings/SettingsModal';
import { TaskView } from './components/TaskView';
import { WelcomeSignInScreen } from './components/WelcomeSignInScreen';
import { WorkspaceCodeEditor } from './components/WorkspaceCodeEditor';
import { WorkspaceTrustDialog } from './components/WorkspaceTrustDialog';
import { useEditorAndRemoteState } from './hooks/useEditorAndRemoteState';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useWorkspaceAttachments } from './hooks/useWorkspaceAttachments';
import { useAppStore } from './store/appStore';
import { useBridgeEvents } from './store/useBridgeEvents';
import { applyAppearanceSettings } from './lib/themeEngine';

export function App() {
  useBridgeEvents();

  const booted = useAppStore((s) => s.booted);
  const engineHealth = useAppStore((s) => s.engineHealth);
  const settings = useAppStore((s) => s.settings);

  useEffect(() => {
    applyAppearanceSettings(settings.appearance);
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSchemeChange = () => applyAppearanceSettings(settings.appearance);
    mq.addEventListener?.('change', onSchemeChange);
    return () => {
      mq.removeEventListener?.('change', onSchemeChange);
    };
  }, [settings.appearance]);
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
  const [accountIdentities, setAccountIdentities] = useState<Record<string, AccountIdentity>>({});
  const queueByAccount = useAppStore((s) => s.queueByAccount);
  const approvalsById = useAppStore((s) => s.approvalsById);
  const activeAccountId = useAppStore((s) => s.activeAccountId);
  const activeProjectByAccount = useAppStore((s) => s.activeProjectByAccount);
  const activeTaskByAccount = useAppStore((s) => s.activeTaskByAccount);
  const activeScreen = useAppStore((s) => s.activeScreen);
  const screenHistory = useAppStore((s) => s.screenHistory);
  const screenHistoryIndex = useAppStore((s) => s.screenHistoryIndex);
  const selectAccount = useAppStore((s) => s.selectAccount);
  const selectFolder = useAppStore((s) => s.selectFolder);
  const selectTask = useAppStore((s) => s.selectTask);
  const selectNewTask = useAppStore((s) => s.selectNewTask);
  const selectNewTaskInFolder = useAppStore((s) => s.selectNewTaskInFolder);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const goBackScreen = useAppStore((s) => s.goBackScreen);
  const goForwardScreen = useAppStore((s) => s.goForwardScreen);
  const setMessagesForTask = useAppStore((s) => s.setMessagesForTask);
  const setModelsForAccount = useAppStore((s) => s.setModelsForAccount);
  const setChangeSetForTask = useAppStore((s) => s.setChangeSetForTask);
  const setTaskUsage = useAppStore((s) => s.setTaskUsage);
  const setAccountTotalTokens = useAppStore((s) => s.setAccountTotalTokens);
  const setQueueForAccount = useAppStore((s) => s.setQueueForAccount);
  const setSettings = useAppStore((s) => s.setSettings);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [compatDismissed, setCompatDismissed] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);

  const clearError = () => setUiError(null);
  const reportError = (err: unknown) => {
    setUiError(getErrorMessage(err));
  };

  const accounts = accountOrder
    .map((id) => accountsById[id])
    .filter((a): a is Account => Boolean(a));
  const accountIdsKey = accounts.map((a) => a.id).join(',');
  useEffect(() => {
    if (activeScreen !== 'accounts') return;
    let cancelled = false;
    void window.multigravity
      ?.listAccountIdentities()
      .then((map) => {
        if (!cancelled) setAccountIdentities(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeScreen, accountIdsKey]);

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
  const {
    foldersByAccount,
    foldersByTask,
    activeDraftFolders,
    attachmentScopeKey,
    activeAttachments,
    activeFolderFiles,
    pendingTrust,
    setPendingTrust,
    connectTrustedFolders,
    queueFolderTrustCheck,
    handleConnectFolderForAccount,
    handlePickFolders,
    handleToggleFolderMode,
    handleUpdateFolderIgnore,
    handleRemoveFolder,
    handleDisconnectAccountFolder,
    appendAttachmentsToScope,
    removeAttachment,
    clearScopeAttachments,
    handlePickFiles,
    handleRequestFolderFiles,
  } = useWorkspaceAttachments({
    activeAccount,
    activeProjects,
    activeTaskId,
    activeProjectPath,
    trustedFolders: settings.trustedFolders ?? [],
    selectFolder,
    selectNewTaskInFolder,
    setActiveScreen,
    clearError,
    reportError,
  });

  const {
    pairedDevices,
    setPairedDevices,
    remoteStatus,
    setRemoteStatus,
    presets,
    setPresets,
    editorFiles,
    editorTabs,
    activeEditorFileId,
    setActiveEditorFileId,
    editorSaving,
    openEditorForTask,
    selectEditorFile,
    closeEditorTab,
    changeEditorTabContent,
    saveEditorTab,
  } = useEditorAndRemoteState({
    activeScreen,
    activeTaskId,
    reportError,
    setActiveScreen,
    setChangeSetForTask,
  });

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
    usageByTask,
    changeSetsByTask,
    setMessagesForTask,
    setChangeSetForTask,
    setTaskUsage,
    setAccountTotalTokens,
  ]);

  const applyEventBatch = useAppStore((s) => s.applyEventBatch);

  const handleRefreshModels = async () => {
    const bridge = window.multigravity;
    if (!bridge || !activeAccount || refreshingModels) return;
    setRefreshingModels(true);
    setUiError(null);
    try {
      const models = await bridge.refreshAccountModels(activeAccount.id);
      setModelsForAccount(activeAccount.id, models);
    } catch (err) {
      reportError(err);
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
      reportError(err);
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
      reportError(err);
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
        title: summarizeChatTitle(prompt),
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
      clearScopeAttachments(draftScope);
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
        clearScopeAttachments(taskScope);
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

  const allProjects = accounts.flatMap((acc) => projectsByAccount[acc.id] ?? []);
  const allTasks = accounts.flatMap((acc) => tasksByAccount[acc.id] ?? []);

  const compatDialogOpen = Boolean(
    engineHealth?.installed && !engineHealth.compatible && !compatDismissed
  );
  const anyModalOpen =
    settingsOpen ||
    shortcutsOpen ||
    Boolean(pendingTrust) ||
    compatDialogOpen ||
    !booted ||
    accounts.length === 0;

  useKeyboardNavigation({
    accounts,
    activeAccountId,
    activeTaskId,
    activeScreen,
    shortcutsOpen,
    modalOpen: anyModalOpen,
    shortcutOverrides: settings.shortcuts,
    pendingApprovals: activeApprovals,
    onSelectAccount: selectAccount,
    onNavigate: setActiveScreen,
    onOpenSettings: () => setSettingsOpen(true),
    onNewConversation: () => {
      if (activeAccount) {
        selectNewTask(activeAccount.id);
      }
      setActiveScreen('task');
    },
    onGoBack: goBackScreen,
    onGoForward: goForwardScreen,
    onOpenDiff: (taskId) => void handleOpenDiff(taskId),
    onToggleShortcutsHelp: () => setShortcutsOpen((prev) => !prev),
    onCloseShortcutsHelp: () => setShortcutsOpen(false),
    onCloseModals: () => {
      setSettingsOpen(false);
      setShortcutsOpen(false);
      setPendingTrust(null);
      setCompatDismissed(true);
    },
    onRespondToApproval: (approvalId, approved) => {
      void window.multigravity?.respondToApproval(approvalId, approved).catch(reportError);
    },
  });

  if (!booted) {
    return (
      <main className="mg-boot-splash" data-testid="boot-splash" aria-label={`Loading ${APP_NAME}`}>
        <div className="mg-welcome-aurora" aria-hidden="true" />
      </main>
    );
  }

  if (accounts.length === 0) {
    return (
      <WelcomeSignInScreen
        engineHealth={engineHealth}
        customAgyPath={settings.customAgyPath ?? null}
        onSignIn={async (authMethod) => {
          const bridge = window.multigravity;
          if (!bridge) throw new Error('Desktop bridge unavailable');
          const created = await bridge.addAccount(undefined, { authMethod });
          applyEventBatch([{ type: 'account:updated', account: created }]);
          selectAccount(created.id);
          setActiveScreen('task');
        }}
        onCancelSignIn={async () => {
          await window.multigravity?.cancelAccountAuth?.();
        }}
        onRecheckEngine={async () => {
          const health = await window.multigravity?.getEngineHealth();
          if (health) applyEventBatch([{ type: 'engine:health', engineHealth: health }]);
        }}
        onSaveCustomAgyPath={async (customPath) => {
          const next = await window.multigravity?.updateSettings({ customAgyPath: customPath });
          if (next) setSettings(next);
          const health = await window.multigravity?.getEngineHealth();
          if (health) applyEventBatch([{ type: 'engine:health', engineHealth: health }]);
        }}
        onOpenExternalUrl={async (url) => {
          await window.multigravity?.openExternalUrl?.(url);
        }}
      />
    );
  }

  return (
    <AppShell
      canGoBack={screenHistoryIndex > 0}
      canGoForward={screenHistoryIndex < screenHistory.length - 1}
      onGoBack={goBackScreen}
      onGoForward={goForwardScreen}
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
          taskActions={{
            rename: (taskId, title) => window.multigravity?.renameTask(taskId, title),
            setPinned: (taskId, pinned) => window.multigravity?.setTaskPinned(taskId, pinned),
            setArchived: (taskId, archived) =>
              window.multigravity?.setTaskArchived(taskId, archived),
            remove: (taskId) => window.multigravity?.deleteTask(taskId),
          }}
          onNewTask={selectNewTask}
          onNewTaskInFolder={selectNewTaskInFolder}
          onNavigate={setActiveScreen}
          onOpenSettings={() => setSettingsOpen(true)}
          settingsOpen={settingsOpen}
        />
      }
      topbarContent={
        <>
          <div className="mg-topbar-breadcrumb">
            {activeScreen === 'history' ? (
              <strong>Conversation History</strong>
            ) : activeScreen === 'scheduled' ? (
              <strong>Automations</strong>
            ) : activeScreen === 'skills' ? (
              <strong>Skills</strong>
            ) : activeScreen === 'plugins' ? (
              <strong>Plugins</strong>
            ) : activeScreen === 'accounts' ? (
              <strong>Accounts &amp; Settings</strong>
            ) : activeScreen === 'overview' ? (
              <strong>Multi-Account Overview</strong>
            ) : activeAccount ? (
              <>
                <span className="mg-topbar-folder">
                  {getFolderDisplayName(activeTask?.projectFolder ?? activeProjectPath ?? '') ||
                    'General'}
                </span>
                <span className="mg-breadcrumb-sep" aria-hidden="true">
                  /
                </span>
                <strong className="mg-topbar-chat" title={activeTask?.title}>
                  {activeTask ? activeTask.title : 'New chat'}
                </strong>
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
            {settings.interfaceLayout !== 'knowledge' &&
              activeAccount &&
              activeTask &&
              activeScreen === 'task' && (
                <>
                  <button
                    type="button"
                    className="mg-btn mg-btn--ghost mg-btn--compact"
                    onClick={() => void openEditorForTask(activeTask.id)}
                  >
                    Code Editor
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn--ghost mg-btn--compact"
                    onClick={() => void handleOpenDiff(activeTask.id)}
                  >
                    Review Diff
                  </button>
                </>
              )}
            {/* Engine version stays available to assistive tech and Settings > Application */}
            <span data-testid="ipc-status" className="mg-visually-hidden">
              {booted
                ? engineHealth?.installed
                  ? `agy ${engineHealth.version ?? 'unknown'}`
                  : 'agy CLI missing'
                : 'Connecting...'}
            </span>
          </div>
        </>
      }
    >
      {uiError && (
        <div className="mg-callout mg-callout--danger mg-ui-error-banner" role="alert">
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
      {activeScreen === 'history' ? (
        <ConversationHistoryScreen
          accounts={accounts}
          tasksByAccount={tasksByAccount}
          onOpenTask={(accountId, taskId) => {
            selectAccount(accountId);
            selectTask(accountId, taskId);
            setActiveScreen('task');
          }}
          onNewConversation={() => {
            if (activeAccount) {
              selectNewTask(activeAccount.id);
            }
            setActiveScreen('task');
          }}
        />
      ) : activeScreen === 'scheduled' ? (
        <AutomationsScreen
          accounts={accounts.map((a) => ({ id: a.id, label: a.label }))}
          folders={[
            ...new Map(
              allProjects.map((p) => [
                p.folderPath,
                p.displayName || getFolderDisplayName(p.folderPath),
              ])
            ),
          ].map(([path, label]) => ({ path, label }))}
          loadAutomations={() => window.multigravity?.listAutomations() ?? Promise.resolve([])}
          onCreate={async (input) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.createAutomation(input);
          }}
          onSetEnabled={async (id, enabled) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.updateAutomation(id, { enabled });
          }}
          onDelete={async (id) => {
            await window.multigravity?.deleteAutomation(id);
          }}
          onRunNow={async (id) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.runAutomationNow(id);
          }}
          onOpenTask={(taskId) => {
            const owner = accounts.find((acc) =>
              (tasksByAccount[acc.id] ?? []).some((t) => t.id === taskId)
            );
            if (!owner) return;
            selectAccount(owner.id);
            selectTask(owner.id, taskId);
            setActiveScreen('task');
          }}
        />
      ) : activeScreen === 'plugins' ? (
        <PluginsScreen
          accountLabels={accounts.map((a) => a.label)}
          loadPlugins={() => window.multigravity?.listPlugins() ?? Promise.resolve([])}
          loadCatalog={() => window.multigravity?.listMarketplacePlugins() ?? Promise.resolve([])}
          onInstallCatalog={async (id) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.installMarketplacePlugin(id);
          }}
          onInstall={async (target) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.installPlugin(target);
          }}
          onSetEnabled={async (name, enabled) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.setPluginEnabled(name, enabled);
          }}
          onUninstall={async (name) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.uninstallPlugin(name);
          }}
        />
      ) : activeScreen === 'skills' ? (
        <SkillsScreen
          accountCount={accounts.length}
          loadSkills={() => window.multigravity?.listSkills() ?? Promise.resolve([])}
          onInstall={async (link) => {
            const bridge = window.multigravity;
            if (!bridge) throw new Error('Desktop bridge unavailable');
            return bridge.installSkillFromGithub(link);
          }}
          onRemove={async (name) => {
            await window.multigravity?.removeSkill(name);
          }}
          onOpenExternal={(url) => void window.multigravity?.openExternalUrl?.(url)}
        />
      ) : activeScreen === 'accounts' ? (
        <AccountsSettings
          accounts={accounts}
          tasksByAccount={tasksByAccount}
          identities={accountIdentities}
          tokensByAccount={accountTokensByAccount}
          onNewChat={(accountId) => {
            selectAccount(accountId);
            selectNewTaskInFolder(accountId, null);
            setActiveScreen('task');
          }}
          onOpenTask={(accountId, taskId) => {
            selectTask(accountId, taskId);
            setActiveScreen('task');
          }}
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
          onAddAccount={async (label, authMethod) => {
            if (!window.multigravity) return;
            const created = await window.multigravity.addAccount(label, { authMethod });
            applyEventBatch([{ type: 'account:updated', account: created }]);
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
                  model: task?.model ?? DEFAULT_MODEL_ID,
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
          onSelectFile={selectEditorFile}
          onSelectTab={(fileId) => setActiveEditorFileId(fileId)}
          onCloseTab={closeEditorTab}
          onChangeContent={changeEditorTabContent}
          onSaveFile={saveEditorTab}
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
          accounts={accounts}
          onSelectAccount={selectAccount}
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
          interfaceLayout={settings.interfaceLayout ?? 'engineering'}
          queuedMessageBehavior={settings.queuedMessageBehavior ?? 'queue'}
          sendMessageKey={settings.sendMessageKey ?? 'enter'}
          conversationSteps={settings.appearance?.conversationSteps ?? 'default'}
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
          onRemoveAttachment={removeAttachment}
          onRequestFolderFiles={handleRequestFolderFiles}
          onEnqueueTask={async (prompt, model, effort) => {
            if (!window.multigravity) return;
            setUiError(null);
            try {
              await window.multigravity.enqueueTask({
                accountId: activeAccount.id,
                title: summarizeChatTitle(prompt),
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
          onOpenDiff={(taskId) => void handleOpenDiff(taskId)}
          onCreateAndSend={handleCreateAndSend}
          onSendPrompt={handleSendPrompt}
          onStopTask={handleStopTask}
        />
      ) : (
        <AntigravityAppStartup
          defaultPermissionMode={settings.permissionMode ?? 'default'}
          onAddAccount={() => setActiveScreen('accounts')}
          onUpdatePermissionMode={(mode) => handleUpdatePermissionMode(mode, null)}
          onOpenExternalUrl={async (url) => {
            await window.multigravity?.openExternalUrl?.(url);
          }}
        />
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
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        appVersion={updateState?.currentVersion ?? '0.1.0'}
        accounts={accounts}
        activeAccount={activeAccount}
        projects={allProjects}
        tasks={allTasks}
        modelsByAccount={modelsByAccount}
        engineHealth={engineHealth}
        updateState={updateState}
        pairedDevices={pairedDevices}
        remoteStatus={remoteStatus}
        onUpdateSettings={async (patch) => {
          const next = await window.multigravity?.updateSettings(patch);
          if (next) setSettings(next);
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
        onOpenNotificationPreferences={async () => {
          await window.multigravity?.openNotificationPreferences?.();
        }}
        onOpenExternalUrl={async (url) => {
          await window.multigravity?.openExternalUrl?.(url);
        }}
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
        onAddAccount={async (label, authMethod) => {
          if (!window.multigravity) return;
          const created = await window.multigravity.addAccount(label, { authMethod });
          applyEventBatch([{ type: 'account:updated', account: created }]);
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
        onRefreshModels={async (accountId) => {
          const refreshed = await window.multigravity?.refreshAccountModels(accountId);
          if (refreshed) setModelsForAccount(accountId, refreshed);
        }}
        onConnectProjectFolder={async (accountId) => {
          await handleConnectFolderForAccount(accountId);
        }}
        onDisconnectProjectFolder={async (accountId, folderPath) => {
          await handleDisconnectAccountFolder(accountId, folderPath);
        }}
        onSelectConversation={(accountId, taskId) => {
          selectAccount(accountId);
          selectTask(accountId, taskId);
          setActiveScreen('task');
          setSettingsOpen(false);
        }}
      />
    </AppShell>
  );
}
