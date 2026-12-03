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
    <section aria-label="Remote diff review" className="mg-pwa-stack">
      <div className="mg-pwa-card">
        <div className="mg-pwa-row--between">
          <strong className="mg-pwa-inline-title mg-pwa-inline-title--lg">
            <FileDiff size={15} aria-hidden="true" />
            <span>{taskTitle ? `Diff: ${taskTitle}` : 'Diff Review'}</span>
          </strong>
          <button
            type="button"
            className="mg-pwa-btn mg-pwa-btn--sm"
            onClick={() => void onRefresh()}
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
        {changeSet && (
          <div className="mg-pwa-meta">
            State: <span className="mg-pwa-badge">{changeSet.reviewState}</span>
          </div>
        )}
      </div>

      {!changeSet || files.length === 0 ? (
        <div className="mg-pwa-card mg-pwa-card--muted">
          No file edits detected in this task&apos;s editable worktrees yet.
        </div>
      ) : (
        <>
          <div className="mg-pwa-chip-strip">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                className={`mg-pwa-btn mg-pwa-btn--chip ${
                  activePath === f.path ? 'mg-pwa-btn--primary' : ''
                }`}
                onClick={() => setSelectedFile(f.path)}
              >
                {f.path} (+{f.additions} -{f.deletions})
              </button>
            ))}
          </div>

          <div className="mg-pwa-card mg-pwa-diff-box">
            {activePatch.split('\n').map((line, i) => {
              const modClass = line.startsWith('+')
                ? 'mg-pwa-diff-line--add'
                : line.startsWith('-')
                  ? 'mg-pwa-diff-line--del'
                  : '';
              return (
                <div key={i} className={`mg-pwa-diff-line ${modClass}`}>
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
            <div className="mg-pwa-grid-2">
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
