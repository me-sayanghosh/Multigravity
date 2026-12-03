import { QrCode, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { RemotePairingPayload } from '@multigravity/shared';

interface QrPairingModalProps {
  open: boolean;
  pairing: RemotePairingPayload | null;
  busy?: boolean;
  onRegenerate: () => Promise<void> | void;
  onClose: () => void;
}

export function sanitizeQrUrlForDisplay(pairingUrl: string): string {
  try {
    const parsed = new URL(pairingUrl);
    return `${parsed.origin}${parsed.pathname}#<e2ee-fragment-keys-omitted>`;
  } catch {
    return pairingUrl.split('#')[0] ?? pairingUrl;
  }
}

export function QrPairingModal({
  open,
  pairing,
  busy = false,
  onRegenerate,
  onClose,
}: QrPairingModalProps) {
  if (!open) return null;

  return (
    <div
      className="mg-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mg-qr-modal-title"
    >
      <div className="mg-modal">
        <div className="mg-modal-header">
          <h2 id="mg-qr-modal-title" className="mg-modal-title">
            <QrCode size={16} aria-hidden="true" className="mg-icon-inline" />
            Pair Mobile PWA (E2EE)
          </h2>
          <button
            type="button"
            className="mg-btn"
            aria-label="Close pairing dialog"
            onClick={onClose}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <p className="mg-muted mg-qr-lead">
          Scan with your mobile camera. Keys and single-use pairing secret stay in the URL{' '}
          <code>#fragment</code> and are never transmitted to the Relay server.
        </p>

        {pairing ? (
          <div className="mg-qr-box">
            <img
              src={pairing.qrDataUrl}
              alt="QR code for Multi-Gravity mobile E2EE pairing"
              width={220}
              height={220}
              className="mg-qr-img"
            />
            <div className="mg-callout mg-qr-meta">
              <div className="mg-qr-relay-row">
                <ShieldCheck size={14} aria-hidden="true" />
                <strong>Relay:</strong> <code>{pairing.relayUrl}</code>
              </div>
              <div>
                <strong>Endpoint:</strong>{' '}
                <code>{sanitizeQrUrlForDisplay(pairing.pairingUrl)}</code>
              </div>
              <div className="mg-muted mg-mt-1">
                Expires: {new Date(pairing.expiresAt).toLocaleTimeString()}
              </div>
            </div>
          </div>
        ) : (
          <div className="mg-rail-empty">Generating E2EE pairing keys...</div>
        )}

        <div className="mg-card-actions mg-modal-actions">
          <button
            type="button"
            className="mg-btn"
            disabled={busy}
            onClick={() => void onRegenerate()}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Regenerate QR</span>
          </button>
          <button type="button" className="mg-btn mg-btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
