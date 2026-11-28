import { useState } from 'react';
import type { ApprovalRequestPayload } from '@multigravity/shared';
import { Check, ShieldAlert, X } from 'lucide-react';

interface MobileApprovalBannerProps {
  approvals: ApprovalRequestPayload[];
  onRespond: (
    approvalId: string,
    approved: boolean,
    editedCommand?: string
  ) => Promise<void> | void;
}

export function MobileApprovalBanner({ approvals, onRespond }: MobileApprovalBannerProps) {
  const [editedById, setEditedById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  if (approvals.length === 0) return null;

  return (
    <section
      aria-label="Remote approvals"
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      {approvals.map((ap) => {
        const draftCmd = editedById[ap.id] ?? ap.commandOrPath;
        const busy = busyId === ap.id;

        const submit = async (approved: boolean) => {
          setBusyId(ap.id);
          try {
            const edited = draftCmd !== ap.commandOrPath ? draftCmd : undefined;
            await onRespond(ap.id, approved, edited);
          } finally {
            setBusyId(null);
          }
        };

        return (
          <div
            key={ap.id}
            className="mg-pwa-card"
            role="alertdialog"
            aria-label={`Approval needed: ${ap.title}`}
            style={{ borderColor: 'var(--warning)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14 }}
              >
                <ShieldAlert size={15} color="var(--warning)" aria-hidden="true" />
                <span>Approval Needed</span>
              </strong>
              <span className="mg-pwa-badge" style={{ borderColor: 'var(--warning)' }}>
                {ap.riskLevel}
              </span>
            </div>

            <div style={{ fontSize: 13 }}>{ap.title}</div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
              <span style={{ color: 'var(--muted)' }}>Command / Target ({ap.kind})</span>
              <input
                type="text"
                aria-label={`Command for ${ap.title}`}
                className="mg-pwa-input"
                value={draftCmd}
                disabled={busy}
                onChange={(e) => setEditedById((prev) => ({ ...prev, [ap.id]: e.target.value }))}
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="mg-pwa-btn mg-pwa-btn--danger"
                disabled={busy}
                onClick={() => void submit(false)}
              >
                <X size={14} aria-hidden="true" />
                <span>Deny</span>
              </button>
              <button
                type="button"
                className="mg-pwa-btn mg-pwa-btn--primary"
                disabled={busy}
                onClick={() => void submit(true)}
              >
                <Check size={14} aria-hidden="true" />
                <span>Approve</span>
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
