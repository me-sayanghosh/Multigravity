import { useEffect, useState } from 'react';
import type {
  ChangeSet,
  PairedDevice,
  RemoteBridgeStatus,
  WorkspacePreset,
} from '@multigravity/shared';
import type { OpenEditorTab, WorkspaceFileEntry } from '../components/WorkspaceCodeEditor';

interface UseEditorAndRemoteStateParams {
  activeScreen: string;
  activeTaskId: string | null;
  reportError: (err: unknown) => void;
  setActiveScreen: (screen: 'task' | 'accounts' | 'diff' | 'overview' | 'editor') => void;
  setChangeSetForTask: (taskId: string, changeSet: ChangeSet | null) => void;
}

/**
 * Manages workspace code-editor tabs/files alongside paired-device remote status and presets.
 */
export function useEditorAndRemoteState({
  activeScreen,
  activeTaskId,
  reportError,
  setActiveScreen,
  setChangeSetForTask,
}: UseEditorAndRemoteStateParams) {
  const [pairedDevices, setPairedDevices] = useState<PairedDevice[]>([]);
  const [remoteStatus, setRemoteStatus] = useState<RemoteBridgeStatus>({
    connected: false,
    relayUrl: null,
  });
  const [presets, setPresets] = useState<WorkspacePreset[]>([]);
  const [editorFiles, setEditorFiles] = useState<WorkspaceFileEntry[]>([]);
  const [editorTabs, setEditorTabs] = useState<OpenEditorTab[]>([]);
  const [activeEditorFileId, setActiveEditorFileId] = useState<string | null>(null);
  const [editorSaving, setEditorSaving] = useState(false);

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

  const openEditorForTask = async (taskId: string) => {
    try {
      setEditorTabs([]);
      setActiveEditorFileId(null);
      const files = (await window.multigravity?.listTaskEditorFiles(taskId)) ?? [];
      setEditorFiles(files);
      setActiveScreen('editor');
    } catch (err) {
      reportError(err);
    }
  };

  const selectEditorFile = async (file: WorkspaceFileEntry) => {
    if (editorTabs.some((t) => t.fileId === file.id)) {
      setActiveEditorFileId(file.id);
      return;
    }
    if (!activeTaskId) return;
    try {
      const content =
        (await window.multigravity?.readTaskEditorFile(
          activeTaskId,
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
  };

  const closeEditorTab = (fileId: string) => {
    const remaining = editorTabs.filter((t) => t.fileId !== fileId);
    setEditorTabs(remaining);
    setActiveEditorFileId((prev) => (prev === fileId ? (remaining[0]?.fileId ?? null) : prev));
  };

  const changeEditorTabContent = (fileId: string, content: string) => {
    setEditorTabs((prev) => prev.map((t) => (t.fileId === fileId ? { ...t, content } : t)));
  };

  const saveEditorTab = async (fileId: string) => {
    const tab = editorTabs.find((t) => t.fileId === fileId);
    if (!tab || tab.readOnly || !activeTaskId || !window.multigravity) return;
    setEditorSaving(true);
    try {
      const updatedCs = await window.multigravity.writeTaskEditorFile(
        activeTaskId,
        tab.rootFolderPath,
        tab.relativePath,
        tab.content
      );
      setEditorTabs((prev) =>
        prev.map((t) => (t.fileId === fileId ? { ...t, savedContent: t.content } : t))
      );
      if (updatedCs) {
        setChangeSetForTask(activeTaskId, updatedCs);
      }
    } catch (err) {
      reportError(err);
    } finally {
      setEditorSaving(false);
    }
  };

  return {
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
  };
}
