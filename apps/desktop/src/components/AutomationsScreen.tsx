import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  describeSchedule,
  WEEKDAY_NAMES,
  type Automation,
  type AutomationInput,
  type AutomationSchedule,
} from '@multigravity/shared';
import { cleanIpcError } from '../lib/cleanIpcError';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';

export interface AutomationsScreenProps {
  accounts: Array<{ id: string; label: string }>;
  folders: Array<{ path: string; label: string }>;
  loadAutomations: () => Promise<Automation[]>;
  onCreate: (input: AutomationInput) => Promise<Automation>;
  onSetEnabled: (id: string, enabled: boolean) => Promise<Automation>;
  onDelete: (id: string) => Promise<void>;
  onRunNow: (id: string) => Promise<{ taskId: string }>;
  onOpenTask?: (taskId: string) => void;
  /** Test hook: skip the polling timer. */
  pollMs?: number;
}

/** "in 3h", "in 12m", "tomorrow 9:00 AM" style label for a future timestamp. */
export function formatNextRun(nextRunAt: number | null, now: number = Date.now()): string {
  if (nextRunAt === null) return 'Paused';
  const diff = nextRunAt - now;
  if (diff <= 60_000) return 'Next run: any moment';
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `Next run in ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Next run in ${hours}h`;
  return `Next run ${new Date(nextRunAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
}

/** "just now" / "5m ago" / "2d ago" for the last run. */
export function formatRanAgo(at: number): string {
  const label = formatRelativeTime(at, true);
  return label === 'now' ? 'just now' : `${label} ago`;
}

const DEFAULT_SCHEDULE: AutomationSchedule = { frequency: 'daily', hour: 9, minute: 0, weekday: 1 };

function toTimeValue(s: AutomationSchedule): string {
  return `${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`;
}

export function AutomationsScreen({
  accounts,
  folders,
  loadAutomations,
  onCreate,
  onSetEnabled,
  onDelete,
  onRunNow,
  onOpenTask,
  pollMs = 15_000,
}: AutomationsScreenProps) {
  const [items, setItems] = useState<Automation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [formMode, setFormMode] = useState<'prompt' | 'full' | null>(null);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [schedule, setSchedule] = useState<AutomationSchedule>(DEFAULT_SCHEDULE);
  const [accountId, setAccountId] = useState('');
  const [folder, setFolder] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const promptRef = useRef<HTMLTextAreaElement | null>(null);

  const refresh = useCallback(async () => {
    try {
      setItems(await loadAutomations());
    } catch (err) {
      setError(cleanIpcError(err));
    } finally {
      setLoaded(true);
    }
  }, [loadAutomations]);

  useEffect(() => {
    void refresh();
    if (pollMs <= 0) return;
    const timer = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(timer);
  }, [refresh, pollMs]);

  useEffect(() => {
    if (formMode) promptRef.current?.focus();
  }, [formMode]);

  const visible = useMemo(
    () =>
      items.filter((a) => matchesSearch(query, a.title, a.prompt, describeSchedule(a.schedule))),
    [items, query]
  );

  const guard = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(cleanIpcError(err));
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy('create');
    setError(null);
    try {
      await onCreate({
        title: title.trim() || undefined,
        prompt,
        schedule,
        accountId: accountId || null,
        projectFolder: folder || null,
      });
      setTitle('');
      setPrompt('');
      setSchedule(DEFAULT_SCHEDULE);
      setFormMode(null);
      await refresh();
    } catch (err) {
      setError(cleanIpcError(err));
    } finally {
      setBusy(null);
    }
  };

  const openForm = (mode: 'prompt' | 'full') => setFormMode((cur) => (cur === mode ? null : mode));

  return (
    <section className="mg-panel mg-auto" aria-label="Automations">
      <div className="mg-ag-section-header">
        <h1 className="mg-task-title">Automations</h1>
        <div className="mg-auto-header-actions">
          <button
            type="button"
            className="mg-btn mg-btn--secondary"
            onClick={() => openForm('prompt')}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Create with Prompt</span>
          </button>
          <button
            type="button"
            className="mg-btn mg-btn--secondary"
            onClick={() => openForm('full')}
          >
            <Plus size={14} aria-hidden="true" />
            <span>New</span>
          </button>
        </div>
      </div>

      {formMode && (
        <form className="mg-card mg-auto-form" onSubmit={(e) => void submit(e)}>
          {formMode === 'full' && (
            <input
              type="text"
              aria-label="Automation title"
              className="mg-input"
              placeholder="Title (optional — taken from the prompt)"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
          <textarea
            ref={promptRef}
            rows={3}
            aria-label="Automation prompt"
            className="mg-input"
            placeholder="What should the agent do? e.g. Summarize yesterday’s commits and flag risky changes"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <div className="mg-auto-form-grid">
            <label>
              <span className="mg-muted">Repeats</span>
              <select
                className="mg-select"
                aria-label="Frequency"
                value={schedule.frequency}
                onChange={(e) =>
                  setSchedule({
                    ...schedule,
                    frequency: e.target.value as AutomationSchedule['frequency'],
                  })
                }
              >
                <option value="hourly">Every hour</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            {schedule.frequency === 'weekly' && (
              <label>
                <span className="mg-muted">On</span>
                <select
                  className="mg-select"
                  aria-label="Weekday"
                  value={schedule.weekday}
                  onChange={(e) => setSchedule({ ...schedule, weekday: Number(e.target.value) })}
                >
                  {WEEKDAY_NAMES.map((name, i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {schedule.frequency === 'hourly' ? (
              <label>
                <span className="mg-muted">Minute past the hour</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  className="mg-input"
                  aria-label="Minute"
                  value={schedule.minute}
                  onChange={(e) =>
                    setSchedule({
                      ...schedule,
                      minute: Math.min(59, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                />
              </label>
            ) : (
              <label>
                <span className="mg-muted">At</span>
                <input
                  type="time"
                  className="mg-input"
                  aria-label="Time of day"
                  value={toTimeValue(schedule)}
                  onChange={(e) => {
                    const [h, m] = e.target.value.split(':').map(Number);
                    if (Number.isInteger(h) && Number.isInteger(m)) {
                      setSchedule({ ...schedule, hour: h as number, minute: m as number });
                    }
                  }}
                />
              </label>
            )}
            <label>
              <span className="mg-muted">Account</span>
              <select
                className="mg-select"
                aria-label="Account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="">Any available account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mg-muted">Project</span>
              <select
                className="mg-select"
                aria-label="Project folder"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              >
                <option value="">No project</option>
                {folders.map((f) => (
                  <option key={f.path} value={f.path}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mg-scheduled-form-footer">
            <span className="mg-muted mg-text-sm">
              Runs while MultiGravity is open. Anything that needs approval waits for you.
            </span>
            <div className="mg-card-actions">
              <button
                type="button"
                className="mg-btn mg-btn--ghost"
                onClick={() => setFormMode(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="mg-btn mg-btn--primary"
                disabled={!prompt.trim() || busy === 'create' || accounts.length === 0}
              >
                {busy === 'create' ? (
                  <Loader2 size={14} className="mg-spin" aria-hidden="true" />
                ) : null}
                <span>Create automation</span>
              </button>
            </div>
          </div>
          {accounts.length === 0 && (
            <p className="mg-muted mg-text-sm">
              Add an account first so there is something to run it on.
            </p>
          )}
        </form>
      )}

      {error && (
        <div className="mg-callout mg-callout--danger" role="alert">
          {error}
        </div>
      )}

      {items.length > 0 && (
        <ScreenSearchBar
          value={query}
          onChange={setQuery}
          label="Search automations"
          placeholder="Search automations..."
          resultCount={visible.length}
        />
      )}

      {!loaded ? (
        <div className="mg-muted">Loading automations…</div>
      ) : items.length === 0 ? (
        <div className="mg-auto-empty">
          <strong>No automations yet</strong>
          <p className="mg-muted">
            Run a prompt on a schedule, like a morning summary of yesterday&apos;s changes. Runs
            show up here.
          </p>
        </div>
      ) : visible.length === 0 ? (
        <div className="mg-rail-empty">No automations match “{query.trim()}”.</div>
      ) : (
        <ul className="mg-scheduled-list">
          {visible.map((a) => (
            <li key={a.id} className="mg-scheduled-row">
              <div className="mg-scheduled-info">
                <div className="mg-scheduled-title">{a.title}</div>
                <div className="mg-scheduled-cadence">
                  {describeSchedule(a.schedule)} · {formatNextRun(a.enabled ? a.nextRunAt : null)}
                  {a.lastRunAt !== null && !a.lastError && (
                    <>
                      {' · '}Ran {formatRanAgo(a.lastRunAt)}
                      {a.lastTaskId && onOpenTask && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            className="mg-link-btn"
                            onClick={() => onOpenTask(a.lastTaskId!)}
                          >
                            Open chat
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
                {a.lastError && <div className="mg-auto-error">Last run failed: {a.lastError}</div>}
              </div>
              <div className="mg-scheduled-actions">
                <button
                  type="button"
                  className="mg-btn mg-btn--ghost mg-btn--compact"
                  title="Run now"
                  disabled={busy !== null}
                  onClick={() => void guard(`run:${a.id}`, () => onRunNow(a.id))}
                >
                  {busy === `run:${a.id}` ? (
                    <Loader2 size={12} className="mg-spin" aria-hidden="true" />
                  ) : (
                    <Play size={12} aria-hidden="true" />
                  )}
                  <span>Run now</span>
                </button>
                <button
                  type="button"
                  className="mg-rail-mini-btn"
                  aria-label={`Delete ${a.title}`}
                  disabled={busy !== null}
                  onClick={() => void guard(`del:${a.id}`, () => onDelete(a.id))}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={a.enabled}
                  aria-label={`Toggle ${a.title}`}
                  disabled={busy !== null}
                  className={`mg-switch ${a.enabled ? 'mg-switch--on' : ''}`}
                  onClick={() => void guard(`tog:${a.id}`, () => onSetEnabled(a.id, !a.enabled))}
                >
                  <span className="mg-switch-thumb" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
