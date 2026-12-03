import { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { FolderScanResult, WorkspaceRootMode } from '@multigravity/shared';

export interface PendingTrustCandidate {
  folderPath: string;
  scan?: FolderScanResult;
}

interface WorkspaceTrustDialogProps {
  candidates: PendingTrustCandidate[];
  onConfirm: (mode: WorkspaceRootMode, rememberTrust: boolean) => void;
  onCancel: () => void;
}

export function WorkspaceTrustDialog({
  candidates,
  onConfirm,
  onCancel,
}: WorkspaceTrustDialogProps) {
  const [remember, setRemember] = useState(true);

  if (candidates.length === 0) return null;

  return (
    <div className="mg-modal-backdrop" role="presentation">
      <div
        className="mg-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mg-trust-title"
        aria-describedby="mg-trust-desc"
      >
        <div className="mg-modal-header">
          <div className="mg-callout-title">
            <ShieldCheck size={18} aria-hidden="true" />
            <h2 id="mg-trust-title" className="mg-modal-title">
              Trust Workspace Folder{candidates.length > 1 ? 's' : ''}?
            </h2>
          </div>
          <button
            type="button"
            className="mg-btn"
            aria-label="Cancel workspace attachment"
            onClick={onCancel}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <p id="mg-trust-desc" className="mg-trust-desc">
          Agents granted <strong>Editable</strong> access can modify files inside an isolated Git
          worktree for review before changes reach your main branch. Untrusted folders can be
          attached safely as <strong>Read-Only</strong>.
        </p>

        <ul className="mg-trust-list">
          {candidates.map((c) => (
            <li key={c.folderPath}>
              <code>{c.folderPath}</code>
              {c.scan ? ` (${c.scan.fileCount} files)` : ''}
            </li>
          ))}
        </ul>

        <label className="mg-check-row mg-check-row--modal">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          <span>Remember trust decision for these folder paths</span>
        </label>

        <div className="mg-card-actions mg-card-actions--end">
          <button type="button" className="mg-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="mg-btn" onClick={() => onConfirm('read_only', false)}>
            Attach Read-Only
          </button>
          <button
            type="button"
            className="mg-btn mg-btn--primary"
            onClick={() => onConfirm('editable', remember)}
          >
            Trust &amp; Attach
          </button>
        </div>
      </div>
    </div>
  );
}
