import { useRef, useState, type KeyboardEvent } from 'react';
import { Folder, LayoutGrid, Plus, Search, Settings, SquarePen } from 'lucide-react';
import { MAX_ACCOUNTS, type Account, type Task } from '@multigravity/shared';
import type { ActiveScreen } from '../store/appStore';
import { StatusBadge } from './StatusBadge';

interface AccountRailProps {
  accounts: Account[];
  tasksByAccount: Record<string, Task[]>;
  activeAccountId: string | null;
  activeTaskId?: string | null;
  activeScreen: ActiveScreen;
  onSelectAccount: (accountId: string) => void;
  onSelectTask?: (accountId: string, taskId: string) => void;
  onNewTask?: (accountId: string) => void;
  onNavigate: (screen: ActiveScreen) => void;
}

export function computeRailFocusIndex(
  key: string,
  currentIndex: number,
  total: number
): number | null {
  if (total <= 0) return null;
  if (key === 'ArrowDown') return currentIndex < 0 ? 0 : (currentIndex + 1) % total;
  if (key === 'ArrowUp') return currentIndex <= 0 ? total - 1 : currentIndex - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return total - 1;
  return null;
}

function formatRelativeAge(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

const DEFAULT_VISIBLE_TASKS = 4;

export function AccountRail({
  accounts,
  tasksByAccount,
  activeAccountId,
  activeTaskId = null,
  activeScreen,
  onSelectAccount,
  onSelectTask,
  onNewTask,
  onNavigate,
}: AccountRailProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [taskFilter, setTaskFilter] = useState('');
  const [expandedAccounts, setExpandedAccounts] = useState<Record<string, boolean>>({});

  const totalRunning = accounts.reduce((acc, item) => {
    const tasks = tasksByAccount[item.id] ?? [];
    return (
      acc + tasks.filter((t) => t.state === 'running' || t.state === 'waiting_approval').length
    );
  }, 0);

  const listRef = useRef<HTMLElement | null>(null);

  const handleListKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const container = listRef.current;
    if (!container) return;
    const buttons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button.mg-account-item')
    );
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = computeRailFocusIndex(event.key, currentIndex, buttons.length);
    if (nextIndex !== null) {
      event.preventDefault();
      buttons[nextIndex]?.focus();
    }
  };

  const normalizedFilter = taskFilter.trim().toLowerCase();

  return (
    <div className="mg-rail-body">
      {activeAccountId && onNewTask && (
        <button
          type="button"
          className="mg-rail-new-btn"
          onClick={() => {
            onNewTask(activeAccountId);
            onNavigate('task');
          }}
        >
          <SquarePen size={14} aria-hidden="true" />
          <span>New Conversation</span>
        </button>
      )}

      <div className="mg-rail-top-nav">
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'overview' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('overview')}
        >
          <LayoutGrid size={14} aria-hidden="true" />
          <span>Overview</span>
        </button>
      </div>

      <div className="mg-rail-summary" aria-live="polite">
        <span>
          {accounts.length}/{MAX_ACCOUNTS} accounts
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>{totalRunning} running</span>
          {accounts.length > 0 && (
            <button
              type="button"
              className="mg-rail-mini-btn"
              aria-label="Filter conversations"
              aria-expanded={searchOpen}
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) setTaskFilter('');
              }}
            >
              <Search size={12} aria-hidden="true" />
            </button>
          )}
        </span>
      </div>

      {searchOpen && (
        <input
          type="search"
          aria-label="Filter sidebar conversations"
          className="mg-input mg-rail-search"
          placeholder="Search conversations..."
          value={taskFilter}
          onChange={(e) => setTaskFilter(e.target.value)}
        />
      )}

      <nav
        ref={listRef}
        className="mg-rail-list"
        aria-label="Accounts"
        onKeyDown={handleListKeyDown}
      >
        {accounts.length === 0 ? (
          <div className="mg-rail-empty">
            <p style={{ margin: 0 }}>No accounts connected yet.</p>
            <button
              type="button"
              className="mg-btn mg-btn--primary"
              onClick={() => onNavigate('accounts')}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add Account</span>
            </button>
          </div>
        ) : (
          accounts.map((account, idx) => {
            const isActive = account.id === activeAccountId && activeScreen === 'task';
            const allAccountTasks = tasksByAccount[account.id] ?? [];
            const filteredTasks = normalizedFilter
              ? allAccountTasks.filter((t) => t.title.toLowerCase().includes(normalizedFilter))
              : allAccountTasks;
            const activeCount = allAccountTasks.filter(
              (t) => t.state === 'running' || t.state === 'waiting_approval'
            ).length;
            const isExpanded = Boolean(expandedAccounts[account.id] || normalizedFilter);
            const visibleTasks = isExpanded
              ? filteredTasks
              : filteredTasks.slice(0, DEFAULT_VISIBLE_TASKS);

            return (
              <div key={account.id} className="mg-rail-group">
                <button
                  type="button"
                  className={`mg-account-item ${isActive ? 'mg-account-item--active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  data-account-id={account.id}
                  onClick={() => {
                    onSelectAccount(account.id);
                    onNavigate('task');
                  }}
                >
                  <div className="mg-account-row">
                    <span className="mg-account-title-wrap">
                      <Folder size={13} aria-hidden="true" className="mg-account-folder-icon" />
                      <span className="mg-account-label">{account.label}</span>
                    </span>
                    <span className="mg-shortcut" aria-hidden="true">
                      ⌘{idx + 1}
                    </span>
                  </div>
                  <div className="mg-account-row">
                    <StatusBadge status={account.status} compact />
                    <span className="mg-task-count">
                      {activeCount > 0
                        ? `${activeCount} running`
                        : `${allAccountTasks.length} tasks`}
                    </span>
                  </div>
                </button>

                {visibleTasks.length > 0 && onSelectTask && (
                  <div className="mg-rail-subtasks">
                    {visibleTasks.map((task) => {
                      const taskSelected = isActive && task.id === activeTaskId;
                      return (
                        <button
                          key={task.id}
                          type="button"
                          className={`mg-rail-subtask ${taskSelected ? 'mg-rail-subtask--active' : ''}`}
                          onClick={() => {
                            onSelectAccount(account.id);
                            onSelectTask(account.id, task.id);
                            onNavigate('task');
                          }}
                        >
                          <span className="mg-rail-subtask-title">{task.title}</span>
                          <span className="mg-task-count">{formatRelativeAge(task.createdAt)}</span>
                        </button>
                      );
                    })}
                    {!normalizedFilter && filteredTasks.length > DEFAULT_VISIBLE_TASKS && (
                      <button
                        type="button"
                        className="mg-rail-see-all"
                        onClick={() =>
                          setExpandedAccounts((prev) => ({
                            ...prev,
                            [account.id]: !prev[account.id],
                          }))
                        }
                      >
                        {isExpanded ? 'Show less' : `See all (${filteredTasks.length})`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      <div className="mg-rail-footer">
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'accounts' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('accounts')}
        >
          <Settings size={14} aria-hidden="true" />
          <span>Accounts</span>
        </button>
      </div>
    </div>
  );
}
