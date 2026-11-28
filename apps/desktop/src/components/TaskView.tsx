import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { FileDiff, Play, Square } from 'lucide-react';
import type {
  Account,
  ApprovalRequestPayload,
  EffortLevel,
  Message,
  ModelDescriptor,
  Task,
} from '@multigravity/shared';
import { ApprovalPromptBanner } from './ApprovalPromptBanner';
import { FolderChips, type DraftFolderAttachment } from './FolderChips';
import { ModelAndEffortPicker } from './ModelAndEffortPicker';
import { StatusBadge } from './StatusBadge';

interface TaskViewProps {
  account: Account;
  tasks: Task[];
  activeTaskId: string | null;
  messages: Message[];
  models?: ModelDescriptor[];
  pendingApprovals?: ApprovalRequestPayload[];
  draftFolders?: DraftFolderAttachment[];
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
  onOpenDiff?: (taskId: string) => void;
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
  pendingApprovals = [],
  draftFolders = [],
  onRespondToApproval,
  onPickFolders,
  onToggleFolderMode,
  onUpdateFolderIgnore,
  onRemoveFolder,
  onSelectTask,
  onOpenDiff,
  onCreateAndSend,
  onSendPrompt,
  onStopTask,
}: TaskViewProps) {
  const [draft, setDraft] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [selectedEffort, setSelectedEffort] = useState<EffortLevel>('medium');
  const [submitting, setSubmitting] = useState(false);

  const activeTask = tasks.find((t) => t.id === activeTaskId) ?? tasks[0] ?? null;
  const isRunning = activeTask?.state === 'running' || activeTask?.state === 'waiting_approval';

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
          <StatusBadge status={account.status} />
        </div>
        <div className="mg-task-header-right">
          {tasks.length > 0 && (
            <select
              aria-label="Select task"
              className="mg-select"
              value={activeTask?.id ?? ''}
              onChange={(e) => onSelectTask(e.target.value)}
            >
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title} ({task.state})
                </option>
              ))}
            </select>
          )}
          {activeTask && (
            <button type="button" className="mg-btn" onClick={() => onOpenDiff?.(activeTask.id)}>
              <FileDiff size={14} aria-hidden="true" />
              <span>Review Diff</span>
            </button>
          )}
          {activeTask && isRunning && (
            <button
              type="button"
              className="mg-btn mg-btn--danger"
              onClick={() => void onStopTask(activeTask.id)}
            >
              <Square size={14} aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>

      <ApprovalPromptBanner
        approvals={pendingApprovals}
        onRespond={(id, approved, edited) => onRespondToApproval?.(id, approved, edited)}
      />

      <div className="mg-stream" role="log" aria-live="polite" aria-label="Agent output">
        {messages.length === 0 ? (
          <div className="mg-stream-empty">
            Send a prompt below to start an agent task on <strong>{account.label}</strong>.
          </div>
        ) : (
          messages.map((msg) => (
            <article key={msg.id} className={`mg-msg mg-msg--${msg.role}`}>
              <header className="mg-msg-role">{msg.role.toUpperCase()}</header>
              <pre className="mg-msg-content">{msg.content}</pre>
            </article>
          ))
        )}
      </div>

      <form className="mg-composer" onSubmit={handleSubmit}>
        <FolderChips
          folders={draftFolders}
          locked={Boolean(activeTask)}
          onAddFolders={() => onPickFolders?.()}
          onToggleMode={(fp) => onToggleFolderMode?.(fp)}
          onUpdateIgnorePatterns={(fp, patterns) => onUpdateFolderIgnore?.(fp, patterns)}
          onRemoveFolder={(fp) => onRemoveFolder?.(fp)}
        />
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
        <textarea
          aria-label="Prompt input"
          className="mg-textarea"
          rows={3}
          placeholder={`Message ${account.label}... (Enter to send, Shift+Enter for newline)`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="mg-composer-actions">
          <span className="mg-composer-hint">
            {activeTask ? `Model: ${activeTask.model} · Effort: ${activeTask.effort}` : 'New task'}
          </span>
          <button
            type="submit"
            className="mg-btn mg-btn--primary"
            disabled={!draft.trim() || submitting}
          >
            <Play size={14} aria-hidden="true" />
            <span>{submitting ? 'Sending...' : 'Send'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
