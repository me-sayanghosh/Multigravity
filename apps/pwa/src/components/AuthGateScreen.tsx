import { useState, type FormEvent } from 'react';
import { getErrorMessage } from '@multigravity/shared';
import { Fingerprint, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import type { AuthGateStatus } from '../lib/authGate';

interface AuthGateScreenProps {
  status: Exclude<AuthGateStatus, 'unpaired' | 'unlocked'>;
  deviceLabel: string;
  hasPasskey: boolean;
  canEnrollPasskey: boolean;
  onSetupPin: (pin: string) => Promise<void>;
  onUnlockPin: (pin: string) => Promise<boolean>;
  onUnlockPasskey: () => Promise<boolean>;
  onRePair: () => Promise<void>;
}

export function AuthGateScreen({
  status,
  deviceLabel,
  hasPasskey,
  canEnrollPasskey,
  onSetupPin,
  onUnlockPin,
  onUnlockPasskey,
  onRePair,
}: AuthGateScreenProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === 'expired') {
    return (
      <section className="mg-pwa-card" aria-label="Session expired">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={18} aria-hidden="true" color="var(--warning)" />
          <h1 style={{ margin: 0, fontSize: 18 }}>Remote Session Expired</h1>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
          Your pairing session for <strong>{deviceLabel}</strong> has exceeded its TTL. Re-scan the
          desktop QR code to establish fresh E2EE keys.
        </p>
        <button
          type="button"
          className="mg-pwa-btn mg-pwa-btn--primary"
          onClick={() => void onRePair()}
        >
          Re-pair Device
        </button>
      </section>
    );
  }

  if (status === 'needs_setup') {
    const handleCreate = async (e: FormEvent) => {
      e.preventDefault();
      if (pin !== confirmPin) {
        setError('PINs do not match.');
        return;
      }
      setError(null);
      setBusy(true);
      try {
        await onSetupPin(pin);
        setPin('');
        setConfirmPin('');
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setBusy(false);
      }
    };

    return (
      <section className="mg-pwa-card" aria-label="Security setup">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <KeyRound size={18} aria-hidden="true" />
          <h1 style={{ margin: 0, fontSize: 18 }}>Protect Local Keys</h1>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
          Set a 4–12 digit PIN to lock Multi-Gravity Remote before accessing workspace streams or
          approvals.
        </p>
        {error && (
          <div role="alert" style={{ color: '#fca5a5', fontSize: 12 }}>
            {error}
          </div>
        )}
        <form
          onSubmit={(e) => void handleCreate(e)}
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <input
            type="password"
            inputMode="numeric"
            aria-label="Create PIN"
            className="mg-pwa-input"
            placeholder="Enter 4-12 digit PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <input
            type="password"
            inputMode="numeric"
            aria-label="Confirm PIN"
            className="mg-pwa-input"
            placeholder="Confirm PIN"
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value)}
          />
          <button type="submit" className="mg-pwa-btn mg-pwa-btn--primary" disabled={busy}>
            Save PIN &amp; Unlock
          </button>
        </form>
      </section>
    );
  }

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const ok = await onUnlockPin(pin);
      if (!ok) {
        setError('Incorrect PIN. Try again or re-pair.');
      } else {
        setPin('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mg-pwa-card" aria-label="Unlock remote session">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Lock size={18} aria-hidden="true" />
        <h1 style={{ margin: 0, fontSize: 18 }}>Unlock {deviceLabel}</h1>
      </div>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
        Remote workspace data is locked. Verify with your {hasPasskey ? 'Passkey or PIN' : 'PIN'} to
        continue.
      </p>
      {error && (
        <div role="alert" style={{ color: '#fca5a5', fontSize: 12 }}>
          {error}
        </div>
      )}
      {(hasPasskey || canEnrollPasskey) && hasPasskey && (
        <button
          type="button"
          className="mg-pwa-btn mg-pwa-btn--primary"
          disabled={busy}
          onClick={() => void onUnlockPasskey()}
        >
          <Fingerprint size={16} aria-hidden="true" />
          <span>Unlock with Passkey</span>
        </button>
      )}
      <form
        onSubmit={(e) => void handleUnlock(e)}
        style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <input
          type="password"
          inputMode="numeric"
          aria-label="Unlock PIN"
          className="mg-pwa-input"
          placeholder="Enter PIN"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
        <button type="submit" className="mg-pwa-btn" disabled={busy || !pin}>
          Unlock with PIN
        </button>
      </form>
    </section>
  );
}
