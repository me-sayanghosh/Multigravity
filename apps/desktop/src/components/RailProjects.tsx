import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  MessageSquare,
  Pin,
  Plus,
} from 'lucide-react';
import {
  getFolderDisplayName,
  type Account,
  type AccountProject,
  type Task,
} from '@multigravity/shared';
import { RailTaskRow, type RailTaskActions } from './RailTaskRow';

export type RailSortBy = 'recent' | 'name';

export interface RailTaskEntry {
  task: Task;
  accountId: string;
}

export interface RailProjectGroup {
  key: string;
  folderPath: string | null;
  displayName: string;
  /** Accounts that have this folder connected. */
  accountIds: string[];
  entries: RailTaskEntry[];
}

const isLive = (t: Task) => t.state === 'running' || t.state === 'waiting_approval';

/** Merges every account's chats into folder groups (Antigravity-style "Projects" list). */
export function groupTasksAcrossAccounts(
  accounts: readonly Account[],
  projectsByAccount: Record<string, AccountProject[]>,
  tasksByAccount: Record<string, Task[]>,
  options: {
    filter?: string;
    sortBy?: RailSortBy;
    runningOnly?: boolean;
    /** 'hide' (default) drops archived chats; 'only' shows nothing else. */
    archived?: 'hide' | 'only';
  } = {}
): RailProjectGroup[] {
  const filter = (options.filter ?? '').trim().toLowerCase();
  const groups = new Map<string, RailProjectGroup>();
  const ensure = (folderPath: string | null, display?: string): RailProjectGroup => {
    const key = folderPath ?? '__general__';
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        folderPath,
        displayName: folderPath ? display || getFolderDisplayName(folderPath) : 'General',
        accountIds: [],
        entries: [],
      };
      groups.set(key, g);
    }
    return g;
  };

  for (const account of accounts) {
    for (const project of projectsByAccount[account.id] ?? []) {
      const g = ensure(project.folderPath, project.displayName);
      if (!g.accountIds.includes(account.id)) g.accountIds.push(account.id);
    }
    for (const task of tasksByAccount[account.id] ?? []) {
      if (options.runningOnly && !isLive(task)) continue;
      if (Boolean(task.archivedAt) !== (options.archived === 'only')) continue;
      ensure(task.projectFolder ?? null).entries.push({ task, accountId: account.id });
    }
  }

  const out: RailProjectGroup[] = [];
  for (const g of groups.values()) {
    let entries = g.entries;
    if (filter && !g.displayName.toLowerCase().includes(filter)) {
      entries = entries.filter((e) => e.task.title.toLowerCase().includes(filter));
      if (entries.length === 0) continue;
    }
    if (options.runningOnly && entries.length === 0) continue;
    entries = [...entries].sort((a, b) =>
      options.sortBy === 'name'
        ? a.task.title.localeCompare(b.task.title)
        : b.task.createdAt - a.task.createdAt
    );
    // General chats only appear when they exist; folders stay visible even if empty.
    if (g.folderPath === null && entries.length === 0) continue;
    out.push({ ...g, entries });
  }

  const newest = (g: RailProjectGroup) => g.entries[0]?.task.createdAt ?? 0;
  return out.sort((a, b) => {
    if ((a.folderPath === null) !== (b.folderPath === null)) return a.folderPath === null ? 1 : -1;
    return options.sortBy === 'name'
      ? a.displayName.localeCompare(b.displayName)
      : newest(b) - newest(a);
  });
}

/** Splits pinned chats out so they can be shown in their own section above the folders. */
export function extractPinned(groups: RailProjectGroup[]): {
  pinned: RailTaskEntry[];
  rest: RailProjectGroup[];
} {
  const pinned: RailTaskEntry[] = [];
  const rest: RailProjectGroup[] = [];
  for (const g of groups) {
    const keep: RailTaskEntry[] = [];
    for (const e of g.entries) (e.task.pinnedAt ? pinned : keep).push(e);
    // A group that only existed for its pinned chats disappears from the folder list.
    if (keep.length > 0 || g.folderPath !== null) rest.push({ ...g, entries: keep });
  }
  pinned.sort((a, b) => (b.task.pinnedAt ?? 0) - (a.task.pinnedAt ?? 0));
  return { pinned, rest };
}

const VISIBLE = 5;

export interface RailProjectsProps {
  groups: RailProjectGroup[];
  accounts: Account[];
  activeAccountId: string | null;
  activeTaskId: string | null;
  activeFolderPath: string | null;
  taskScreenActive: boolean;
  forceExpand: boolean;
  onOpenTask: (accountId: string, taskId: string) => void;
  onOpenFolder: (accountId: string, folderPath: string | null) => void;
  onNewInFolder: (accountId: string, folderPath: string | null) => void;
  onConnectFolder?: () => void;
  actions?: RailTaskActions;
  /** Show the "Archived" empty state wording instead of "No chats yet". */
  archivedView?: boolean;
}

