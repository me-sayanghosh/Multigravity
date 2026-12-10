import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { ArrowRight, Code2, Download, FileDiff, Plus, Square } from 'lucide-react';
import {
  DEFAULT_MODEL_ID,
  getEffortLabel,
  getFolderDisplayName,
  inferAttachmentKindAndMime,
  type Account,
  type ApprovalRequestPayload,
  type ChangeSet,
  type EffortLevel,
  type LocalPermissionMode,
  type Message,
  type ModelDescriptor,
  type PromptAttachment,
  type QueuedTaskItem,
  type Task,
  type TokenMeterSnapshot,
  type WorkspaceFileSuggestion,
} from '@multigravity/shared';
import {
  createTextSnippetAttachment,
  extractClipboardFiles,
  extractDroppedFolderPaths,
  filesToPromptAttachments,
} from '../lib/composerAttachments';
import { ApprovalPromptBanner } from './ApprovalPromptBanner';
import { AntigravityWelcomeStage } from './AntigravityWelcomeStage';
import { AttachmentPreviewStrip, type DraftFolderAttachment } from './AttachmentPreviewStrip';
import { ComposerPlusMenu } from './ComposerPlusMenu';
import { LocalPermissionsPicker } from './LocalPermissionsPicker';
import { MessageStream } from './MessageStream';
import { ModelAndEffortPicker } from './ModelAndEffortPicker';
import { StatusBadge } from './StatusBadge';
import { TaskQueuePanel } from './TaskQueuePanel';
import { TokenMeter } from './TokenMeter';
import { VoiceDictationButton } from './VoiceDictationButton';
import { WorktreeModePicker, type WorkspaceExecutionMode } from './WorktreeModePicker';

interface TaskViewProps {
  account: Account;
  tasks: Task[];
  activeTaskId: string | null;
  messages: Message[];
  models?: ModelDescriptor[];
  refreshingModels?: boolean;
  taskUsage?: TokenMeterSnapshot | null;
  accountTotalTokens?: number;
  queuedItems?: QueuedTaskItem[];
  pendingApprovals?: ApprovalRequestPayload[];
  changeSet?: ChangeSet | null;
  draftFolders?: DraftFolderAttachment[];
  draftAttachments?: PromptAttachment[];
  folderFiles?: WorkspaceFileSuggestion[];
  defaultPermissionMode?: LocalPermissionMode;
  onRefreshModels?: () => Promise<void> | void;
  onUpdateTaskModelAndEffort?: (
    taskId: string,
    model: string,
    effort: EffortLevel
  ) => Promise<void> | void;
  onUpdatePermissionMode?: (
    mode: LocalPermissionMode,
    taskId?: string | null
  ) => Promise<void> | void;
  onOpenExternalUrl?: (url: string) => Promise<void> | void;
  onEnqueueTask?: (prompt: string, model: string, effort: EffortLevel) => Promise<void> | void;
  onReorderQueue?: (orderedIds: string[]) => Promise<void> | void;
  onRemoveQueued?: (itemId: string) => Promise<void> | void;
  onRespondToApproval?: (
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ) => Promise<void> | void;
  onPickFolders?: () => Promise<void> | void;
  onDropFolders?: (folderPaths: string[]) => Promise<void> | void;
  onPickFiles?: () => Promise<void> | void;
  onDropOrPasteFiles?: (attachments: PromptAttachment[]) => void;
  onRemoveAttachment?: (attachmentId: string) => void;
  onRequestFolderFiles?: () => void;
  onToggleFolderMode?: (folderPath: string) => void;
  onUpdateFolderIgnore?: (folderPath: string, patterns: string[]) => void;
  onRemoveFolder?: (folderPath: string) => void;
  onSelectTask: (taskId: string) => void;
  onNewTask?: () => void;
  onOpenDiff?: (taskId: string) => void;
  onOpenEditor?: (taskId: string) => void;
  onExportTask?: (
    taskId: string,
    format: 'json' | 'markdown'
  ) => Promise<string | null | void> | string | null | void;
  onCreateAndSend: (
    prompt: string,
    model: string,
    effort: EffortLevel,
    attachments?: PromptAttachment[]
  ) => Promise<void> | void;
  onSendPrompt: (
    taskId: string,
    prompt: string,
    attachments?: PromptAttachment[]
  ) => Promise<void> | void;
  onStopTask: (taskId: string) => Promise<void> | void;
}

