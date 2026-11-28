import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Fingerprint, Lock, QrCode, Shield, Smartphone, Unplug, Wifi, WifiOff } from 'lucide-react';
import { AuthGateScreen } from './components/AuthGateScreen';
import { getPwaTitle } from './index';
import { PwaAuthManager, type AuthGateStatus } from './lib/authGate';
import {
  clearPairingSession,
  clearUrlFragment,
  ingestPairingUrl,
  loadPairingSession,
  type StoredPairingRecord,
} from './lib/pairingStore';
import {
  formatDesktopStatusBanner,
  PwaRelayClient,
  type RelayClientStatus,
} from './lib/relayClient';

export function App() {
  const auth = useMemo(() => new PwaAuthManager(), []);
  const [pairingRecord, setPairingRecord] = useState<StoredPairingRecord | null>(null);
  const [gateStatus, setGateStatus] = useState<AuthGateStatus>('unpaired');
  const [relayStatus, setRelayStatus] = useState<RelayClientStatus>({
    socketState: 'disconnected',
    desktopOnline: false,
    lastSeenDesktopAt: null,
    revoked: false,
    error: null,
  });
  const [urlInput, setUrlInput] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('My Phone');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      await auth.init();

      if (typeof window !== 'undefined' && window.location.hash.includes('room=')) {
        try {
          const result = await ingestPairingUrl({
            url: window.location.href,
            deviceLabel: 'Mobile Browser',
          });
          clearUrlFragment();
          if (active) {
            setPairingRecord(result.record);
            setGateStatus(auth.getStatus(result.record));
          }
          return;
        } catch (err) {
          if (active) setError(err instanceof Error ? err.message : String(err));
        }
      }

      const existing = await loadPairingSession();
      if (active && existing) {
        setPairingRecord(existing.record);
        setGateStatus(auth.getStatus(existing.record));
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, [auth]);

  useEffect(() => {
    if (gateStatus !== 'unlocked' || !pairingRecord) return;
    let disposed = false;
    let client: PwaRelayClient | null = null;
    let unsubStatus: (() => void) | null = null;

    void loadPairingSession().then((loaded) => {
      if (disposed || !loaded) return;
      client = new PwaRelayClient({
        record: loaded.record,
        keys: loaded.keys,
      });
      unsubStatus = client.onStatusChange((next) => {
        if (!disposed) setRelayStatus(next);
      });
      client.connect();
    });

    return () => {
      disposed = true;
      unsubStatus?.();
      client?.disconnect();
    };
  }, [gateStatus, pairingRecord]);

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
      setGateStatus(auth.getStatus(res.record));
      setUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const resetAll = async () => {
    await clearPairingSession();
    await auth.clearAuth();
    setPairingRecord(null);
    setGateStatus('unpaired');
  };

  return (
    <div className="mg-pwa-shell" onPointerDown={() => auth.recordActivity()}>
      <header className="mg-pwa-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Smartphone size={18} aria-hidden="true" />
          <strong>{getPwaTitle()}</strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {gateStatus === 'unlocked' && (
            <button
              type="button"
              className="mg-pwa-btn"
              style={{ padding: '4px 8px', fontSize: 12 }}
              aria-label="Lock session"
              onClick={() => {
                auth.lock();
                setGateStatus(auth.getStatus(pairingRecord));
              }}
            >
              <Lock size={13} aria-hidden="true" />
            </button>
          )}
          <span className="mg-pwa-badge">
            <Shield size={12} aria-hidden="true" />
            <span>E2EE</span>
          </span>
        </div>
      </header>

      {gateStatus === 'unlocked' &&
        (() => {
          const banner = formatDesktopStatusBanner(relayStatus);
          if (banner.tone === 'online') return null;
          return (
            <div className="mg-pwa-banner" role="status" aria-live="polite">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <WifiOff size={13} aria-hidden="true" />
                <span>{banner.text}</span>
              </span>
            </div>
          );
        })()}

      <main className="mg-pwa-main">
        {error && (
          <div className="mg-pwa-card" role="alert" style={{ borderColor: 'var(--danger)' }}>
            {error}
          </div>
        )}

        {!pairingRecord || gateStatus === 'unpaired' ? (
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
        ) : gateStatus !== 'unlocked' ? (
          <AuthGateScreen
            status={gateStatus}
            deviceLabel={pairingRecord.deviceLabel}
            hasPasskey={auth.hasPasskey()}
            canEnrollPasskey={auth.canEnrollPasskey()}
            onSetupPin={async (pin) => {
              await auth.configurePin(pin);
              setGateStatus(auth.getStatus(pairingRecord));
            }}
            onUnlockPin={async (pin) => {
              const ok = await auth.unlockWithPin(pin, pairingRecord);
              setGateStatus(auth.getStatus(pairingRecord));
              return ok;
            }}
            onUnlockPasskey={async () => {
              const ok = await auth.unlockWithPasskey(pairingRecord);
              setGateStatus(auth.getStatus(pairingRecord));
              return ok;
            }}
            onRePair={resetAll}
          />
        ) : (
          <section className="mg-pwa-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{pairingRecord.deviceLabel}</strong>
              <span className="mg-pwa-badge">
                {relayStatus.desktopOnline ? (
                  <>
                    <Wifi size={12} aria-hidden="true" />
                    <span>Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff size={12} aria-hidden="true" />
                    <span>Offline</span>
                  </>
                )}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Relay: <code>{pairingRecord.relayUrl}</code>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Room: <code>{pairingRecord.roomId}</code>
            </div>
            {auth.canEnrollPasskey() && !auth.hasPasskey() && (
              <button
                type="button"
                className="mg-pwa-btn"
                onClick={async () => {
                  try {
                    await auth.enrollPasskey(pairingRecord);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  }
                }}
              >
                <Fingerprint size={14} aria-hidden="true" />
                <span>Enable Biometric Passkey</span>
              </button>
            )}
            <button
              type="button"
              className="mg-pwa-btn mg-pwa-btn--danger"
              onClick={() => void resetAll()}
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
