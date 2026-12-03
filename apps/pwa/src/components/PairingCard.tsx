import { useState, type FormEvent } from 'react';
import { getErrorMessage } from '@multigravity/shared';
import { QrCode } from 'lucide-react';
import { ingestPairingUrl, type StoredPairingRecord } from '../lib/pairingStore';

interface PairingCardProps {
  onPaired: (record: StoredPairingRecord) => void;
  onError: (message: string | null) => void;
}

/**
 * Renders the manual QR/pairing-URL entry card for unpaired PWA clients.
 */
export function PairingCard({ onPaired, onError }: PairingCardProps) {
  const [urlInput, setUrlInput] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('My Phone');

  const handleManualPair = async (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    onError(null);
    try {
      const res = await ingestPairingUrl({
        url: urlInput.trim(),
        deviceLabel: deviceLabel.trim() || 'Mobile Browser',
      });
      onPaired(res.record);
      setUrlInput('');
    } catch (err) {
      onError(getErrorMessage(err));
    }
  };

  return (
    <section className="mg-pwa-card">
      <h1 className="mg-pwa-title-lg">Pair with Multi-Gravity Desktop</h1>
      <p className="mg-pwa-lead">
        Scan the QR code in your Desktop app or paste the pairing link below. Secret keys remain
        client-side inside your URL fragment.
      </p>
      <form
        onSubmit={(e) => void handleManualPair(e)}
        className="mg-pwa-stack mg-pwa-stack--spaced"
      >
        <input
          type="text"
          aria-label="Device label"
          className="mg-pwa-input"
          placeholder="Device name (e.g. Pixel 9)"
          value={deviceLabel}
          onChange={(e) => setDeviceLabel(e.target.value)}
        />
        <input
          type="url"
          aria-label="Pairing URL"
          className="mg-pwa-input"
          placeholder="https://remote.multigravity.app/pair#v=1&..."
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
        />
        <button type="submit" className="mg-pwa-btn mg-pwa-btn--primary">
          <QrCode size={15} aria-hidden="true" />
          <span>Pair Device</span>
        </button>
      </form>
    </section>
  );
}
