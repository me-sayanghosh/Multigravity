import { ACCOUNT_STATUS_META, type ApprovalRequestPayload, type Task } from '@multigravity/shared';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CirclePause,
  Gauge,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import type { RemoteAccountSummary } from '../store/remoteStore';

function renderStatusIcon(status: RemoteAccountSummary['status']) {
  switch (status) {
    case 'running':
      return <Loader2 size={12} aria-hidden="true" />;
    case 'waiting_approval':
      return <ShieldAlert size={12} aria-hidden="true" />;
    case 'done':
      return <CheckCircle2 size={12} aria-hidden="true" />;
    case 'quota_hit':
      return <Gauge size={12} aria-hidden="true" />;
    case 'error':
      return <AlertTriangle size={12} aria-hidden="true" />;
    default:
      return <CirclePause size={12} aria-hidden="true" />;
  }
}

interface MobileAccountsScreenProps {
  accounts: RemoteAccountSummary[];
  tasksByAccount: Record<string, Task[]>;
  approvalsById: Record<string, ApprovalRequestPayload>;
  selectedAccountId: string | null;
  onSelectAccount: (accountId: string) => void;
}

export function MobileAccountsScreen({
  accounts,
  tasksByAccount,
  approvalsById,
  selectedAccountId,
  onSelectAccount,
}: MobileAccountsScreenProps) {
  const pendingList = Object.values(approvalsById);

  if (accounts.length === 0) {
    return (
      <section className="mg-pwa-card" aria-label="Accounts list">
        <strong>Connected Accounts</strong>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
          Waiting for desktop accounts snapshot or add an account in Multi-Gravity Desktop.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Accounts list"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {accounts.map((acc) => {
        const meta = ACCOUNT_STATUS_META[acc.status];
        const tasks = tasksByAccount[acc.id] ?? [];
        const activeTask =
          tasks.find((t) => t.state === 'running' || t.state === 'waiting_approval') ?? tasks[0];
        const accountApprovals = pendingList.filter((a) => a.accountId === acc.id).length;

        return (
          <button
            key={acc.id}
            type="button"
            className="mg-pwa-card"
            onClick={() => onSelectAccount(acc.id)}
            style={{
              textAlign: 'left',
              cursor: 'pointer',
              borderColor: selectedAccountId === acc.id ? 'var(--accent)' : 'var(--border)',
              color: 'inherit',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 15 }}>{acc.label}</strong>
              <span className="mg-pwa-badge" data-tone={meta.tone}>
                {renderStatusIcon(acc.status)}
                <span>{meta.label}</span>
              </span>
            </div>

            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              {activeTask ? (
                <>
                  <span>{activeTask.title}</span>
                  <span> • {activeTask.model}</span>
                  <span> ({activeTask.effort})</span>
                </>
              ) : (
                'No tasks started yet'
              )}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 12,
              }}
            >
              <span style={{ color: accountApprovals > 0 ? 'var(--warning)' : 'var(--muted)' }}>
                {accountApprovals > 0
                  ? `${accountApprovals} pending approval`
                  : `${tasks.length} task${tasks.length === 1 ? '' : 's'}`}
              </span>
              <span
                style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--accent)' }}
              >
                Live Output <ChevronRight size={14} aria-hidden="true" />
              </span>
            </div>
          </button>
        );
      })}
    </section>
  );
}
