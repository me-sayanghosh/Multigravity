import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Code2, Download, FileDiff, ListOrdered, Plus, Square } from 'lucide-react';
import type {
  Account,
  ApprovalRequestPayload,
  ChangeSet,
  EffortLevel,
  Message,
  ModelDescriptor,
  QueuedTaskItem,
  Task,
  TokenMeterSnapshot,
} from '@multigravity/shared';
import { ApprovalPromptBanner } from './ApprovalPromptBanner';
import { FolderChips, type DraftFolderAttachment } from './FolderChips';
import { MessageStream } from './MessageStream';
import { ModelAndEffortPicker } from './ModelAndEffortPicker';
import { StatusBadge } from './StatusBadge';
import { TaskQueuePanel } from './TaskQueuePanel';
import { TokenMeter } from './TokenMeter';

interface TaskViewProps {
  account: Account;
  tasks: Task[];
  activeTaskId: string | null;
  messages: Message[];
  models?: ModelDescriptor[];
  taskUsage?: TokenMeterSnapshot | null;
  accountTotalTokens?: number;
  queuedItems?: QueuedTaskItem[];
  pendingApprovals?: ApprovalRequestPayload[];
  changeSet?: ChangeSet | null;
  draftFolders?: DraftFolderAttachment[];
  onEnqueueTask?: (prompt: string, model: string, effort: EffortLevel) => Promise<void> | void;
  onReorderQueue?: (orderedIds: string[]) => Promise<void> | void;
  onRemoveQueued?: (itemId: string) => Promise<void> | void;
  onRespondToApproval?: (
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ) => Promise<void> | void;
  onPickFolders?: () => Promise<void> | void;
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
  onCreateAndSend: (prompt: string, model: string, effort: EffortLevel) => Promise<void> | void;
  onSendPrompt: (taskId: string, prompt: string) => Promise<void> | void;
  onStopTask: (taskId: string) => Promise<void> | void;
}

export function TaskView({
  account,
  tasks,
  activeTaskId,
  messages,
  models = [],
  taskUsage = null,
  accountTotalTokens = 0,
  queuedItems = [],
  pendingApprovals = [],
  changeSet = null,
  draftFolders = [],
  onEnqueueTask,
  onReorderQueue,
  onRemoveQueued,
  onRespondToApproval,
  onPickFolders,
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
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [selectedEffort, setSelectedEffort] = useState<EffortLevel>('medium');
  const [submitting, setSubmitting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);

  const activeTask = activeTaskId ? (tasks.find((t) => t.id === activeTaskId) ?? null) : null;
  const isRunning = activeTask?.state === 'running' || activeTask?.state === 'waiting_approval';
  const showQueue = queuedItems.length > 0 || queueOpen;

  const submitPrompt = async () => {
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      if (activeTask) {
        await onSendPrompt(activeTask.id, trimmed);
      } else {
        await onCreateAndSend(trimmed, selectedModel, selectedEffort);
      }
      setDraft('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitPrompt();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt();
    }
  };

  return (
    <section className="mg-task-view" aria-label={`Workspace for ${account.label}`}>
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
            {activeTask ? `Model: ${activeTask.model}` : 'New task'}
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
        <div
          className="mg-callout"
          role="status"
          aria-live="polite"
          style={{ fontSize: 12, maxWidth: 820, width: '100%', margin: '0 auto' }}
        >
          {exportNotice}
        </div>
      )}

      <MessageStream
        accountLabel={account.label}
        messages={messages}
        changeSet={changeSet}
        onReviewDiff={activeTask && onOpenDiff ? () => onOpenDiff(activeTask.id) : undefined}
      />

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

        <form className="mg-composer" onSubmit={handleSubmit}>
          <FolderChips
            folders={draftFolders}
            locked={Boolean(activeTask)}
            onAddFolders={() => onPickFolders?.()}
            onToggleMode={(fp) => onToggleFolderMode?.(fp)}
            onUpdateIgnorePatterns={(fp, patterns) => onUpdateFolderIgnore?.(fp, patterns)}
            onRemoveFolder={(fp) => onRemoveFolder?.(fp)}
          />
          <textarea
            aria-label="Prompt input"
            className="mg-textarea"
            rows={2}
            placeholder={
              !activeTask && draftFolders[0]
                ? `Ask about ${draftFolders[0].folderPath.split(/[\\/]/).filter(Boolean).pop() ?? draftFolders[0].folderPath} on ${account.label}, @ to mention, / for actions`
                : `Ask anything on ${account.label}, @ to mention, / for actions`
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="mg-composer-bottom">
            <div className="mg-composer-controls">
              <ModelAndEffortPicker
                models={models}
                selectedModelId={activeTask?.model ?? selectedModel}
                selectedEffort={activeTask?.effort ?? selectedEffort}
                disabled={Boolean(activeTask)}
                onChange={(modelId, effort) => {
                  setSelectedModel(modelId);
                  setSelectedEffort(effort);
                }}
              />
            </div>
            <div className="mg-composer-actions">
              <TokenMeter
                effort={activeTask?.effort ?? selectedEffort}
                usage={taskUsage}
                accountTotalFallback={accountTotalTokens}
              />
              {onEnqueueTask && (
                <button
                  type="button"
                  className="mg-btn mg-btn--ghost mg-composer-queue-btn"
                  aria-expanded={showQueue}
                  onClick={() => setQueueOpen((prev) => !prev)}
                >
                  <ListOrdered size={13} aria-hidden="true" />
                  <span>Queue{queuedItems.length > 0 ? ` (${queuedItems.length})` : ''}</span>
                </button>
              )}
              <button
                type="submit"
                aria-label={submitting ? 'Sending...' : 'Send'}
                className="mg-send-circle"
                disabled={!draft.trim() || submitting}
              >
                <ArrowUp size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
