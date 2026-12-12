import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, Square } from 'lucide-react';
import {
  EFFORT_META,
  type Account,
  type QueuedTaskItem,
  type Task,
  type TokenMeterSnapshot,
  type WorkspacePreset,
} from '@multigravity/shared';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';
import { StatusBadge } from './StatusBadge';
import { TaskQueuePanel } from './TaskQueuePanel';
import { formatTokenCount } from './TokenMeter';
import { WorkspacePresetsPanel } from './WorkspacePresetsPanel';

export function computeOverviewFocusIndex(
  key: string,
  currentIndex: number,
  total: number
): number | null {
  if (total <= 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') {
    return currentIndex < 0 ? 0 : (currentIndex + 1) % total;
  }
  if (key === 'ArrowLeft' || key === 'ArrowUp') {
    return currentIndex <= 0 ? total - 1 : currentIndex - 1;
  }
  if (key === 'Home') return 0;
  if (key === 'End') return total - 1;
  return null;
}

interface OverviewScreenProps {
  accounts: Account[];
  tasksByAccount: Record<string, Task[]>;
  activeTaskByAccount: Record<string, string | null>;
  usageByTask: Record<string, TokenMeterSnapshot>;
  accountTokensByAccount: Record<string, number>;
  queueByAccount?: Record<string, QueuedTaskItem[]>;
  presets?: WorkspacePreset[];
  onSavePreset?: (name: string) => Promise<void> | void;
  onLaunchPreset?: (presetId: string) => Promise<void> | void;
  onDeletePreset?: (presetId: string) => Promise<void> | void;
  onOpenAccount: (accountId: string) => void;
  onStopTask: (taskId: string) => Promise<void> | void;
  onReorderQueue?: (accountId: string, orderedIds: string[]) => Promise<void> | void;
  onRemoveQueued?: (accountId: string, itemId: string) => Promise<void> | void;
}

export function OverviewScreen({
  accounts,
  tasksByAccount,
  activeTaskByAccount,
  usageByTask,
  accountTokensByAccount,
  queueByAccount = {},
  presets = [],
  onSavePreset,
  onLaunchPreset,
  onDeletePreset,
  onOpenAccount,
  onStopTask,
  onReorderQueue,
  onRemoveQueued,
}: OverviewScreenProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');

  // Keep each card's global index so the ⌘1…⌘9 account shortcuts stay stable while filtering
  const visibleAccounts = useMemo(
    () =>
      accounts
        .map((account, index) => ({ account, index }))
        .filter(({ account }) =>
          matchesSearch(
            query,
            account.label,
            account.status,
            ...(tasksByAccount[account.id] ?? []).flatMap((t) => [t.title, t.state, t.model])
          )
        ),
    [accounts, tasksByAccount, query]
  );

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const container = gridRef.current;
    if (!container) return;
    const jumpBtns = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[data-overview-jump]')
    );
    const currentIdx = jumpBtns.indexOf(document.activeElement as HTMLButtonElement);
    const nextIdx = computeOverviewFocusIndex(event.key, currentIdx, jumpBtns.length);
    if (nextIdx !== null) {
      event.preventDefault();
      jumpBtns[nextIdx]?.focus();
    }
  };

  return (
    <section className="mg-panel" aria-label="Accounts overview">
      <div className="mg-panel-header">
        <div>
          <h1 className="mg-task-title">Overview ({accounts.length} accounts)</h1>
          <p className="mg-muted">
            Live status, current tasks, effort, and token meters across all connected accounts.
          </p>
        </div>
      </div>

      {accounts.length > 0 && (
        <ScreenSearchBar
          value={query}
          onChange={setQuery}
          label="Search overview"
          placeholder="Search accounts, tasks, or status..."
          resultCount={visibleAccounts.length}
        />
      )}

      {accounts.length === 0 ? (
        <div className="mg-rail-empty">
          No accounts configured yet. Add accounts from the sidebar to monitor them here.
        </div>
      ) : visibleAccounts.length === 0 ? (
        <div className="mg-rail-empty">No accounts or tasks match “{query.trim()}”.</div>
      ) : (
        <div ref={gridRef} className="mg-overview-grid" onKeyDown={handleGridKeyDown}>
          {visibleAccounts.map(({ account, index: idx }) => {
            const tasks = tasksByAccount[account.id] ?? [];
            const selectedTaskId = activeTaskByAccount[account.id];
            const currentTask =
              tasks.find((t) => t.id === selectedTaskId) ??
              tasks.find((t) => t.state === 'running' || t.state === 'waiting_approval') ??
              tasks[0] ??
              null;
            const isRunning =
              currentTask?.state === 'running' || currentTask?.state === 'waiting_approval';
            const taskUsage = currentTask ? usageByTask[currentTask.id] : undefined;
            const accountTokens =
              accountTokensByAccount[account.id] ?? taskUsage?.accountTotalTokens ?? 0;

            return (
              <article key={account.id} className="mg-card mg-overview-card">
                <div className="mg-card-row">
                  <div className="mg-card-info">
                    <strong>{account.label}</strong>
                    <span className="mg-shortcut" aria-hidden="true">
                      ⌘{idx + 1}
                    </span>
                  </div>
                  <StatusBadge status={account.status} />
                </div>

                <div className="mg-overview-body">
                  {currentTask ? (
                    <>
                      <div className="mg-overview-task">{currentTask.title}</div>
                      <div className="mg-muted" style={{ fontSize: 12 }}>
                        {currentTask.model} ·{' '}
                        {EFFORT_META[currentTask.effort]?.label ?? currentTask.effort} effort ·{' '}
                        {currentTask.state}
                      </div>
                    </>
                  ) : (
                    <div className="mg-muted" style={{ fontSize: 12 }}>
                      No active task
                    </div>
                  )}
                </div>

                {(queueByAccount[account.id]?.length ?? 0) > 0 && (
                  <TaskQueuePanel
                    accountLabel={account.label}
                    items={queueByAccount[account.id] ?? []}
                    compact
                    onReorder={(ids) => onReorderQueue?.(account.id, ids)}
                    onRemove={(itemId) => onRemoveQueued?.(account.id, itemId)}
                  />
                )}

                <div className="mg-card-row" style={{ marginTop: 8 }}>
                  <span className="mg-muted" style={{ fontSize: 12 }}>
                    Tokens: {formatTokenCount(taskUsage?.taskTotalTokens ?? 0)} task ·{' '}
                    {formatTokenCount(accountTokens)} acct
                  </span>
                  <div className="mg-card-actions">
                    {currentTask && isRunning && (
                      <button
                        type="button"
                        className="mg-btn mg-btn--danger"
                        onClick={() => void onStopTask(currentTask.id)}
                      >
                        <Square size={12} aria-hidden="true" />
                        <span>Stop</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="mg-btn mg-btn--primary"
                      data-overview-jump={account.id}
                      onClick={() => onOpenAccount(account.id)}
                    >
                      <span>Open</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {onSavePreset && onLaunchPreset && onDeletePreset && (
        <WorkspacePresetsPanel
          presets={presets}
          canSaveCurrent={accounts.length > 0}
          onSavePreset={onSavePreset}
          onLaunchPreset={onLaunchPreset}
          onDeletePreset={onDeletePreset}
        />
      )}
    </section>
  );
}
