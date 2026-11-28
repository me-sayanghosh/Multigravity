import { useEffect, useState, type FormEvent } from 'react';
import { QrCode, Shield, Smartphone, Unplug } from 'lucide-react';
import { getPwaTitle } from './index';
import {
  clearPairingSession,
  clearUrlFragment,
  ingestPairingUrl,
  loadPairingSession,
  type StoredPairingRecord,
} from './lib/pairingStore';

export function App() {
  const [pairingRecord, setPairingRecord] = useState<StoredPairingRecord | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('My Phone');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      if (typeof window !== 'undefined' && window.location.hash.includes('room=')) {
        try {
          const result = await ingestPairingUrl({
            url: window.location.href,
            deviceLabel: 'Mobile Browser',
          });
          clearUrlFragment();
          if (active) setPairingRecord(result.record);
          return;
        } catch (err) {
          if (active) setError(err instanceof Error ? err.message : String(err));
        }
      }

      const existing = await loadPairingSession();
      if (active && existing) {
        setPairingRecord(existing.record);
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, []);

  const handleManualPair = async (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setError(null);
    try {
      const res = await ingestPairingUrl({
        url: urlInput.trim(),
        deviceLabel: deviceLabel.trim() || 'Mobile Browser',
      });
      setPairingRecord(res.record);
      setUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="mg-pwa-shell">
      <header className="mg-pwa-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Smartphone size={18} aria-hidden="true" />
          <strong>{getPwaTitle()}</strong>
        </div>
        <span className="mg-pwa-badge">
          <Shield size={12} aria-hidden="true" />
          <span>E2EE</span>
        </span>
      </header>

      <main className="mg-pwa-main">
        {error && (
          <div className="mg-pwa-card" role="alert" style={{ borderColor: 'var(--danger)' }}>
            {error}
          </div>
        )}

        {!pairingRecord ? (
          <section className="mg-pwa-card">
            <h1 style={{ margin: 0, fontSize: 18 }}>Pair with Multi-Gravity Desktop</h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
              Scan the QR code in your Desktop app or paste the pairing link below. Secret keys
              remain client-side inside your URL fragment.
            </p>
            <form
              onSubmit={(e) => void handleManualPair(e)}
              style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}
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
        ) : (
          <section className="mg-pwa-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{pairingRecord.deviceLabel}</strong>
              <span className="mg-pwa-badge">Paired</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Relay: <code>{pairingRecord.relayUrl}</code>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Room: <code>{pairingRecord.roomId}</code>
            </div>
            <button
              type="button"
              className="mg-pwa-btn mg-pwa-btn--danger"
              onClick={async () => {
                await clearPairingSession();
                setPairingRecord(null);
              }}
            >
              <Unplug size={14} aria-hidden="true" />
              <span>Unpair Device</span>
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
