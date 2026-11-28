import { useState } from 'react';
import type { ChangeSet } from '@multigravity/shared';
import { Check, FileDiff, MessageSquare, RefreshCw, X } from 'lucide-react';

interface MobileDiffReviewScreenProps {
  taskTitle: string | null;
  changeSet: ChangeSet | null;
  onRefresh: () => Promise<void> | void;
  onReview: (
    changeSetId: string,
    decision: 'approved' | 'rejected' | 'changes_requested',
    comment?: string
  ) => Promise<void> | void;
}

export function MobileDiffReviewScreen({
  taskTitle,
  changeSet,
  onRefresh,
  onReview,
}: MobileDiffReviewScreenProps) {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const files = changeSet?.files ?? [];
  const activePath = files.find((f) => f.path === selectedFile)?.path ?? files[0]?.path ?? null;

  const submit = async (decision: 'approved' | 'rejected' | 'changes_requested') => {
    if (!changeSet || busy) return;
    setBusy(true);
    try {
      await onReview(changeSet.id, decision, comment.trim() || undefined);
      if (decision === 'changes_requested') setComment('');
    } finally {
      setBusy(false);
    }
  };

  const sections = (changeSet?.diff ?? '').split(/(?=^diff --git )/m);
  const activePatch =
    (activePath
      ? sections.find((s) => s.includes(` b/${activePath}`) || s.includes(` a/${activePath}`))
      : changeSet?.diff) ??
    changeSet?.diff ??
    '';

  return (
    <section
      aria-label="Remote diff review"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div className="mg-pwa-card">
        <div
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
        >
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <FileDiff size={15} aria-hidden="true" />
            <span>{taskTitle ? `Diff: ${taskTitle}` : 'Diff Review'}</span>
          </strong>
          <button
            type="button"
            className="mg-pwa-btn"
            style={{ padding: '5px 10px', fontSize: 12 }}
            onClick={() => void onRefresh()}
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
        {changeSet && (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            State: <span className="mg-pwa-badge">{changeSet.reviewState}</span>
          </div>
        )}
      </div>

      {!changeSet || files.length === 0 ? (
        <div className="mg-pwa-card" style={{ color: 'var(--muted)', fontSize: 13 }}>
          No file edits detected in this task&apos;s editable worktrees yet.
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                className={`mg-pwa-btn ${activePath === f.path ? 'mg-pwa-btn--primary' : ''}`}
                style={{ padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
                onClick={() => setSelectedFile(f.path)}
              >
                {f.path} (+{f.additions} -{f.deletions})
              </button>
            ))}
          </div>

          <div
            className="mg-pwa-card"
            style={{
              maxHeight: '42dvh',
              overflowY: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 11,
            }}
          >
            {activePatch.split('\n').map((line, i) => {
              const color = line.startsWith('+')
                ? '#86efac'
                : line.startsWith('-')
                  ? '#fca5a5'
                  : 'var(--text)';
              return (
                <div key={i} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', color }}>
                  {line || ' '}
                </div>
              );
            })}
          </div>

          <div className="mg-pwa-card">
            <textarea
              aria-label="Remote diff comment"
              className="mg-pwa-input"
              rows={2}
              placeholder="Optional change request or review comment..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="mg-pwa-btn mg-pwa-btn--danger"
                disabled={busy}
                onClick={() => void submit('rejected')}
              >
                <X size={14} aria-hidden="true" />
                <span>Reject</span>
              </button>
              <button
                type="button"
                className="mg-pwa-btn"
                disabled={busy || !comment.trim()}
                onClick={() => void submit('changes_requested')}
              >
                <MessageSquare size={14} aria-hidden="true" />
                <span>Request Changes</span>
              </button>
            </div>
            <button
              type="button"
              className="mg-pwa-btn mg-pwa-btn--primary"
              disabled={busy}
              onClick={() => void submit('approved')}
            >
              <Check size={14} aria-hidden="true" />
              <span>Approve &amp; Apply</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
