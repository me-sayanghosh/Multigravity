import { useEffect, useState } from 'react';
import {
  DEFAULT_IGNORE_PATTERNS,
  type Account,
  type AccountProject,
  type PromptAttachment,
  type WorkspaceFileSuggestion,
  type WorkspaceRootMode,
} from '@multigravity/shared';
import type { DraftFolderAttachment } from '../components/AttachmentPreviewStrip';
import type { PendingTrustCandidate } from '../components/WorkspaceTrustDialog';
import { mergeUniqueAttachments } from '../lib/composerAttachments';

interface UseWorkspaceAttachmentsParams {
  activeAccount: Account | null;
  activeProjects: AccountProject[];
  activeTaskId: string | null;
  activeProjectPath: string | null;
  trustedFolders: readonly string[];
  selectFolder: (accountId: string, folderPath: string) => void;
  selectNewTaskInFolder: (accountId: string, folderPath: string | null) => void;
  setActiveScreen: (screen: 'task' | 'accounts' | 'diff' | 'overview' | 'editor') => void;
  clearError: () => void;
  reportError: (err: unknown) => void;
}

/**
 * Manages draft/task folder attachments, folder trust checks, and composer file attachments.
 */
export function useWorkspaceAttachments({
  activeAccount,
  activeProjects,
  activeTaskId,
  activeProjectPath,
  trustedFolders,
  selectFolder,
  selectNewTaskInFolder,
  setActiveScreen,
  clearError,
  reportError,
}: UseWorkspaceAttachmentsParams) {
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
  const [pendingTrust, setPendingTrust] = useState<{
    accountId: string;
    candidates: PendingTrustCandidate[];
  } | null>(null);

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
            ignorePatterns: [...DEFAULT_IGNORE_PATTERNS],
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
    if (!bridge || !activeTaskId || foldersByTask[activeTaskId]) return;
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
  }, [activeTaskId, foldersByTask]);

  const attachDraftFolders = (
    accountId: string,
    items: PendingTrustCandidate[],
    mode: WorkspaceRootMode
  ) => {
    setFoldersByAccount((prev) => {
      const existing = prev[accountId] ?? [];
      const seen = new Set(existing.map((f) => f.folderPath));
      const added: DraftFolderAttachment[] = items
        .filter((item) => !seen.has(item.folderPath))
        .map((item) => ({
          folderPath: item.folderPath,
          mode,
          ignorePatterns: [...DEFAULT_IGNORE_PATTERNS],
          scan: item.scan,
        }));
      return { ...prev, [accountId]: [...existing, ...added] };
    });
  };

  const connectTrustedFolders = async (
    accountId: string,
    items: PendingTrustCandidate[],
    mode: WorkspaceRootMode
  ) => {
    clearError();
    attachDraftFolders(accountId, items, mode);
    const bridge = window.multigravity;
    if (bridge) {
      try {
        for (const item of items) {
          await bridge.connectAccountFolder(accountId, item.folderPath, mode);
        }
      } catch (err) {
        reportError(err);
      }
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
    clearError();
    try {
      const scans = await bridge
        .scanFolders(folderPaths.map((folderPath) => ({ folderPath })))
        .catch(() => []);
      const scanMap = new Map(scans.map((s) => [s.folderPath, s]));
      const trustedSet = new Set(trustedFolders);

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
    clearError();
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

  const updateAccountDraftFolder = (
    accountId: string,
    folderPath: string,
    transform: (folder: DraftFolderAttachment) => DraftFolderAttachment
  ) => {
    const currentList = foldersByAccount[accountId] ?? [];
    const baseList = currentList.some((f) => f.folderPath === folderPath)
      ? currentList
      : draftFoldersWithProject;
    setFoldersByAccount((prev) => ({
      ...prev,
      [accountId]: baseList.map((f) => (f.folderPath === folderPath ? transform(f) : f)),
    }));
  };

  const handleToggleFolderMode = (folderPath: string) => {
    if (!activeAccount) return;
    updateAccountDraftFolder(activeAccount.id, folderPath, (f) => ({
      ...f,
      mode: f.mode === 'editable' ? 'read_only' : 'editable',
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
    updateAccountDraftFolder(activeAccount.id, folderPath, (f) => ({
      ...f,
      ignorePatterns: patterns,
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
    clearError();
    try {
      await window.multigravity?.disconnectAccountFolder(accountId, folderPath);
      setFoldersByAccount((prev) => ({
        ...prev,
        [accountId]: (prev[accountId] ?? []).filter((f) => f.folderPath !== folderPath),
      }));
    } catch (err) {
      reportError(err);
    }
  };

  const appendAttachmentsToScope = (scopeKey: string, incoming: PromptAttachment[]) => {
    if (incoming.length === 0) return;
    setAttachmentsByScope((prev) => ({
      ...prev,
      [scopeKey]: mergeUniqueAttachments(prev[scopeKey] ?? [], incoming),
    }));
  };

  const removeAttachment = (attachmentId: string) => {
    if (!attachmentScopeKey) return;
    setAttachmentsByScope((prev) => ({
      ...prev,
      [attachmentScopeKey]: (prev[attachmentScopeKey] ?? []).filter((a) => a.id !== attachmentId),
    }));
  };

  const clearScopeAttachments = (scopeKey: string) => {
    setAttachmentsByScope((prev) => ({ ...prev, [scopeKey]: [] }));
  };

  const handlePickFiles = async () => {
    const bridge = window.multigravity;
    if (!bridge || !attachmentScopeKey) return;
    clearError();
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

  return {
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
  };
}
