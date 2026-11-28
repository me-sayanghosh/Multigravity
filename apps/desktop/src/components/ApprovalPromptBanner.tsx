import { useState } from 'react';
import { Check, Pencil, ShieldAlert, X } from 'lucide-react';
import type { ApprovalRequestPayload } from '@multigravity/shared';

interface ApprovalPromptBannerProps {
  approvals: ApprovalRequestPayload[];
  onRespond: (
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ) => Promise<void> | void;
}

export function ApprovalPromptBanner({ approvals, onRespond }: ApprovalPromptBannerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedCommand, setEditedCommand] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (approvals.length === 0) return null;

  const submit = async (approval: ApprovalRequestPayload, approved: boolean) => {
    if (busyId) return;
    setBusyId(approval.id);
    try {
      await onRespond(approval.id, approved, editingId === approval.id ? editedCommand : undefined);
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mg-approval-stack" role="region" aria-label="Pending command approvals">
      {approvals.map((apr) => {
        const isHigh = apr.riskLevel === 'high';
        const isEditing = editingId === apr.id;
        return (
          <div
            key={apr.id}
            className={`mg-approval-banner ${isHigh ? 'mg-approval-banner--high' : ''}`}
            role="alert"
          >
            <div className="mg-approval-top">
              <div className="mg-callout-title">
                <ShieldAlert size={16} aria-hidden="true" />
                <strong>Approval needed</strong>
                <span className={`mg-risk-pill mg-risk-pill--${apr.riskLevel}`}>
                  {isHigh ? 'HIGH RISK' : 'REVIEW'} · {apr.kind.toUpperCase()}
                </span>
              </div>
              <div className="mg-card-actions">
                <button
                  type="button"
                  className="mg-btn"
                  disabled={busyId === apr.id}
                  onClick={() => {
                    if (isEditing) {
                      setEditingId(null);
                    } else {
                      setEditingId(apr.id);
                      setEditedCommand(apr.commandOrPath);
                    }
                  }}
                >
                  <Pencil size={13} aria-hidden="true" />
                  <span>{isEditing ? 'Close Editor' : 'Inspect / Edit'}</span>
                </button>
                <button
                  type="button"
                  className="mg-btn mg-btn--danger"
                  disabled={busyId === apr.id}
                  onClick={() => void submit(apr, false)}
                >
                  <X size={13} aria-hidden="true" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  className="mg-btn mg-btn--primary"
                  disabled={busyId === apr.id}
                  onClick={() => void submit(apr, true)}
                >
                  <Check size={13} aria-hidden="true" />
                  <span>Approve</span>
                </button>
              </div>
            </div>

            {isEditing ? (
              <textarea
                aria-label="Edit command before approving"
                className="mg-textarea mg-code"
                rows={2}
                value={editedCommand}
                onChange={(e) => setEditedCommand(e.target.value)}
              />
            ) : (
              <pre className="mg-code">{apr.commandOrPath}</pre>
            )}
          </div>
        );
      })}
    </div>
  );
}
