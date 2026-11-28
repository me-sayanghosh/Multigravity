import { useState } from 'react';
import { Link2, Pencil, QrCode, ShieldOff, Smartphone } from 'lucide-react';
import type { PairedDevice, RemoteBridgeStatus, RemotePairingPayload } from '@multigravity/shared';
import { QrPairingModal } from './QrPairingModal';

export const SESSION_TTL_OPTIONS: Array<{ label: string; ms: number }> = [
  { label: '1 hour', ms: 60 * 60 * 1000 },
  { label: '24 hours', ms: 24 * 60 * 60 * 1000 },
  { label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: '30 days', ms: 30 * 24 * 60 * 60 * 1000 },
];

interface PairedDevicesSettingsProps {
  devices: PairedDevice[];
  remoteStatus: RemoteBridgeStatus;
  onCreatePairing: (relayUrl?: string) => Promise<RemotePairingPayload>;
  onConnectRelay: (relayUrl: string) => Promise<void> | void;
  onDisconnectRelay: () => Promise<void> | void;
  onStartDirectRemote?: (bindHost: string) => Promise<void> | void;
  onStopDirectRemote?: () => Promise<void> | void;
  onRenameDevice: (deviceId: string, label: string) => Promise<void> | void;
  onUpdateTtl: (deviceId: string, sessionTtlMs: number) => Promise<void> | void;
  onRevokeDevice: (deviceId: string) => Promise<void> | void;
}

