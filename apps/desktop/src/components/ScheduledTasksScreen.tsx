import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Play, Plus, Search, Trash2 } from 'lucide-react';

const STORAGE_KEY = 'multigravity.scheduledTasks.v1';

export interface ScheduledTaskItem {
  id: string;
  title: string;
  prompt: string;
  cadence: string;
  enabled: boolean;
}

export function loadScheduledTasks(fallback: readonly ScheduledTaskItem[]): ScheduledTaskItem[] {
  if (typeof window === 'undefined') return [...fallback];
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return [...fallback];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ScheduledTaskItem[]) : [...fallback];
  } catch {
    return [...fallback];
  }
}

export function createScheduledTaskItem(
  title: string,
  prompt: string,
  cadence: string
): ScheduledTaskItem {
  const cleanTitle = title.trim();
  const cleanPrompt = prompt.trim() || cleanTitle;
  return {
    id: `sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    prompt: cleanPrompt,
    cadence: cadence.trim() || 'Daily around 9:00 AM',
    enabled: true,
  };
}

export const DEFAULT_SCHEDULED_TASKS: readonly ScheduledTaskItem[] = [
  {
    id: 'sched-ci',
    title: 'Check CI status for open PRs, fix, merge',
    prompt: 'Check CI status for open pull requests, diagnose failures, and prepare fixes.',
    cadence: 'Hourly',
    enabled: true,
  },
  {
    id: 'sched-perf',
    title: 'Find a frontend performance improvement, make PR',
    prompt: 'Profile rendering hot paths and propose a minimal performance improvement PR.',
    cadence: 'Daily around 8:00 AM',
    enabled: true,
  },
  {
    id: 'sched-commits',
    title: 'View commits from yesterday, explain overview of changes',
    prompt: 'Summarize yesterday’s commits with affected modules and potential risk areas.',
    cadence: 'Daily around 9:00 AM',
    enabled: true,
  },
  {
    id: 'sched-review',
    title: 'View commits from yesterday, review code, prepare bug fix',
    prompt: 'Review yesterday’s commits for regressions and prepare targeted bug-fix patches.',
    cadence: 'Daily around 9:00 AM',
    enabled: true,
  },
  {
    id: 'sched-weekly',
    title: 'Prepare weekly engineering status summary',
    prompt: 'Compile weekly workspace progress, open tasks, and upcoming milestones.',
    cadence: 'Weekly on Monday around 9:00 AM',
    enabled: true,
  },
];

export function filterScheduledTasks(
  items: readonly ScheduledTaskItem[],
  query: string
): ScheduledTaskItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...items];
  return items.filter(
    (item) =>
      item.title.toLowerCase().includes(normalized) ||
      item.cadence.toLowerCase().includes(normalized)
  );
}

interface ScheduledTasksScreenProps {
  onRunTaskNow?: (prompt: string, title: string) => void;
  initialTasks?: ScheduledTaskItem[];
}

export function ScheduledTasksScreen({
  onRunTaskNow,
  initialTasks,
}: ScheduledTasksScreenProps) {
  const [tasks, setTasks] = useState<ScheduledTaskItem[]>(
    () => initialTasks ?? loadScheduledTasks(DEFAULT_SCHEDULED_TASKS)
  );
  const [query, setQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newCadence, setNewCadence] = useState('Daily around 9:00 AM');

  useEffect(() => {
    if (initialTasks || typeof window === 'undefined') return;
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore storage quota errors in sandboxed/private views
    }
  }, [tasks, initialTasks]);

  const visibleTasks = useMemo(() => filterScheduledTasks(tasks, query), [tasks, query]);

  const toggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item))
    );
  };

  const removeTask = (id: string) => {
    setTasks((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setTasks((prev) => [createScheduledTaskItem(newTitle, newPrompt, newCadence), ...prev]);
    setNewTitle('');
    setNewPrompt('');
    setComposerOpen(false);
  };

  return (
    <section className="mg-panel mg-scheduled-panel" aria-label="Scheduled Tasks">
      <div className="mg-ag-section-header">
        <h1 className="mg-task-title">Scheduled Tasks</h1>
        <button
          type="button"
          className="mg-btn mg-btn--secondary"
          aria-expanded={composerOpen}
          onClick={() => setComposerOpen((prev) => !prev)}
        >
          <Plus size={14} aria-hidden="true" />
          <span>New</span>
        </button>
      </div>

      {composerOpen && (
        <form className="mg-card mg-scheduled-form" onSubmit={handleCreate}>
          <input
            type="text"
            aria-label="Scheduled task title"
            className="mg-input"
            placeholder="Task title (e.g. Check CI status for open PRs)"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            required
          />
          <textarea
            rows={2}
            aria-label="Scheduled task prompt"
            className="mg-input"
            placeholder="Prompt for agent execution..."
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
          />
          <div className="mg-scheduled-form-footer">
            <select
              aria-label="Schedule cadence"
              className="mg-select"
              value={newCadence}
              onChange={(e) => setNewCadence(e.target.value)}
            >
              <option value="Hourly">Hourly</option>
              <option value="Daily around 8:00 AM">Daily around 8:00 AM</option>
              <option value="Daily around 9:00 AM">Daily around 9:00 AM</option>
              <option value="Weekly on Monday around 9:00 AM">
                Weekly on Monday around 9:00 AM
              </option>
            </select>
            <div className="mg-card-actions">
              <button
                type="button"
                className="mg-btn mg-btn--ghost"
                onClick={() => setComposerOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="mg-btn mg-btn--primary" disabled={!newTitle.trim()}>
                Create schedule
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="mg-history-search-wrap">
        <Search size={14} className="mg-history-search-icon" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search scheduled tasks"
          className="mg-input mg-history-search"
          placeholder="Search tasks..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <ul className="mg-scheduled-list">
        {visibleTasks.map((task) => (
          <li key={task.id} className="mg-scheduled-row">
            <div className="mg-scheduled-info">
              <div className="mg-scheduled-title">{task.title}</div>
              <div className="mg-scheduled-cadence">{task.cadence}</div>
            </div>
            <div className="mg-scheduled-actions">
              {onRunTaskNow && (
                <button
                  type="button"
                  className="mg-btn mg-btn--ghost mg-btn--compact"
                  title="Run scheduled task now"
                  onClick={() => onRunTaskNow(task.prompt, task.title)}
                >
                  <Play size={12} aria-hidden="true" />
                  <span>Run</span>
                </button>
              )}
              <button
                type="button"
                className="mg-rail-mini-btn"
                aria-label={`Delete ${task.title}`}
                onClick={() => removeTask(task.id)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={task.enabled}
                aria-label={`Toggle ${task.title}`}
                className={`mg-switch ${task.enabled ? 'mg-switch--on' : ''}`}
                onClick={() => toggleTask(task.id)}
              >
                <span className="mg-switch-thumb" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
