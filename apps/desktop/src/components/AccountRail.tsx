import { LayoutGrid, Plus, Users } from 'lucide-react';
import { MAX_ACCOUNTS, type Account, type Task } from '@multigravity/shared';
import type { ActiveScreen } from '../store/appStore';
import { StatusBadge } from './StatusBadge';

interface AccountRailProps {
  accounts: Account[];
  tasksByAccount: Record<string, Task[]>;
  activeAccountId: string | null;
  activeScreen: ActiveScreen;
  onSelectAccount: (accountId: string) => void;
  onNavigate: (screen: ActiveScreen) => void;
}

export function AccountRail({
  accounts,
  tasksByAccount,
  activeAccountId,
  activeScreen,
  onSelectAccount,
  onNavigate,
}: AccountRailProps) {
  const totalRunning = accounts.reduce((acc, item) => {
    const tasks = tasksByAccount[item.id] ?? [];
    return (
      acc + tasks.filter((t) => t.state === 'running' || t.state === 'waiting_approval').length
    );
  }, 0);

  return (
    <div className="mg-rail-body">
      <div className="mg-rail-summary" aria-live="polite">
        <span>
          {accounts.length}/{MAX_ACCOUNTS} accounts
        </span>
        <span>{totalRunning} running</span>
      </div>

      <nav className="mg-rail-list" aria-label="Accounts">
        {accounts.length === 0 ? (
          <div className="mg-rail-empty">
            <p>No accounts connected yet.</p>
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
            const accountTasks = tasksByAccount[account.id] ?? [];
            const activeCount = accountTasks.filter(
              (t) => t.state === 'running' || t.state === 'waiting_approval'
            ).length;

            return (
              <button
                key={account.id}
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
                  <span className="mg-account-label">{account.label}</span>
                  <span className="mg-shortcut" aria-hidden="true">
                    ⌘{idx + 1}
                  </span>
                </div>
                <div className="mg-account-row">
                  <StatusBadge status={account.status} compact />
                  <span className="mg-task-count">
                    {activeCount > 0 ? `${activeCount} running` : `${accountTasks.length} tasks`}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </nav>

      <div className="mg-rail-footer">
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'overview' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('overview')}
        >
          <LayoutGrid size={15} aria-hidden="true" />
          <span>Overview</span>
        </button>
        <button
          type="button"
          className={`mg-nav-btn ${activeScreen === 'accounts' ? 'mg-nav-btn--active' : ''}`}
          onClick={() => onNavigate('accounts')}
        >
          <Users size={15} aria-hidden="true" />
          <span>Accounts</span>
        </button>
      </div>
    </div>
  );
}
