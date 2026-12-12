import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Puzzle,
  Sparkles,
  Folder,
  FolderPlus,
  History,
  LayoutGrid,
  SlidersHorizontal,
  MessageSquare,
  Plus,
  Search,
  Settings,
  User,
  X,
} from 'lucide-react';
import {
  getFolderDisplayName,
  type Account,
  type AccountProject,
  type Task,
} from '@multigravity/shared';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import type { ActiveScreen } from '../store/appStore';
import { StatusBadge } from './StatusBadge';
import { groupTasksAcrossAccounts, RailProjects, type RailSortBy } from './RailProjects';

export type RailGroupBy = 'project' | 'account';

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = window.localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

interface AccountRailProps {
  accounts: Account[];
  projectsByAccount?: Record<string, AccountProject[]>;
  tasksByAccount: Record<string, Task[]>;
  activeAccountId: string | null;
  activeProjectByAccount?: Record<string, string | null>;
  activeTaskId?: string | null;
  activeScreen: ActiveScreen;
  onSelectAccount: (accountId: string) => void;
  onSelectFolder?: (accountId: string, folderPath: string | null) => void;
  onConnectFolder?: (accountId: string) => void;
  onDisconnectFolder?: (accountId: string, folderPath: string) => void;
  onSelectTask?: (accountId: string, taskId: string) => void;
  onNewTask?: (accountId: string) => void;
  onNewTaskInFolder?: (accountId: string, folderPath: string | null) => void;
  onNavigate: (screen: ActiveScreen) => void;
  onOpenSettings?: () => void;
  settingsOpen?: boolean;
  /** Layout used when the user has no saved preference. */
  defaultGroupBy?: RailGroupBy;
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

export interface ProjectTaskGroup {
  key: string;
  folderPath: string | null;
  displayName: string;
  connected: boolean;
  tasks: Task[];
}

export function groupAccountTasksByFolder(
  projects: readonly AccountProject[],
  tasks: readonly Task[],
  filterQuery = ''
): ProjectTaskGroup[] {
  const normalized = filterQuery.trim().toLowerCase();
  const groupMap = new Map<string, ProjectTaskGroup>();

  for (const project of projects) {
    groupMap.set(project.folderPath, {
      key: project.folderPath,
      folderPath: project.folderPath,
      displayName: project.displayName || getFolderDisplayName(project.folderPath),
      connected: true,
      tasks: [],
    });
  }

  const generalTasks: Task[] = [];
  for (const task of tasks) {
    const folder = task.projectFolder ?? null;
    if (!folder) {
      generalTasks.push(task);
      continue;
    }
    let existing = groupMap.get(folder);
    if (!existing) {
      existing = {
        key: folder,
        folderPath: folder,
        displayName: getFolderDisplayName(folder),
        connected: false,
        tasks: [],
      };
      groupMap.set(folder, existing);
    }
    existing.tasks.push(task);
  }

  const result: ProjectTaskGroup[] = [];
  for (const group of groupMap.values()) {
    if (!normalized) {
      result.push(group);
      continue;
    }
    const folderMatches = group.displayName.toLowerCase().includes(normalized);
    const matchedTasks = folderMatches
      ? group.tasks
      : group.tasks.filter((t) => t.title.toLowerCase().includes(normalized));
    if (folderMatches || matchedTasks.length > 0) {
      result.push({ ...group, tasks: matchedTasks });
    }
  }

  const filteredGeneral = normalized
    ? generalTasks.filter((t) => t.title.toLowerCase().includes(normalized))
    : generalTasks;
  if (filteredGeneral.length > 0) {
    result.push({
      key: '__general__',
      folderPath: null,
      displayName: 'General',
      connected: false,
      tasks: filteredGeneral,
    });
  }

  return result;
}

const DEFAULT_VISIBLE_TASKS = 4;

export function AccountRail({
  accounts,
  projectsByAccount = {},
  tasksByAccount,
  activeAccountId,
  activeProjectByAccount = {},
  activeTaskId = null,
  activeScreen,
  onSelectAccount,
  onSelectFolder,
  onConnectFolder,
  onDisconnectFolder,
  onSelectTask,
  onNewTask,
  onNewTaskInFolder,
  onNavigate,
  onOpenSettings,
  settingsOpen = false,
  defaultGroupBy = 'project',
}: AccountRailProps) {
  const [groupBy, setGroupBy] = useState<RailGroupBy>(() =>
    readPref<RailGroupBy>('mg.rail.groupBy', ['project', 'account'], defaultGroupBy)
  );
  const [sortBy, setSortBy] = useState<RailSortBy>(() =>
    readPref<RailSortBy>('mg.rail.sortBy', ['recent', 'name'], 'recent')
  );
  const [runningOnly, setRunningOnly] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    try {
      window.localStorage.setItem('mg.rail.groupBy', groupBy);
      window.localStorage.setItem('mg.rail.sortBy', sortBy);
    } catch {
      /* storage unavailable */
    }
  }, [groupBy, sortBy]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [menuOpen]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [taskFilter, setTaskFilter] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [collapsedAccounts, setCollapsedAccounts] = useState<Record<string, boolean>>({});
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});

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
      container.querySelectorAll<HTMLButtonElement>(
        'button.mg-account-item, button.mg-rail-project-btn, button.mg-rail-subtask'
      )
    );
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = computeRailFocusIndex(event.key, currentIndex, buttons.length);
    if (nextIndex !== null) {
      event.preventDefault();
      buttons[nextIndex]?.focus();
    }
  };

  const normalizedFilter = taskFilter.trim().toLowerCase();
  const projectGroups = useMemo(
    () =>
      groupTasksAcrossAccounts(accounts, projectsByAccount, tasksByAccount, {
        filter: taskFilter,
        sortBy,
        runningOnly,
      }),
    [accounts, projectsByAccount, tasksByAccount, taskFilter, sortBy, runningOnly]
  );
  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;
  const activeFolder = activeAccountId ? (activeProjectByAccount[activeAccountId] ?? null) : null;

  return (
    <div className="mg-rail-body">
      <button
        type="button"
        className="mg-rail-new-btn"
        onClick={() => {
          if (activeAccountId) {
            if (onNewTaskInFolder) {
              onNewTaskInFolder(activeAccountId, activeProjectByAccount[activeAccountId] ?? null);
            } else {
              onNewTask?.(activeAccountId);
            }
          }
          onNavigate('task');
        }}
      >
        <Plus size={14} aria-hidden="true" />
        <span>New Conversation</span>
      </button>

      <div className="mg-rail-top-nav">
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'history' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('history')}
        >
          <History size={14} aria-hidden="true" />
          <span>Conversation History</span>
        </button>
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'scheduled' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('scheduled')}
        >
          <Clock size={14} aria-hidden="true" />
          <span>Scheduled Tasks</span>
        </button>
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'overview' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('overview')}
        >
          <LayoutGrid size={14} aria-hidden="true" />
          <span>Overview</span>
        </button>
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'skills' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('skills')}
        >
          <Sparkles size={14} aria-hidden="true" />
          <span>Skills</span>
        </button>
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'plugins' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('plugins')}
        >
          <Puzzle size={14} aria-hidden="true" />
          <span>Plugins</span>
        </button>
      </div>

      <div className="mg-rail-summary" aria-live="polite">
        <span className="mg-rail-summary-label">
          {groupBy === 'project' ? (
            <span>Projects</span>
          ) : (
            <span>
              {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
            </span>
          )}
          {totalRunning > 0 && (
            <span className="mg-rail-running-count">· {totalRunning} running</span>
          )}
        </span>
        <span className="mg-rail-summary-actions">
          {accounts.length > 0 && (
            <button
              type="button"
              className={`mg-rail-mini-btn ${searchOpen ? 'mg-rail-mini-btn--active' : ''}`}
              aria-label="Filter conversations"
              aria-expanded={searchOpen}
              title="Filter conversations"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) setTaskFilter('');
              }}
            >
              <Search size={12} aria-hidden="true" />
            </button>
          )}
          {groupBy === 'project' && activeAccount && onConnectFolder ? (
            <button
              type="button"
              className="mg-rail-mini-btn"
              aria-label="Connect project folder"
              title={`Connect a project folder to ${activeAccount.label}`}
              onClick={() => onConnectFolder(activeAccount.id)}
            >
              <FolderPlus size={12} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="mg-rail-mini-btn"
              aria-label="Add account"
              title="Manage accounts"
              onClick={() => onNavigate('accounts')}
            >
              <FolderPlus size={12} aria-hidden="true" />
            </button>
          )}
          <span className="mg-rail-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className={`mg-rail-mini-btn ${menuOpen ? 'mg-rail-mini-btn--active' : ''}`}
              aria-label="Sidebar view options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="View options"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className="mg-rail-menu" role="menu" aria-label="Sidebar view options">
                <div className="mg-rail-menu-row">
                  <span>Group by</span>
                  <span className="mg-rail-menu-seg" role="group" aria-label="Group by">
                    {(['project', 'account'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="menuitemradio"
                        aria-checked={groupBy === g}
                        className={groupBy === g ? 'is-on' : ''}
                        onClick={() => setGroupBy(g)}
                      >
                        {g === 'project' ? 'Project' : 'Account'}
                      </button>
                    ))}
                  </span>
                </div>
                <div className="mg-rail-menu-row">
                  <span>Sort by</span>
                  <span className="mg-rail-menu-seg" role="group" aria-label="Sort by">
                    {(['recent', 'name'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        role="menuitemradio"
                        aria-checked={sortBy === k}
                        className={sortBy === k ? 'is-on' : ''}
                        onClick={() => setSortBy(k)}
                      >
                        {k === 'recent' ? 'Recent' : 'Name'}
                      </button>
                    ))}
                  </span>
                </div>
                <label className="mg-rail-menu-row mg-rail-menu-check">
                  <span>Running only</span>
                  <input
                    type="checkbox"
                    checked={runningOnly}
                    onChange={(e) => setRunningOnly(e.target.checked)}
                  />
                </label>
                {accounts.length > 1 && (
                  <div className="mg-rail-menu-accounts">
                    <span className="mg-rail-menu-heading">New chats use</span>
                    {accounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={activeAccount?.id === acc.id}
                        className={activeAccount?.id === acc.id ? 'is-on' : ''}
                        onClick={() => {
                          onSelectAccount(acc.id);
                          setMenuOpen(false);
                        }}
                      >
                        <span>{acc.label}</span>
                        <StatusBadge status={acc.status} compact />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </span>
        </span>
      </div>

      {searchOpen && (
        <input
          type="search"
          aria-label="Filter sidebar conversations"
          className="mg-input mg-rail-search"
          placeholder="Search accounts, folders, or chats..."
          value={taskFilter}
          onChange={(e) => setTaskFilter(e.target.value)}
        />
      )}

      <nav
        ref={listRef}
        className="mg-rail-list"
        aria-label={groupBy === 'project' ? 'Projects' : 'Accounts'}
        onKeyDown={handleListKeyDown}
      >
        {accounts.length > 0 && groupBy === 'project' ? (
          <RailProjects
            groups={projectGroups}
            accounts={accounts}
            activeAccountId={activeAccountId}
            activeTaskId={activeTaskId}
            activeFolderPath={activeFolder}
            taskScreenActive={activeScreen === 'task'}
            forceExpand={Boolean(normalizedFilter) || runningOnly}
            onOpenTask={(accountId, taskId) => {
              onSelectAccount(accountId);
              onSelectTask?.(accountId, taskId);
              onNavigate('task');
            }}
            onOpenFolder={(accountId, folderPath) => {
              if (onSelectFolder) onSelectFolder(accountId, folderPath);
              else onSelectAccount(accountId);
              onNavigate('task');
            }}
            onNewInFolder={(accountId, folderPath) => {
              if (onNewTaskInFolder) onNewTaskInFolder(accountId, folderPath);
              else onNewTask?.(accountId);
              onNavigate('task');
            }}
            onConnectFolder={
              activeAccount && onConnectFolder ? () => onConnectFolder(activeAccount.id) : undefined
            }
          />
        ) : accounts.length === 0 ? (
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
            const isAccountCurrent = account.id === activeAccountId && activeScreen === 'task';
            const accountProjects = projectsByAccount[account.id] ?? [];
            const allAccountTasks = tasksByAccount[account.id] ?? [];
            const accountMatchesFilter =
              Boolean(normalizedFilter) && account.label.toLowerCase().includes(normalizedFilter);
            const groups = groupAccountTasksByFolder(
              accountProjects,
              allAccountTasks,
              accountMatchesFilter ? '' : normalizedFilter
            );
            if (normalizedFilter && !accountMatchesFilter && groups.length === 0) {
              return null;
            }
            const activeFolderPath = activeProjectByAccount[account.id] ?? null;
            const isHeaderHighlighted = isAccountCurrent && !activeTaskId && !activeFolderPath;
            const accountCollapsed = Boolean(collapsedAccounts[account.id] && !normalizedFilter);

            return (
              <div key={account.id} className="mg-rail-group">
                <div
                  className={`mg-account-header-row ${isHeaderHighlighted ? 'mg-account-header-row--active' : ''}`}
                >
                  <button
                    type="button"
                    className={`mg-account-item ${isHeaderHighlighted ? 'mg-account-item--active' : ''} ${isAccountCurrent ? 'mg-account-item--current' : ''}`}
                    aria-current={isAccountCurrent ? 'page' : undefined}
                    data-account-id={account.id}
                    title={`${account.label} (⌘${idx + 1})`}
                    onClick={() => {
                      onSelectAccount(account.id);
                      onNavigate('task');
                    }}
                  >
                    <span className="mg-account-title-wrap">
                      <span className="mg-account-avatar" aria-hidden="true">
                        <User size={11} aria-hidden="true" />
                      </span>
                      <span className="mg-account-label">{account.label}</span>
                    </span>
                    <span className="mg-account-right">
                      <StatusBadge status={account.status} compact />
                    </span>
                  </button>
                  <div className="mg-account-actions">
                    {onConnectFolder && (
                      <button
                        type="button"
                        className="mg-rail-mini-btn"
                        aria-label={`Connect folder for ${account.label}`}
                        title={`Connect folder to ${account.label}`}
                        onClick={() => onConnectFolder(account.id)}
                      >
                        <FolderPlus size={12} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="mg-rail-mini-btn"
                      aria-label={
                        accountCollapsed ? `Expand ${account.label}` : `Collapse ${account.label}`
                      }
                      aria-expanded={!accountCollapsed}
                      onClick={() =>
                        setCollapsedAccounts((prev) => ({
                          ...prev,
                          [account.id]: !prev[account.id],
                        }))
                      }
                    >
                      {accountCollapsed ? (
                        <ChevronRight size={12} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={12} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {!accountCollapsed && (
                  <div className="mg-rail-projects">
                    {groups.map((group) => {
                      const folderKey = `${account.id}:${group.key}`;
                      const folderCollapsed = Boolean(
                        collapsedFolders[folderKey] && !normalizedFilter
                      );
                      const isFolderSelected =
                        isAccountCurrent &&
                        group.folderPath !== null &&
                        activeFolderPath === group.folderPath &&
                        !activeTaskId;
                      const isFolderExpanded = Boolean(
                        expandedFolders[folderKey] || normalizedFilter
                      );
                      const visibleGroupTasks = isFolderExpanded
                        ? group.tasks
                        : group.tasks.slice(0, DEFAULT_VISIBLE_TASKS);

                      return (
                        <div key={group.key} className="mg-rail-project-group">
                          <div
                            className={`mg-rail-project-row ${isFolderSelected ? 'mg-rail-project-row--active' : ''}`}
                          >
                            <button
                              type="button"
                              className="mg-rail-project-btn"
                              title={group.folderPath ?? 'Unfoldered chats'}
                              onClick={() => {
                                if (onSelectFolder) {
                                  onSelectFolder(account.id, group.folderPath);
                                } else {
                                  onSelectAccount(account.id);
                                }
                                onNavigate('task');
                              }}
                            >
                              {group.folderPath ? (
                                <Folder
                                  size={12}
                                  aria-hidden="true"
                                  className="mg-rail-project-icon"
                                />
                              ) : (
                                <MessageSquare
                                  size={12}
                                  aria-hidden="true"
                                  className="mg-rail-project-icon"
                                />
                              )}
                              <span className="mg-rail-project-name">{group.displayName}</span>
                            </button>
                            <div className="mg-rail-project-actions">
                              {(onNewTaskInFolder || onNewTask) && (
                                <button
                                  type="button"
                                  className="mg-rail-mini-btn"
                                  aria-label={`New conversation in ${group.displayName}`}
                                  title={`New chat in ${group.displayName}`}
                                  onClick={() => {
                                    if (onNewTaskInFolder) {
                                      onNewTaskInFolder(account.id, group.folderPath);
                                    } else {
                                      onNewTask?.(account.id);
                                    }
                                    onNavigate('task');
                                  }}
                                >
                                  <Plus size={11} aria-hidden="true" />
                                </button>
                              )}
                              {group.connected && group.folderPath && onDisconnectFolder && (
                                <button
                                  type="button"
                                  className="mg-rail-mini-btn"
                                  aria-label={`Disconnect ${group.displayName} from ${account.label}`}
                                  title={`Disconnect ${group.displayName}`}
                                  onClick={() => onDisconnectFolder(account.id, group.folderPath!)}
                                >
                                  <X size={11} aria-hidden="true" />
                                </button>
                              )}
                              {group.tasks.length > 0 && (
                                <button
                                  type="button"
                                  className="mg-rail-mini-btn"
                                  aria-label={
                                    folderCollapsed
                                      ? `Expand ${group.displayName}`
                                      : `Collapse ${group.displayName}`
                                  }
                                  aria-expanded={!folderCollapsed}
                                  onClick={() =>
                                    setCollapsedFolders((prev) => ({
                                      ...prev,
                                      [folderKey]: !prev[folderKey],
                                    }))
                                  }
                                >
                                  {folderCollapsed ? (
                                    <ChevronRight size={11} aria-hidden="true" />
                                  ) : (
                                    <ChevronDown size={11} aria-hidden="true" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {!folderCollapsed && visibleGroupTasks.length > 0 && onSelectTask && (
                            <div className="mg-rail-subtasks">
                              {visibleGroupTasks.map((task) => {
                                const taskSelected = isAccountCurrent && task.id === activeTaskId;
                                const taskLive =
                                  task.state === 'running' || task.state === 'waiting_approval';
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
                                    {taskLive ? (
                                      <span
                                        className="mg-task-live-dot"
                                        aria-label={
                                          task.state === 'waiting_approval' ? 'Waiting' : 'Running'
                                        }
                                      />
                                    ) : (
                                      <span className="mg-task-count">
                                        {formatRelativeTime(task.createdAt, true)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                              {!normalizedFilter && group.tasks.length > DEFAULT_VISIBLE_TASKS && (
                                <button
                                  type="button"
                                  className="mg-rail-see-all"
                                  onClick={() =>
                                    setExpandedFolders((prev) => ({
                                      ...prev,
                                      [folderKey]: !prev[folderKey],
                                    }))
                                  }
                                >
                                  {isFolderExpanded
                                    ? 'Show less'
                                    : `See all (${group.tasks.length})`}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {accountProjects.length === 0 && !normalizedFilter && onConnectFolder && (
                      <button
                        type="button"
                        className="mg-rail-connect-inline"
                        onClick={() => onConnectFolder(account.id)}
                      >
                        <FolderPlus size={12} aria-hidden="true" />
                        <span>Connect project folder</span>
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
        {onOpenSettings && (
          <button
            type="button"
            className={`mg-nav-btn ${settingsOpen ? 'mg-nav-btn--active' : ''}`}
            data-testid="rail-settings-btn"
            onClick={onOpenSettings}
          >
            <Settings size={14} aria-hidden="true" />
            <span>Settings</span>
          </button>
        )}
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'accounts' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('accounts')}
        >
          <User size={14} aria-hidden="true" />
          <span>Accounts</span>
        </button>
      </div>
    </div>
  );
}
