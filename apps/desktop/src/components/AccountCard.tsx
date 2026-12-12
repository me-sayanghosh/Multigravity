import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Folder,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  getFolderDisplayName,
  type Account,
  type AccountIdentity,
  type Task,
} from '@multigravity/shared';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import { StatusBadge } from './StatusBadge';

const COLLAPSED_CHAT_LIMIT = 6;

export interface AccountChatGroup {
  folderLabel: string;
  folderPath: string | null;
  tasks: Task[];
}

/** Groups an account's chats by project folder (newest chat first, "General" last). */
export function groupAccountChats(tasks: readonly Task[]): AccountChatGroup[] {
  const groups = new Map<string, AccountChatGroup>();
  for (const task of [...tasks].sort((a, b) => b.createdAt - a.createdAt)) {
    const key = task.projectFolder ?? '';
    let group = groups.get(key);
    if (!group) {
      group = {
        folderLabel: task.projectFolder ? getFolderDisplayName(task.projectFolder) : 'General',
        folderPath: task.projectFolder ?? null,
        tasks: [],
      };
      groups.set(key, group);
    }
    group.tasks.push(task);
  }
  return [...groups.values()].sort((a, b) => {
    if (!a.folderPath !== !b.folderPath) return a.folderPath ? -1 : 1;
    return (b.tasks[0]?.createdAt ?? 0) - (a.tasks[0]?.createdAt ?? 0);
  });
}

export function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function accountNeedsAttention(account: Pick<Account, 'status'>): boolean {
  return account.status === 'error' || account.status === 'quota_hit';
}

export interface AccountCardProps {
  account: Account;
  identity?: AccountIdentity;
  tokens?: number;
  onNewChat?: () => void;
  tasks: Task[];
  expanded: boolean;
  busy: boolean;
  cliMissing: boolean;
  editing: boolean;
  editingLabel: string;
  onToggle: () => void;
  onOpenTask: (accountId: string, taskId: string) => void;
  onStartRename: () => void;
  onChangeRename: (value: string) => void;
  onSaveRename: () => void;
  onCancelRename: () => void;
  onReauth: () => void;
  onRemove: () => void;
}

