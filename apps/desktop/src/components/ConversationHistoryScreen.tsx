import { useMemo, useState } from 'react';
import { ArrowUpRight, Folder, History, Plus, Search } from 'lucide-react';
import {
  getFolderDisplayName,
  type Account,
  type AccountStatus,
  type Task,
} from '@multigravity/shared';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import { StatusBadge } from './StatusBadge';

function toBadgeStatus(state: Task['state']): AccountStatus {
  if (state === 'queued' || state === 'cancelled') return 'idle';
  return state;
}

export interface HistoryRow {
  task: Task;
  account: Account;
  projectLabel: string;
}

export function filterHistoryRows(
  accounts: readonly Account[],
  tasksByAccount: Record<string, Task[]>,
  query: string,
  accountFilter: string
): HistoryRow[] {
  const normalized = query.trim().toLowerCase();
  const rows: HistoryRow[] = [];

  for (const account of accounts) {
    if (accountFilter !== 'all' && account.id !== accountFilter) continue;
    const tasks = tasksByAccount[account.id] ?? [];
    for (const task of tasks) {
      const projectLabel = task.projectFolder
        ? getFolderDisplayName(task.projectFolder)
        : 'Conversations';
      if (normalized) {
        const match =
          task.title.toLowerCase().includes(normalized) ||
          projectLabel.toLowerCase().includes(normalized) ||
          account.label.toLowerCase().includes(normalized);
        if (!match) continue;
      }
      rows.push({ task, account, projectLabel });
    }
  }

  return rows.sort((a, b) => b.task.createdAt - a.task.createdAt);
}

interface ConversationHistoryScreenProps {
  accounts: Account[];
  tasksByAccount: Record<string, Task[]>;
  onOpenTask: (accountId: string, taskId: string) => void;
  onNewConversation: () => void;
}

export function ConversationHistoryScreen({
  accounts,
  tasksByAccount,
  onOpenTask,
  onNewConversation,
}: ConversationHistoryScreenProps) {
  const [query, setQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');

  const rows = useMemo(
    () => filterHistoryRows(accounts, tasksByAccount, query, accountFilter),
    [accounts, tasksByAccount, query, accountFilter]
  );

  return (
    <section className="mg-panel mg-history-panel" aria-label="Conversation History">
      <div className="mg-ag-section-header">
        <div>
          <h1 className="mg-task-title">Conversation History</h1>
          <p className="mg-muted">
            Resume any parallel conversation across connected accounts and project folders.
          </p>
        </div>
        <button type="button" className="mg-btn mg-btn--primary" onClick={onNewConversation}>
          <Plus size={14} aria-hidden="true" />
          <span>New Conversation</span>
        </button>
      </div>

      <div className="mg-history-toolbar">
        <div className="mg-history-search-wrap">
          <Search size={14} className="mg-history-search-icon" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search conversations"
            className="mg-input mg-history-search"
            placeholder="Search conversations, projects, or accounts..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {accounts.length > 1 && (
          <select
            aria-label="Filter by account"
            className="mg-select"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
          >
            <option value="all">All accounts</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.label}
              </option>
            ))}
          </select>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="mg-ag-empty-card">
          <History size={22} aria-hidden="true" />
          <strong>No conversations yet</strong>
          <p className="mg-muted">
            Start a new conversation in any project folder to see your history here.
          </p>
          <button type="button" className="mg-btn mg-btn--secondary" onClick={onNewConversation}>
            <span>Start a conversation</span>
          </button>
        </div>
      ) : (
        <ul className="mg-history-list">
          {rows.map(({ task, account, projectLabel }) => (
            <li key={task.id} className="mg-history-item">
              <button
                type="button"
                className="mg-history-row-btn"
                onClick={() => onOpenTask(account.id, task.id)}
              >
                <div className="mg-history-row-main">
                  <strong className="mg-history-row-title">{task.title}</strong>
                  <div className="mg-history-row-meta">
                    <span className="mg-history-project-chip">
                      <Folder size={11} aria-hidden="true" />
                      <span>{projectLabel}</span>
                    </span>
                    <span>{account.label}</span>
                    <span>{task.model}</span>
                    <span>{formatRelativeTime(task.createdAt, true)}</span>
                  </div>
                </div>
                <div className="mg-history-row-right">
                  <StatusBadge status={toBadgeStatus(task.state)} compact />
                  <ArrowUpRight size={14} aria-hidden="true" />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
