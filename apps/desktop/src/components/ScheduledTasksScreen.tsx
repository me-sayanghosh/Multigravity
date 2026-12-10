import { useMemo, useState } from 'react';
import { Play, Plus, Search, Trash2 } from 'lucide-react';

export interface ScheduledTaskItem {
  id: string;
  title: string;
  prompt: string;
  cadence: string;
  enabled: boolean;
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
    () => initialTasks ?? [...DEFAULT_SCHEDULED_TASKS]
  );
  const [query, setQuery] = useState('');

  const visibleTasks = useMemo(() => filterScheduledTasks(tasks, query), [tasks, query]);

  const toggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item))
    );
  };

  const removeTask = (id: string) => {
    setTasks((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <section className="mg-panel mg-scheduled-panel" aria-label="Scheduled Tasks">
      <div className="mg-ag-section-header">
        <h1 className="mg-task-title">Scheduled Tasks</h1>
        <button
          type="button"
          className="mg-btn mg-btn--secondary"
          onClick={() => {
            const nextId = `sched-${Date.now()}`;
            setTasks((prev) => [
              {
                id: nextId,
                title: 'Run daily repository health check',
                prompt: 'Run tests, typecheck, and lint across active folders.',
                cadence: 'Daily around 9:00 AM',
                enabled: true,
              },
              ...prev,
            ]);
          }}
        >
          <Plus size={14} aria-hidden="true" />
          <span>New</span>
        </button>
      </div>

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