const SLASH_COMMANDS = [
  { command: '/plan', description: 'Plan carefully before making edits' },
  { command: '/compact', description: 'Summarize context to free up window space' },
  { command: '/goal', description: 'Run thoroughly until the goal is achieved' },
  { command: '/grill-me', description: 'Ask clarifying questions before acting' },
  { command: '/review', description: 'Review current diffs or code changes' },
] as const;

const LARGE_TEXT_PASTE_THRESHOLD = 12_000;

export function TaskView({
  account,
  tasks,
  activeTaskId,
  messages,
  models = [],
  refreshingModels = false,
  taskUsage = null,
  accountTotalTokens = 0,
  queuedItems = [],
  pendingApprovals = [],
  changeSet = null,
  draftFolders = [],
  draftAttachments = [],
  folderFiles = [],
  defaultPermissionMode = 'default',
  onRefreshModels,
  onUpdateTaskModelAndEffort,
  onUpdatePermissionMode,
  onOpenExternalUrl,
  onEnqueueTask,
  onReorderQueue,
  onRemoveQueued,
  onRespondToApproval,
  onPickFolders,
  onDropFolders,
  onPickFiles,
  onDropOrPasteFiles,
  onRemoveAttachment,
  onRequestFolderFiles,
  onToggleFolderMode,
  onUpdateFolderIgnore,
  onRemoveFolder,
  onSelectTask,
  onNewTask,
  onOpenDiff,
  onOpenEditor,
  onExportTask,
  onCreateAndSend,
  onSendPrompt,
  onStopTask,
}: TaskViewProps) {
  const [draft, setDraft] = useState('');
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL_ID);
  const [selectedEffort, setSelectedEffort] = useState<EffortLevel>('medium');
  const [draftPermissionMode, setDraftPermissionMode] =
    useState<LocalPermissionMode>(defaultPermissionMode);
  const [executionMode, setExecutionMode] = useState<WorkspaceExecutionMode>('worktree');
  const [submitting, setSubmitting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [usageExpanded, setUsageExpanded] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [dismissedAutocomplete, setDismissedAutocomplete] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraftPermissionMode(defaultPermissionMode);
  }, [defaultPermissionMode]);

  const activeTask = activeTaskId ? (tasks.find((t) => t.id === activeTaskId) ?? null) : null;
  const isRunning = activeTask?.state === 'running' || activeTask?.state === 'waiting_approval';
  const showQueue = queuedItems.length > 0 || queueOpen;
  const isCenteredNewConversation = !activeTask && messages.length === 0;

  useEffect(() => {
    const firstAvailable = models.find((m) => m.available);
    if (!firstAvailable) return;
    setSelectedModel((prev) => {
      const stillValid = models.some((m) => m.baseId === prev && m.available);
      return stillValid ? prev : firstAvailable.baseId;
    });
  }, [account.id, models]);

  const mentionMatch = useMemo(() => {
    if (dismissedAutocomplete) return null;
    return draft.match(/(?:^|\s)@([^\s@]*)$/);
  }, [draft, dismissedAutocomplete]);

  const slashMatch = useMemo(() => {
    if (dismissedAutocomplete) return null;
    return draft.match(/^\/([a-z-]*)$/);
  }, [draft, dismissedAutocomplete]);

  const filteredFiles = useMemo(() => {
    if (!mentionMatch) return [];
    const q = (mentionMatch[1] ?? '').toLowerCase();
    return folderFiles.filter((f) => !q || f.relativePath.toLowerCase().includes(q)).slice(0, 8);
  }, [mentionMatch, folderFiles]);

  const filteredSlash = useMemo(() => {
    if (!slashMatch) return [];
    const q = (slashMatch[1] ?? '').toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.command.slice(1).startsWith(q));
  }, [slashMatch]);

  useEffect(() => {
    if (mentionMatch) {
      onRequestFolderFiles?.();
    }
  }, [mentionMatch, onRequestFolderFiles]);

  const submitPrompt = async () => {
    const trimmed = draft.trim();
    const effectivePrompt =
      trimmed || (draftAttachments.length > 0 ? 'Please inspect the attached files.' : '');
    if (!effectivePrompt || submitting) return;
    setSubmitting(true);
    try {
      if (activeTask) {
        await onSendPrompt(activeTask.id, effectivePrompt, draftAttachments);
      } else {
        await onCreateAndSend(effectivePrompt, selectedModel, selectedEffort, draftAttachments);
      }
      setDraft('');
      setDismissedAutocomplete(false);
    } finally {
      setSubmitting(false);
    }
  };

  const applyMentionSuggestion = (suggestion: WorkspaceFileSuggestion) => {
    setDraft((prev) => prev.replace(/@([^\s@]*)$/, `@${suggestion.relativePath} `));
    setDismissedAutocomplete(false);
    if (onDropOrPasteFiles) {
      const fileName = suggestion.relativePath.split('/').pop() ?? suggestion.relativePath;
      const { kind, mimeType } = inferAttachmentKindAndMime(fileName);
      onDropOrPasteFiles([
        {
          id: `mention-${suggestion.id}`,
          name: fileName,
          filePath: suggestion.fullPath,
          mimeType,
          size: 0,
          kind,
        },
      ]);
    }
  };

  const applySlashCommand = (cmd: string) => {
    setDraft(`${cmd} `);
    setDismissedAutocomplete(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      setDismissedAutocomplete(true);
      return;
    }
    if ((e.key === 'Tab' || e.key === 'Enter') && filteredFiles.length > 0 && mentionMatch) {
      e.preventDefault();
      applyMentionSuggestion(filteredFiles[0]!);
      return;
    }
    if ((e.key === 'Tab' || e.key === 'Enter') && filteredSlash.length > 0 && slashMatch) {
      e.preventDefault();
      applySlashCommand(filteredSlash[0]!.command);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt();
    }
  };

  const handleDragOver = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draggingFiles) setDraggingFiles(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLFormElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDraggingFiles(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDraggingFiles(false);
    const getPath = window.multigravity?.getPathForFile;
    const { folderPaths, files } = extractDroppedFolderPaths(e.dataTransfer, getPath);
    if (folderPaths.length > 0 && onDropFolders && !activeTask) {
      void onDropFolders(folderPaths);
    }
    if (files.length > 0 && onDropOrPasteFiles) {
      void filesToPromptAttachments(files, getPath).then((attached) => {
        if (attached.length > 0) onDropOrPasteFiles(attached);
      });
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const getPath = window.multigravity?.getPathForFile;
    const files = extractClipboardFiles(e.clipboardData);
    if (files.length > 0 && onDropOrPasteFiles) {
      e.preventDefault();
      void filesToPromptAttachments(files, getPath).then((attached) => {
        if (attached.length > 0) onDropOrPasteFiles(attached);
      });
      return;
    }

    const plainText = e.clipboardData?.getData('text/plain') ?? '';
    if (plainText.length > LARGE_TEXT_PASTE_THRESHOLD && onDropOrPasteFiles) {
      e.preventDefault();
      onDropOrPasteFiles([createTextSnippetAttachment(plainText, 'pasted-text.txt')]);
    }
  };

  return (
    <section
      className={`mg-task-view ${isCenteredNewConversation ? 'mg-task-view--centered' : ''}`}
      aria-label={`Workspace for ${account.label}`}
    >
      <div className="mg-task-header">
        <div className="mg-task-header-left">
          <h1 className="mg-task-title">{account.label}</h1>
          <StatusBadge status={account.status} compact />
          {tasks.length > 0 && (
            <>
              <span className="mg-breadcrumb-sep" aria-hidden="true">
                /
              </span>
              <select
                aria-label="Select task"
                className="mg-select"
                value={activeTask?.id ?? ''}
                onChange={(e) => {
                  if (e.target.value) onSelectTask(e.target.value);
                  else onNewTask?.();
                }}
              >
                {activeTask === null && <option value="">New Task (Draft)</option>}
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title} ({task.state})
                  </option>
                ))}
              </select>
            </>
          )}
          <span className="mg-task-model-tag">
            {activeTask
              ? `Model: ${activeTask.model} · ${getEffortLabel(activeTask.effort)}`
              : 'New task'}
          </span>
        </div>
        <div className="mg-task-header-right">
          {tasks.length > 0 && activeTask && onNewTask && (
            <button type="button" className="mg-btn mg-btn--ghost" onClick={onNewTask}>
              <Plus size={13} aria-hidden="true" />
              <span>New Task</span>
            </button>
          )}
          {activeTask && (
            <>
              {onOpenEditor && (
                <button
                  type="button"
                  className="mg-btn mg-btn--ghost"
                  onClick={() => onOpenEditor(activeTask.id)}
                >
                  <Code2 size={13} aria-hidden="true" />
                  <span>Code Editor</span>
                </button>
              )}
              <button
                type="button"
                className="mg-btn mg-btn--ghost"
                onClick={() => onOpenDiff?.(activeTask.id)}
              >
                <FileDiff size={13} aria-hidden="true" />
                <span>Review Diff</span>
              </button>
              {onExportTask && (
                <>
                  <button
                    type="button"
                    className="mg-btn mg-btn--ghost"
                    onClick={() => {
                      setExportNotice(null);
                      void Promise.resolve(onExportTask(activeTask.id, 'markdown')).then(
                        (savedPath) => {
                          if (typeof savedPath === 'string' && savedPath) {
                            setExportNotice(`Exported Markdown to ${savedPath}`);
                          }
                        }
                      );
                    }}
                  >
                    <Download size={13} aria-hidden="true" />
                    <span>Export MD</span>
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn--ghost"
                    onClick={() => {
                      setExportNotice(null);
                      void Promise.resolve(onExportTask(activeTask.id, 'json')).then(
                        (savedPath) => {
                          if (typeof savedPath === 'string' && savedPath) {
                            setExportNotice(`Exported JSON to ${savedPath}`);
                          }
                        }
                      );
                    }}
                  >
                    <Download size={13} aria-hidden="true" />
                    <span>Export JSON</span>
                  </button>
                </>
              )}
            </>
          )}
          {activeTask && isRunning && (
            <button
              type="button"
              className="mg-btn mg-btn--danger"
              onClick={() => void onStopTask(activeTask.id)}
            >
              <Square size={12} aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>

      <ApprovalPromptBanner
        approvals={pendingApprovals}
        onRespond={(id, approved, edited) => onRespondToApproval?.(id, approved, edited)}
      />

      {exportNotice && (
        <div className="mg-callout mg-export-notice" role="status" aria-live="polite">
          {exportNotice}
        </div>
      )}

      {!isCenteredNewConversation && (
        <MessageStream
          accountLabel={account.label}
          messages={messages}
          changeSet={changeSet}
          onReviewDiff={activeTask && onOpenDiff ? () => onOpenDiff(activeTask.id) : undefined}
        />
      )}

      <div className={isCenteredNewConversation ? 'mg-ag-centered-stage' : 'mg-ag-bottom-stage'}>
        {isCenteredNewConversation && (
          <AntigravityWelcomeStage
            account={account}
            draftFolders={draftFolders}
            onPickFolders={onPickFolders}
          />
        )}
        <div className="mg-composer-dock">
          {showQueue && (queuedItems.length > 0 || onEnqueueTask) && (
            <TaskQueuePanel
              accountLabel={account.label}
              items={queuedItems}
              onEnqueue={
                onEnqueueTask
                  ? (prompt) =>
                      onEnqueueTask(
                        prompt,
                        activeTask?.model ?? selectedModel,
                        activeTask?.effort ?? selectedEffort
                      )
                  : undefined
              }
              onReorder={(orderedIds) => onReorderQueue?.(orderedIds)}
              onRemove={(itemId) => onRemoveQueued?.(itemId)}
            />
          )}

          <form
            className={`mg-composer ${draggingFiles ? 'mg-composer--dragging' : ''}`}
            onSubmit={handleSubmit}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {(filteredFiles.length > 0 || filteredSlash.length > 0) && (
              <div className="mg-mention-popover" role="listbox" aria-label="Composer suggestions">
                {filteredFiles.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    role="option"
                    aria-selected="false"
                    className="mg-mention-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyMentionSuggestion(file);
                    }}
                  >
                    <span className="mg-mention-primary">@{file.relativePath}</span>
                  </button>
                ))}
                {filteredSlash.map((item) => (
                  <button
                    key={item.command}
                    type="button"
                    role="option"
                    aria-selected="false"
                    className="mg-mention-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applySlashCommand(item.command);
                    }}
                  >
                    <span className="mg-mention-primary">{item.command}</span>
                    <span className="mg-mention-secondary">{item.description}</span>
                  </button>
                ))}
              </div>
            )}
            {draggingFiles && (
              <div className="mg-composer-drop-banner" role="status">
                Drop screenshots, files, or folders to attach
              </div>
            )}
            <AttachmentPreviewStrip
              folders={draftFolders}
              attachments={draftAttachments}
              locked={Boolean(activeTask)}
              onToggleMode={(fp) => onToggleFolderMode?.(fp)}
              onUpdateIgnorePatterns={(fp, patterns) => onUpdateFolderIgnore?.(fp, patterns)}
              onRemoveFolder={(fp) => onRemoveFolder?.(fp)}
              onRemoveAttachment={(id) => onRemoveAttachment?.(id)}
            />
            <textarea
              ref={textareaRef}
              aria-label="Prompt input"
              className="mg-textarea"
              rows={2}
              placeholder={
                !activeTask && draftFolders[0]
                  ? `Ask about ${getFolderDisplayName(draftFolders[0].folderPath)} on ${account.label}, @ to mention, / for actions`
                  : 'Ask anything, @ to mention, / for actions'
              }
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setDismissedAutocomplete(false);
              }}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
            />
            <div className="mg-composer-bottom">
              <div className="mg-composer-controls">
                <ComposerPlusMenu
                  foldersLocked={Boolean(activeTask)}
                  queuedCount={queuedItems.length}
                  onPickFiles={onPickFiles}
                  onPickFolders={onPickFolders}
                  onInsertMention={() => {
                    setDraft((prev) => (prev && !/\s$/.test(prev) ? `${prev} @` : `${prev}@`));
                    setDismissedAutocomplete(false);
                    textareaRef.current?.focus();
                  }}
                  onInsertSlash={() => {
                    setDraft('/');
                    setDismissedAutocomplete(false);
                    textareaRef.current?.focus();
                  }}
                  onToggleQueue={onEnqueueTask ? () => setQueueOpen((prev) => !prev) : undefined}
                />
                <ModelAndEffortPicker
                  models={models}
                  selectedModelId={activeTask?.model ?? selectedModel}
                  selectedEffort={activeTask?.effort ?? selectedEffort}
                  refreshing={refreshingModels}
                  onRefreshModels={onRefreshModels}
                  onViewUsage={() => setUsageExpanded((prev) => !prev)}
                  onOpenExternalUrl={onOpenExternalUrl}
                  onChange={(modelId, effort) => {
                    setSelectedModel(modelId);
                    setSelectedEffort(effort);
                    if (activeTask && onUpdateTaskModelAndEffort) {
                      void onUpdateTaskModelAndEffort(activeTask.id, modelId, effort);
                    }
                  }}
                />
              </div>
              <div className="mg-composer-actions">
                <TokenMeter
                  effort={activeTask?.effort ?? selectedEffort}
                  usage={taskUsage}
                  accountTotalFallback={accountTotalTokens}
                  expanded={usageExpanded}
                  onExpandedChange={setUsageExpanded}
                  hideTrigger
                />
                <LocalPermissionsPicker
                  mode={activeTask?.permissionMode ?? draftPermissionMode}
                  onChange={(nextMode) => {
                    setDraftPermissionMode(nextMode);
                    void onUpdatePermissionMode?.(nextMode, activeTask?.id ?? null);
                  }}
                />
                <VoiceDictationButton
                  onTranscript={(spoken) => {
                    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
                    textareaRef.current?.focus();
                  }}
                />
                <button
                  type="submit"
                  aria-label={submitting ? 'Sending...' : 'Send'}
                  className={`mg-send-circle ${
                    draft.trim().length > 0 || draftAttachments.length > 0
                      ? 'mg-send-circle--ready'
                      : ''
                  }`}
                  disabled={(!draft.trim() && draftAttachments.length === 0) || submitting}
                >
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>
          <WorktreeModePicker
            mode={executionMode}
            branchName="main"
            locked={Boolean(activeTask)}
            onChangeMode={setExecutionMode}
          />
        </div>
      </div>
    </section>
  );
}