export function PairedDevicesSettings({
  devices,
  remoteStatus,
  onCreatePairing,
  onConnectRelay,
  onDisconnectRelay,
  onStartDirectRemote,
  onStopDirectRemote,
  onRenameDevice,
  onUpdateTtl,
  onRevokeDevice,
}: PairedDevicesSettingsProps) {
  const [relayDraft, setRelayDraft] = useState(
    remoteStatus.relayUrl ?? 'wss://relay.multigravity.app'
  );
  const [directHostDraft, setDirectHostDraft] = useState('127.0.0.1');
  const [directError, setDirectError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [pairing, setPairing] = useState<RemotePairingPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const handleOpenPairing = async () => {
    setBusy(true);
    setModalOpen(true);
    try {
      const targetEndpoint = remoteStatus.directEndpoint ?? (relayDraft.trim() || undefined);
      const next = await onCreatePairing(targetEndpoint);
      setPairing(next);
    } finally {
      setBusy(false);
    }
  };

  const now = Date.now();

  return (
    <section className="mg-card" aria-label="Paired remote devices">
      <div className="mg-card-row">
        <div>
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Smartphone size={15} aria-hidden="true" />
            <span>Remote Mobile Access &amp; Paired Devices ({devices.length})</span>
          </strong>
          <div className="mg-muted" style={{ fontSize: 12 }}>
            Outbound-only E2EE relay bridge. Mobile devices cannot add/remove accounts, pair new
            devices, skip approvals, or read outside attached folders.
          </div>
        </div>
        <button
          type="button"
          className="mg-btn mg-btn--primary"
          disabled={busy}
          onClick={() => void handleOpenPairing()}
        >
          <QrCode size={14} aria-hidden="true" />
          <span>Pair Mobile Device</span>
        </button>
      </div>

      <div className="mg-inline-edit" style={{ marginTop: 10 }}>
        <input
          type="text"
          aria-label="Relay WebSocket URL"
          className="mg-input"
          placeholder="wss://relay.multigravity.app"
          value={relayDraft}
          onChange={(e) => setRelayDraft(e.target.value)}
        />
        {remoteStatus.connected ? (
          <button type="button" className="mg-btn" onClick={() => void onDisconnectRelay()}>
            Disconnect Relay
          </button>
        ) : (
          <button
            type="button"
            className="mg-btn"
            disabled={!relayDraft.trim()}
            onClick={() => void onConnectRelay(relayDraft.trim())}
          >
            <Link2 size={13} aria-hidden="true" />
            <span>Connect Relay</span>
          </button>
        )}
        <span
          className={`mg-badge ${remoteStatus.connected ? 'mg-badge--success' : 'mg-badge--neutral'}`}
          role="status"
          aria-live="polite"
        >
          {remoteStatus.connected ? 'Relay Connected' : 'Relay Offline'}
        </span>
      </div>

      {onStartDirectRemote && (
        <div className="mg-inline-edit" style={{ marginTop: 8 }}>
          <input
            type="text"
            aria-label="Direct private or Tailscale IP"
            className="mg-input"
            placeholder="100.x.y.z or private IP"
            value={directHostDraft}
            onChange={(e) => {
              setDirectHostDraft(e.target.value);
              setDirectError(null);
            }}
          />
          {remoteStatus.directEndpoint ? (
            <button type="button" className="mg-btn" onClick={() => void onStopDirectRemote?.()}>
              Stop Direct
            </button>
          ) : (
            <button
              type="button"
              className="mg-btn"
              disabled={!directHostDraft.trim()}
              onClick={() => {
                setDirectError(null);
                Promise.resolve(onStartDirectRemote(directHostDraft.trim())).catch(
                  (err: unknown) => {
                    setDirectError(err instanceof Error ? err.message : String(err));
                  }
                );
              }}
            >
              Start Direct
            </button>
          )}
          <span
            className={`mg-badge ${remoteStatus.directEndpoint ? 'mg-badge--success' : 'mg-badge--neutral'}`}
            role="status"
            aria-live="polite"
          >
            {remoteStatus.directEndpoint
              ? `Direct: ${remoteStatus.directEndpoint}`
              : 'Direct Disabled'}
          </span>
        </div>
      )}
      {directError && (
        <div className="mg-error-banner" role="alert" style={{ marginTop: 6 }}>
          {directError}
        </div>
      )}

      {devices.length === 0 ? (
        <div className="mg-rail-empty" style={{ marginTop: 10 }}>
          No mobile devices paired yet.
        </div>
      ) : (
        <div className="mg-account-list" style={{ marginTop: 10 }}>
          {devices.map((dev) => {
            const ttlMs = dev.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000;
            const expired = !dev.revoked && dev.expiresAt !== undefined && now > dev.expiresAt;
            return (
              <div key={dev.id} className="mg-card">
                <div className="mg-card-row">
                  {editingId === dev.id ? (
                    <div className="mg-inline-edit">
                      <input
                        type="text"
                        className="mg-input"
                        aria-label={`Rename ${dev.label}`}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="mg-btn mg-btn--primary"
                        onClick={async () => {
                          if (renameDraft.trim()) {
                            await onRenameDevice(dev.id, renameDraft.trim());
                          }
                          setEditingId(null);
                        }}
                      >
                        Save
                      </button>
                      <button type="button" className="mg-btn" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="mg-card-title">{dev.label}</div>
                      <div className="mg-muted" style={{ fontSize: 11 }}>
                        Paired {new Date(dev.pairedAt).toLocaleDateString()}
                        {dev.lastSeen
                          ? ` • Last seen ${new Date(dev.lastSeen).toLocaleTimeString()}`
                          : ''}
                      </div>
                    </div>
                  )}

                  <span
                    className={`mg-badge ${
                      dev.revoked
                        ? 'mg-badge--danger'
                        : expired
                          ? 'mg-badge--warning'
                          : 'mg-badge--success'
                    }`}
                  >
                    {dev.revoked ? 'Revoked' : expired ? 'Expired' : 'Active'}
                  </span>
                </div>

                <div className="mg-card-actions" style={{ marginTop: 8 }}>
                  <label
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                  >
                    <span>Session TTL</span>
                    <select
                      aria-label={`Session TTL for ${dev.label}`}
                      className="mg-select"
                      value={ttlMs}
                      disabled={dev.revoked}
                      onChange={(e) => void onUpdateTtl(dev.id, Number(e.target.value))}
                    >
                      {SESSION_TTL_OPTIONS.map((opt) => (
                        <option key={opt.ms} value={opt.ms}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="mg-btn"
                    disabled={dev.revoked}
                    onClick={() => {
                      setEditingId(dev.id);
                      setRenameDraft(dev.label);
                    }}
                  >
                    <Pencil size={13} aria-hidden="true" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn--danger"
                    disabled={dev.revoked}
                    onClick={() => void onRevokeDevice(dev.id)}
                  >
                    <ShieldOff size={13} aria-hidden="true" />
                    <span>{dev.revoked ? 'Revoked' : 'Revoke'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <QrPairingModal
        open={modalOpen}
        pairing={pairing}
        busy={busy}
        onRegenerate={() => handleOpenPairing()}
        onClose={() => setModalOpen(false)}
      />
    </section>
  );
}
