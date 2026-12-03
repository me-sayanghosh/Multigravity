import { useState } from 'react';
import { getErrorMessage } from '@multigravity/shared';
import { Fingerprint, Unplug, Wifi, WifiOff } from 'lucide-react';
import type { StoredPairingRecord } from '../lib/pairingStore';
import { subscribeBrowserWebPush } from '../lib/pushClient';

interface DeviceStatusCardProps {
  pairingRecord: StoredPairingRecord;
  desktopOnline: boolean;
  canEnrollPasskey: boolean;
  onEnrollPasskey: () => Promise<void>;
  onRegisterPushSubscription: (subscription: unknown) => Promise<void>;
  onUnpair: () => Promise<void>;
  onError: (message: string | null) => void;
}

/**
 * Displays paired device metadata, passkey/Web Push setup, and unpair controls.
 */
export function DeviceStatusCard({
  pairingRecord,
  desktopOnline,
  canEnrollPasskey,
  onEnrollPasskey,
  onRegisterPushSubscription,
  onUnpair,
  onError,
}: DeviceStatusCardProps) {
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  return (
    <section className="mg-pwa-card">
      <div className="mg-pwa-row--between">
        <strong>{pairingRecord.deviceLabel}</strong>
        <span className="mg-pwa-badge">
          {desktopOnline ? (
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
      <div className="mg-pwa-meta">
        Relay: <code>{pairingRecord.relayUrl}</code>
      </div>
      <div className="mg-pwa-meta">
        Room: <code>{pairingRecord.roomId}</code>
      </div>
      {canEnrollPasskey && (
        <button
          type="button"
          className="mg-pwa-btn"
          onClick={async () => {
            try {
              await onEnrollPasskey();
            } catch (err) {
              onError(getErrorMessage(err));
            }
          }}
        >
          <Fingerprint size={14} aria-hidden="true" />
          <span>Enable Biometric Passkey</span>
        </button>
      )}
      <button
        type="button"
        className="mg-pwa-btn"
        onClick={async () => {
          onError(null);
          setPushNotice(null);
          try {
            const res = await subscribeBrowserWebPush({
              relayUrl: pairingRecord.relayUrl,
              roomId: pairingRecord.roomId,
              deviceId: pairingRecord.mobileId,
            });
            if (!res.subscribed) {
              onError('Web Push permission was not granted or Relay push endpoint failed.');
              return;
            }
            if (res.subscription) {
              await onRegisterPushSubscription(res.subscription);
            }
            setPushNotice('Web Push alerts enabled for this device.');
          } catch (err) {
            onError(getErrorMessage(err));
          }
        }}
      >
        <span>Enable Web Push Alerts</span>
      </button>
      {pushNotice && (
        <div className="mg-pwa-success-text" role="status">
          {pushNotice}
        </div>
      )}
      <button
        type="button"
        className="mg-pwa-btn mg-pwa-btn--danger"
        onClick={() => void onUnpair()}
      >
        <Unplug size={14} aria-hidden="true" />
        <span>Unpair Device</span>
      </button>
    </section>
  );
}
