import { AlertTriangle, X } from 'lucide-react';
import type { EngineHealthStatus } from '@multigravity/shared';

interface EngineCompatibilityModalProps {
  engineHealth: EngineHealthStatus | null;
  dismissed: boolean;
  onDismiss: () => void;
  onOpenAccounts: () => void;
}

export function EngineCompatibilityModal({
  engineHealth,
  dismissed,
  onDismiss,
  onOpenAccounts,
}: EngineCompatibilityModalProps) {
  if (!engineHealth || !engineHealth.installed || engineHealth.compatible || dismissed) {
    return null;
  }

  return (
    <div className="mg-modal-backdrop" role="presentation">
      <div
        className="mg-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mg-compat-title"
        aria-describedby="mg-compat-desc"
      >
        <div className="mg-modal-header">
          <div className="mg-callout-title">
            <AlertTriangle size={18} aria-hidden="true" />
            <h2 id="mg-compat-title" className="mg-modal-title">
              Antigravity CLI Version Warning
            </h2>
          </div>
          <button
            type="button"
            className="mg-btn"
            aria-label="Close compatibility warning"
            onClick={onDismiss}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <p id="mg-compat-desc" style={{ margin: '10px 0' }}>
          {engineHealth.errorMessage ??
            `Installed agy version (${engineHealth.version ?? 'unknown'}) is outside the verified range (${engineHealth.supportedRange ?? engineHealth.pinnedVersion}).`}
        </p>
        <div className="mg-muted" style={{ fontSize: 12, marginBottom: 14 }}>
          <div>
            Detected binary: <code>{engineHealth.binaryPath ?? 'unknown'}</code>
          </div>
          <div>
            Installed version: <code>{engineHealth.version ?? 'unknown'}</code> · Supported range:{' '}
            <code>{engineHealth.supportedRange ?? `>=${engineHealth.pinnedVersion}`}</code>
          </div>
        </div>

        <div className="mg-card-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="mg-btn" onClick={onOpenAccounts}>
            Open Engine Info
          </button>
          <button type="button" className="mg-btn mg-btn--primary" onClick={onDismiss}>
            Continue Anyway
          </button>
        </div>
      </div>
    </div>
  );
}