/** Account that should own an action on a folder: the active one if it has it, else the first. */
export function pickAccountForGroup(
  group: RailProjectGroup,
  activeAccountId: string | null,
  fallbackAccountId: string | null
): string | null {
  const holders = new Set([...group.accountIds, ...group.entries.map((e) => e.accountId)]);
  if (activeAccountId && (holders.has(activeAccountId) || group.folderPath === null)) {
    return activeAccountId;
  }
  return group.entries[0]?.accountId ?? group.accountIds[0] ?? fallbackAccountId;
}

export function RailProjects({
  groups,
  accounts,
  activeAccountId,
  activeTaskId,
  activeFolderPath,
  taskScreenActive,
  forceExpand,
  onOpenTask,
  onOpenFolder,
  onNewInFolder,
  onConnectFolder,
  actions,
  archivedView = false,
}: RailProjectsProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const multi = accounts.length > 1;
  const fallback = activeAccountId ?? accounts[0]?.id ?? null;
  const { pinned, rest } = archivedView ? { pinned: [], rest: groups } : extractPinned(groups);

  if (groups.length === 0) {
    return (
      <div className="mg-rail-empty">
        <p style={{ margin: 0 }}>{archivedView ? 'No archived chats.' : 'No chats yet.'}</p>
        {onConnectFolder && (
          <button type="button" className="mg-rail-connect-inline" onClick={onConnectFolder}>
            <FolderPlus size={12} aria-hidden="true" />
            <span>Connect project folder</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      {pinned.length > 0 && (
        <div className="mg-rail-project-group">
          <div className="mg-rail-project-row">
            <span className="mg-rail-project-btn mg-rail-pinned-head">
              <Pin size={13} aria-hidden="true" className="mg-rail-project-icon" />
              <span className="mg-rail-project-name">Pinned</span>
            </span>
          </div>
          <div className="mg-rail-subtasks">
            {pinned.map(({ task, accountId }) => {
              const account = accountById.get(accountId);
              return (
                <RailTaskRow
                  key={task.id}
                  task={task}
                  selected={taskScreenActive && task.id === activeTaskId}
                  accountChip={
                    multi && account ? account.label.slice(0, 2).toUpperCase() : undefined
                  }
                  accountLabel={account?.label}
                  actions={actions}
                  onOpen={() => onOpenTask(accountId, task.id)}
                />
              );
            })}
          </div>
        </div>
      )}
      {rest.map((group) => {
        const isCollapsed = Boolean(collapsed[group.key]) && !forceExpand;
        const expandedAll = Boolean(showAll[group.key]) || forceExpand;
        const shown = expandedAll ? group.entries : group.entries.slice(0, VISIBLE);
        const owner = pickAccountForGroup(group, activeAccountId, fallback);
        const folderActive =
          taskScreenActive &&
          group.folderPath !== null &&
          activeFolderPath === group.folderPath &&
          !activeTaskId;
        return (
          <div key={group.key} className="mg-rail-project-group">
            <div
              className={`mg-rail-project-row ${folderActive ? 'mg-rail-project-row--active' : ''}`}
            >
              <button
                type="button"
                className="mg-rail-project-btn"
                title={group.folderPath ?? 'Chats without a folder'}
                onClick={() => owner && onOpenFolder(owner, group.folderPath)}
              >
                {group.folderPath ? (
                  <Folder size={13} aria-hidden="true" className="mg-rail-project-icon" />
                ) : (
                  <MessageSquare size={13} aria-hidden="true" className="mg-rail-project-icon" />
                )}
                <span className="mg-rail-project-name">{group.displayName}</span>
              </button>
              <div className="mg-rail-project-actions">
                {owner && (
                  <button
                    type="button"
                    className="mg-rail-mini-btn"
                    aria-label={`New conversation in ${group.displayName}`}
                    title={`New chat in ${group.displayName}`}
                    onClick={() => onNewInFolder(owner, group.folderPath)}
                  >
                    <Plus size={12} aria-hidden="true" />
                  </button>
                )}
                {group.entries.length > 0 && (
                  <button
                    type="button"
                    className="mg-rail-mini-btn"
                    aria-label={
                      isCollapsed ? `Expand ${group.displayName}` : `Collapse ${group.displayName}`
                    }
                    aria-expanded={!isCollapsed}
                    onClick={() => setCollapsed((p) => ({ ...p, [group.key]: !p[group.key] }))}
                  >
                    {isCollapsed ? (
                      <ChevronRight size={12} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={12} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {!isCollapsed && shown.length > 0 && (
              <div className="mg-rail-subtasks">
                {shown.map(({ task, accountId }) => {
                  const account = accountById.get(accountId);
                  return (
                    <RailTaskRow
                      key={task.id}
                      task={task}
                      selected={taskScreenActive && task.id === activeTaskId}
                      accountChip={
                        multi && account ? account.label.slice(0, 2).toUpperCase() : undefined
                      }
                      accountLabel={account?.label}
                      actions={actions}
                      onOpen={() => onOpenTask(accountId, task.id)}
                    />
                  );
                })}
                {!forceExpand && group.entries.length > VISIBLE && (
                  <button
                    type="button"
                    className="mg-rail-see-all"
                    onClick={() => setShowAll((p) => ({ ...p, [group.key]: !p[group.key] }))}
                  >
                    {expandedAll ? 'Show less' : `Show ${group.entries.length - VISIBLE} More`}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
