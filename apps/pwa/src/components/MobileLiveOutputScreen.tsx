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
        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
          Pick an account from the Accounts tab to follow live logs and send prompts.
        </p>
      </section>
    );
  }

  const meta = ACCOUNT_STATUS_META[account.status];

  return (
    <section aria-label="Live output" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="mg-pwa-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>{account.label}</strong>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Status: {meta.label}</div>
          </div>
          {activeTaskId && (
            <button
              type="button"
              className="mg-pwa-btn"
              style={{ padding: '6px 10px', fontSize: 12 }}
              onClick={() => onRefreshMessages(activeTaskId)}
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Sync</span>
            </button>
          )}
        </div>

        {tasks.length > 0 && (
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            {tasks.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`mg-pwa-btn ${t.id === activeTaskId ? 'mg-pwa-btn--primary' : ''}`}
                style={{ padding: '5px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
                onClick={() => onSelectTask(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        className="mg-pwa-card"
        style={{ minHeight: 220, maxHeight: '55dvh', overflowY: 'auto' }}
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              color: 'var(--muted)',
            }}
          >
            <Terminal size={14} aria-hidden="true" />
            <span>No live output messages yet for this task.</span>
          </div>
        ) : (
          messages.map((msg) => (
            <article
              key={msg.id}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background:
                  msg.role === 'user' ? 'rgba(59, 130, 246, 0.14)' : 'var(--surface-elevated)',
                borderLeft: `3px solid ${
                  msg.role === 'user'
                    ? 'var(--accent)'
                    : msg.role === 'approval'
                      ? 'var(--warning)'
                      : 'var(--border)'
                }`,
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  textTransform: 'uppercase',
                  color: 'var(--muted)',
                  marginBottom: 4,
                }}
              >
                {msg.role}
              </div>
              <pre
                style={{
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  fontFamily: 'inherit',
                  fontSize: 13,
                }}
              >
                {msg.content}
              </pre>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
