import { ACCOUNT_STATUS_META, type Message, type Task } from '@multigravity/shared';
import { RefreshCw, Terminal } from 'lucide-react';
import type { RemoteAccountSummary } from '../store/remoteStore';

interface MobileLiveOutputScreenProps {
  account: RemoteAccountSummary | null;
  tasks: Task[];
  activeTaskId: string | null;
  messages: Message[];
  onSelectTask: (taskId: string) => void;
  onRefreshMessages: (taskId: string) => void;
}

export function MobileLiveOutputScreen({
  account,
  tasks,
  activeTaskId,
  messages,
  onSelectTask,
  onRefreshMessages,
}: MobileLiveOutputScreenProps) {
  if (!account) {
    return (
      <section className="mg-pwa-card">
        <strong>Select an account</strong>
        <p className="mg-pwa-lead">
          Pick an account from the Accounts tab to follow live logs and send prompts.
        </p>
      </section>
    );
  }

  const meta = ACCOUNT_STATUS_META[account.status];

  return (
    <section aria-label="Live output" className="mg-pwa-stack">
      <div className="mg-pwa-card">
        <div className="mg-pwa-row--between">
          <div>
            <strong>{account.label}</strong>
            <div className="mg-pwa-meta-xs">Status: {meta.label}</div>
          </div>
          {activeTaskId && (
            <button
              type="button"
              className="mg-pwa-btn mg-pwa-btn--sm"
              onClick={() => onRefreshMessages(activeTaskId)}
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Sync</span>
            </button>
          )}
        </div>

        {tasks.length > 0 && (
          <div className="mg-pwa-chip-strip">
            {tasks.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`mg-pwa-btn mg-pwa-btn--chip ${
                  t.id === activeTaskId ? 'mg-pwa-btn--primary' : ''
                }`}
                onClick={() => onSelectTask(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mg-pwa-card mg-pwa-log-box" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mg-pwa-log-empty">
            <Terminal size={14} aria-hidden="true" />
            <span>No live output messages yet for this task.</span>
          </div>
        ) : (
          messages.map((msg) => {
            const roleClass =
              msg.role === 'user'
                ? 'mg-pwa-log-entry--user'
                : msg.role === 'approval'
                  ? 'mg-pwa-log-entry--approval'
                  : '';
            return (
              <article key={msg.id} className={`mg-pwa-log-entry ${roleClass}`}>
                <div className="mg-pwa-log-role">{msg.role}</div>
                <pre className="mg-pwa-log-pre">{msg.content}</pre>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
