import { useMemo, useState } from 'react';
import { ArrowLeft, Check, FileDiff, MessageSquare, RefreshCw, X } from 'lucide-react';
import type { ChangeSet } from '@multigravity/shared';

export interface DiffSideRow {
  leftNum: number | null;
  leftText: string;
  leftType: 'context' | 'del' | 'empty';
  rightNum: number | null;
  rightText: string;
  rightType: 'context' | 'add' | 'empty';
}

export function extractFilePatch(fullDiff: string, filePath: string): string {
  const sections = fullDiff.split(/(?=^diff --git )/m);
  const match = sections.find(
    (sec) => sec.includes(` b/${filePath}`) || sec.includes(` a/${filePath}`)
  );
  return match ?? '';
}

export function parsePatchToSideBySide(patchText: string): DiffSideRow[] {
  const rows: DiffSideRow[] = [];
  if (!patchText) return rows;

  let leftLine = 0;
  let rightLine = 0;
  let inHunk = false;

  for (const line of patchText.split('\n')) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      inHunk = true;
      leftLine = Number(hunk[1]);
      rightLine = Number(hunk[2]);
      continue;
    }
    if (!inHunk) continue;

    if (line.startsWith('-')) {
      rows.push({
        leftNum: leftLine++,
        leftText: line.slice(1),
        leftType: 'del',
        rightNum: null,
        rightText: '',
        rightType: 'empty',
      });
    } else if (line.startsWith('+')) {
      const prev = rows[rows.length - 1];
      if (prev && prev.leftType === 'del' && prev.rightType === 'empty') {
        prev.rightNum = rightLine++;
        prev.rightText = line.slice(1);
        prev.rightType = 'add';
      } else {
        rows.push({
          leftNum: null,
          leftText: '',
          leftType: 'empty',
          rightNum: rightLine++,
          rightText: line.slice(1),
          rightType: 'add',
        });
      }
    } else if (line.startsWith(' ')) {
      rows.push({
        leftNum: leftLine++,
        leftText: line.slice(1),
        leftType: 'context',
        rightNum: rightLine++,
        rightText: line.slice(1),
        rightType: 'context',
      });
    }
  }
  return rows;
}

interface DiffReviewProps {
  taskTitle: string;
  changeSet: ChangeSet | null;
  onBack: () => void;
  onRefresh: () => Promise<void> | void;
  onReview: (
    changeSetId: string,
    decision: 'approved' | 'rejected' | 'changes_requested',
    comment?: string
  ) => Promise<void> | void;
}

export function DiffReview({ taskTitle, changeSet, onBack, onRefresh, onReview }: DiffReviewProps) {
  const files = changeSet?.files ?? [];
  const [selectedPath, setSelectedPath] = useState<string | null>(files[0]?.path ?? null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const activePath = files.find((f) => f.path === selectedPath)?.path ?? files[0]?.path ?? null;

  const sideRows = useMemo(() => {
    if (!changeSet || !activePath) return [];
    const patch = extractFilePatch(changeSet.diff, activePath);
    return parsePatchToSideBySide(patch);
  }, [changeSet, activePath]);

  const submitDecision = async (decision: 'approved' | 'rejected' | 'changes_requested') => {
    if (!changeSet || busy) return;
    setBusy(true);
    try {
      await onReview(changeSet.id, decision, comment.trim() || undefined);
      if (decision === 'changes_requested') setComment('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mg-diff-view" aria-label="Diff review">
      <div className="mg-task-header">
        <div className="mg-task-header-left">
          <button type="button" className="mg-btn" onClick={onBack}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Task</span>
          </button>
          <h1 className="mg-task-title">
            <FileDiff
              size={16}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 6 }}
            />
            Diff Review: {taskTitle}
          </h1>
          {changeSet && (
            <span className="mg-badge mg-badge--neutral" role="status" aria-live="polite">
              {changeSet.reviewState}
            </span>
          )}
        </div>
        <button type="button" className="mg-btn" onClick={() => void onRefresh()}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {!changeSet || files.length === 0 ? (
        <div className="mg-rail-empty">
          No file changes detected in this task&apos;s editable worktrees yet.
        </div>
      ) : (
        <div className="mg-diff-layout">
          <aside className="mg-diff-files" aria-label="Changed files">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                aria-current={activePath === f.path ? 'true' : undefined}
                className={`mg-diff-file-btn ${activePath === f.path ? 'mg-diff-file-btn--active' : ''}`}
                onClick={() => setSelectedPath(f.path)}
              >
                <span className="mg-diff-file-path">{f.path}</span>
                <span className="mg-diff-stats">
                  +{f.additions} -{f.deletions} ({f.status})
                </span>
              </button>
            ))}
          </aside>

          <div className="mg-diff-pane" role="region" aria-label="Side-by-side diff">
            <table className="mg-diff-table">
              <thead>
                <tr>
                  <th scope="col" colSpan={2}>
                    Before
                  </th>
                  <th scope="col" colSpan={2}>
                    After
                  </th>
                </tr>
              </thead>
              <tbody>
                {sideRows.map((row, idx) => (
                  <tr key={idx}>
                    <td className={`mg-diff-num mg-diff-cell--${row.leftType}`}>
                      {row.leftType === 'del' ? `-${row.leftNum ?? ''}` : (row.leftNum ?? '')}
                    </td>
                    <td className={`mg-diff-code mg-diff-cell--${row.leftType}`}>
                      <code>{row.leftText}</code>
                    </td>
                    <td className={`mg-diff-num mg-diff-cell--${row.rightType}`}>
                      {row.rightType === 'add' ? `+${row.rightNum ?? ''}` : (row.rightNum ?? '')}
                    </td>
                    <td className={`mg-diff-code mg-diff-cell--${row.rightType}`}>
                      <code>{row.rightText}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {changeSet && files.length > 0 && (
        <div className="mg-diff-actions">
          <textarea
            aria-label="Review comment"
            className="mg-textarea"
            rows={2}
            placeholder="Optional feedback or change request note for the agent..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="mg-card-actions">
            <button
              type="button"
              className="mg-btn mg-btn--danger"
              disabled={busy}
              onClick={() => void submitDecision('rejected')}
            >
              <X size={14} aria-hidden="true" />
              <span>Reject</span>
            </button>
            <button
              type="button"
              className="mg-btn"
              disabled={busy || !comment.trim()}
              onClick={() => void submitDecision('changes_requested')}
            >
              <MessageSquare size={14} aria-hidden="true" />
              <span>Request Changes</span>
            </button>
            <button
              type="button"
              className="mg-btn mg-btn--primary"
              disabled={busy}
              onClick={() => void submitDecision('approved')}
            >
              <Check size={14} aria-hidden="true" />
              <span>Approve &amp; Apply</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