export function AccountCard({
  account,
  identity,
  tokens = 0,
  onNewChat,
  tasks,
  expanded,
  busy,
  cliMissing,
  editing,
  editingLabel,
  onToggle,
  onOpenTask,
  onStartRename,
  onChangeRename,
  onSaveRename,
  onCancelRename,
  onReauth,
  onRemove,
}: AccountCardProps) {
  const [showAll, setShowAll] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const attention = accountNeedsAttention(account);
  const running = tasks.filter(
    (t) => t.state === 'running' || t.state === 'waiting_approval'
  ).length;
  const groups = useMemo(() => groupAccountChats(tasks), [tasks]);
  const initials = account.label
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const panelId = `mg-account-history-${account.id}`;

  let remaining = showAll ? Infinity : COLLAPSED_CHAT_LIMIT;

  return (
    <article
      className={`mg-card mg-account-card ${expanded ? 'mg-account-card--open' : ''} ${attention ? 'mg-account-card--attention' : ''}`}
    >
      <div className="mg-account-card-head">
        {editing ? (
          <div className="mg-inline-edit mg-account-card-edit">
            <input
              type="text"
              className="mg-input"
              aria-label={`Rename ${account.label}`}
              value={editingLabel}
              onChange={(e) => onChangeRename(e.target.value)}
            />
            <button
              type="button"
              className="mg-btn mg-btn--primary"
              disabled={busy}
              onClick={onSaveRename}
            >
              Save
            </button>
            <button type="button" className="mg-btn" onClick={onCancelRename}>
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="mg-account-card-toggle"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggle}
          >
            {expanded ? (
              <ChevronDown size={15} aria-hidden="true" />
            ) : (
              <ChevronRight size={15} aria-hidden="true" />
            )}
            <span className="mg-account-avatar" aria-hidden="true">
              {initials || '?'}
            </span>
            <span className="mg-account-card-title">
              <strong>{account.label}</strong>
              <span className="mg-muted mg-account-card-sub">
                {identity?.email ??
                  (account.authMethod === 'oauth-business' ? 'Business account' : 'Google account')}
              </span>
            </span>
            <StatusBadge status={account.status} />
          </button>
        )}
        <div className="mg-card-actions">
          {onNewChat && (
            <button
              type="button"
              className="mg-btn"
              disabled={busy || attention}
              onClick={onNewChat}
            >
              <Plus size={13} aria-hidden="true" />
              <span>New chat</span>
            </button>
          )}
          <button
            type="button"
            className={`mg-btn ${attention ? 'mg-btn--primary' : ''}`}
            disabled={busy || cliMissing}
            onClick={onReauth}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>{attention ? 'Sign in again' : 'Re-authenticate'}</span>
          </button>
          <button type="button" className="mg-btn" disabled={busy} onClick={onStartRename}>
            <Pencil size={13} aria-hidden="true" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            className="mg-btn mg-btn--danger"
            disabled={busy}
            onClick={() => setConfirmRemove(true)}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Remove</span>
          </button>
        </div>
      </div>

      {confirmRemove && (
        <div
          className="mg-account-confirm"
          role="alertdialog"
          aria-label={`Remove ${account.label}`}
        >
          <AlertTriangle size={14} aria-hidden="true" />
          <span>
            Remove {account.label}? Its {tasks.length} {tasks.length === 1 ? 'chat' : 'chats'} and
            sign-in are deleted from this app.
          </span>
          <button
            type="button"
            className="mg-btn mg-btn--ghost mg-btn--compact"
            onClick={() => setConfirmRemove(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="mg-btn mg-btn--danger mg-btn--compact"
            disabled={busy}
            onClick={() => {
              setConfirmRemove(false);
              onRemove();
            }}
          >
            Remove account
          </button>
        </div>
      )}

      <div className="mg-account-metrics" aria-label={`${account.label} usage`}>
        <span>
          <strong>{tasks.length}</strong> {tasks.length === 1 ? 'chat' : 'chats'}
        </span>
        <span>
          <strong>{running}</strong> running
        </span>
        <span>
          <strong>{formatTokenCount(tokens)}</strong> tokens used
        </span>
        <span>{account.authMethod === 'oauth-business' ? 'Business' : 'Personal'}</span>
      </div>

      {expanded && (
        <div
          id={panelId}
          className="mg-account-history"
          role="region"
          aria-label={`${account.label} history`}
        >
          {tasks.length === 0 ? (
            <p className="mg-muted mg-account-history-empty">
              No conversations yet on this account.
            </p>
          ) : (
            groups.map((group) => {
              if (remaining <= 0) return null;
              const shown = group.tasks.slice(0, remaining);
              remaining -= shown.length;
              return (
                <div key={group.folderPath ?? '__general'} className="mg-account-history-group">
                  <div className="mg-account-history-folder">
                    {group.folderPath ? (
                      <Folder size={12} aria-hidden="true" />
                    ) : (
                      <MessageSquare size={12} aria-hidden="true" />
                    )}
                    <span>{group.folderLabel}</span>
                  </div>
                  <ul className="mg-account-history-list">
                    {shown.map((task) => (
                      <li key={task.id}>
                        <button
                          type="button"
                          className="mg-account-history-row"
                          onClick={() => onOpenTask(account.id, task.id)}
                        >
                          <span className="mg-account-history-title">{task.title}</span>
                          <span className="mg-muted mg-account-history-time">
                            {formatRelativeTime(task.createdAt, true)}
                          </span>
                          <StatusBadge
                            status={
                              task.state === 'queued' || task.state === 'cancelled'
                                ? 'idle'
                                : task.state
                            }
                            compact
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
          {tasks.length > COLLAPSED_CHAT_LIMIT && (
            <button
              type="button"
              className="mg-link-btn mg-account-history-more"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? 'Show fewer' : `Show all ${tasks.length} chats`}
            </button>
          )}
          <div className="mg-muted mg-text-sm mg-account-profile">
            Profile: <code>{account.profileFolder}</code>
          </div>
        </div>
      )}
    </article>
  );
}
