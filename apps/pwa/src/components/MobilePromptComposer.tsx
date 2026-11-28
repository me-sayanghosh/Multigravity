import { useEffect, useState, type FormEvent } from 'react';
import {
  getEffortLabel,
  type EffortLevel,
  type ModelDescriptor,
  type Task,
} from '@multigravity/shared';
import { ListPlus, Send, Square } from 'lucide-react';

export const FALLBACK_REMOTE_MODELS: ModelDescriptor[] = [
  {
    baseId: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
    defaultNewTaskEffort: 'medium',
    available: true,
    variantIds: {
      low: 'gemini-4-hydrogen-low',
      medium: 'gemini-4-hydrogen-medium',
      high: 'gemini-4-hydrogen-high',
      xhigh: 'gemini-4-hydrogen-xhigh',
    },
  },
  {
    baseId: 'gemini-3-flash',
    displayName: 'Gemini 3 Flash',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high'],
    defaultNewTaskEffort: 'medium',
    available: true,
    variantIds: {
      low: 'gemini-3-flash-low',
      medium: 'gemini-3-flash-medium',
      high: 'gemini-3-flash-high',
    },
  },
];

interface MobilePromptComposerProps {
  accountId: string;
  activeTask: Task | null;
  models: ModelDescriptor[];
  isRunning: boolean;
  disabled?: boolean;
  onSendPrompt: (params: {
    accountId: string;
    taskId?: string;
    prompt: string;
    model: string;
    effort: EffortLevel;
    enqueue?: boolean;
  }) => Promise<void> | void;
  onStopTask: (taskId: string) => Promise<void> | void;
}

export function MobilePromptComposer({
  accountId,
  activeTask,
  models,
  isRunning,
  disabled = false,
  onSendPrompt,
  onStopTask,
}: MobilePromptComposerProps) {
  const catalog = models.length > 0 ? models : FALLBACK_REMOTE_MODELS;
  const [modelId, setModelId] = useState(
    activeTask?.model ?? catalog[0]?.baseId ?? 'gemini-4-hydrogen'
  );
  const selectedModel = catalog.find((m) => m.baseId === modelId) ?? catalog[0];
  const supportedEfforts = selectedModel?.supportedEfforts ?? (['medium'] as EffortLevel[]);
  const [effort, setEffort] = useState<EffortLevel>(
    activeTask?.effort ?? selectedModel?.defaultNewTaskEffort ?? 'medium'
  );
  const [prompt, setPrompt] = useState('');
  const [queueMode, setQueueMode] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (selectedModel && !selectedModel.supportedEfforts.includes(effort)) {
      setEffort(selectedModel.defaultNewTaskEffort);
    }
  }, [selectedModel, effort]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || busy || disabled) return;
    setBusy(true);
    try {
      await onSendPrompt({
        accountId,
        taskId: !queueMode && activeTask ? activeTask.id : undefined,
        prompt: trimmed,
        model: selectedModel?.baseId ?? modelId,
        effort,
        enqueue: queueMode,
      });
      setPrompt('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="mg-pwa-card"
      aria-label="Remote prompt composer"
      onSubmit={(e) => void handleSubmit(e)}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
          <span style={{ color: 'var(--muted)' }}>Model</span>
          <select
            aria-label="Remote model"
            className="mg-pwa-input"
            value={selectedModel?.baseId ?? modelId}
            disabled={busy || disabled}
            onChange={(e) => setModelId(e.target.value)}
          >
            {catalog.map((m) => (
              <option key={m.baseId} value={m.baseId}>
                {m.displayName}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
          <span style={{ color: 'var(--muted)' }}>Effort</span>
          <select
            aria-label="Remote effort"
            className="mg-pwa-input"
            value={effort}
            disabled={busy || disabled || !selectedModel?.adjustable}
            onChange={(e) => setEffort(e.target.value as EffortLevel)}
          >
            {supportedEfforts.map((eff) => (
              <option key={eff} value={eff}>
                {getEffortLabel(eff)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <textarea
        aria-label="Remote prompt input"
        className="mg-pwa-input"
        rows={3}
        placeholder={
          activeTask
            ? `Reply to "${activeTask.title}" or check Queue Next...`
            : 'Describe a new task for your desktop workspace...'
        }
        value={prompt}
        disabled={busy || disabled}
        onChange={(e) => setPrompt(e.target.value)}
      />

      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={queueMode}
            onChange={(e) => setQueueMode(e.target.checked)}
          />
          <span>
            <ListPlus
              size={13}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 4 }}
            />
            Queue Next
          </span>
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          {isRunning && activeTask && (
            <button
              type="button"
              className="mg-pwa-btn mg-pwa-btn--danger"
              disabled={busy}
              onClick={() => void onStopTask(activeTask.id)}
            >
              <Square size={13} aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}
          <button
            type="submit"
            className="mg-pwa-btn mg-pwa-btn--primary"
            disabled={busy || disabled || !prompt.trim()}
          >
            <Send size={14} aria-hidden="true" />
            <span>{queueMode ? 'Enqueue' : 'Send'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
