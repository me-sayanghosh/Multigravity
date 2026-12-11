import { useState, type FormEvent } from 'react';
import { Pencil, RefreshCw, Terminal, Trash2, UserPlus } from 'lucide-react';
import {
  DEFAULT_APP_SETTINGS,
  MAX_ACCOUNTS,
  type Account,
  type AccountAuthMethod,
  type AppSettings,
  type EngineHealthStatus,
  type PairedDevice,
  type RemoteBridgeStatus,
  type RemotePairingPayload,
  type UpdateStatePayload,
} from '@multigravity/shared';
import { PairedDevicesSettings } from './PairedDevicesSettings';
import { StatusBadge } from './StatusBadge';

interface AccountsSettingsProps {
  accounts: Account[];
  engineHealth: EngineHealthStatus | null;
  settings?: AppSettings;
  updateState?: UpdateStatePayload | null;
  onUpdateSettings?: (patch: Partial<AppSettings>) => Promise<void> | void;
  onCheckForUpdates?: () => Promise<void> | void;
  onDownloadUpdate?: () => Promise<void> | void;
  onInstallUpdate?: () => Promise<void> | void;
  onExportDiagnostics?: () => Promise<string | null> | void;
  pairedDevices?: PairedDevice[];
  remoteStatus?: RemoteBridgeStatus;
  onCreatePairing?: (relayUrl?: string) => Promise<RemotePairingPayload>;
  onConnectRelay?: (relayUrl: string) => Promise<void> | void;
  onDisconnectRelay?: () => Promise<void> | void;
  onStartDirectRemote?: (bindHost: string) => Promise<void> | void;
  onStopDirectRemote?: () => Promise<void> | void;
  onRenamePairedDevice?: (deviceId: string, label: string) => Promise<void> | void;
  onUpdatePairedDeviceTtl?: (deviceId: string, sessionTtlMs: number) => Promise<void> | void;
  onRevokePairedDevice?: (deviceId: string) => Promise<void> | void;
  onAddAccount: (label: string, authMethod?: AccountAuthMethod) => Promise<void>;
  onRenameAccount: (accountId: string, label: string) => Promise<void>;
  onReauthAccount: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
}

export function AccountsSettings({
  accounts,
  engineHealth,
  settings = DEFAULT_APP_SETTINGS,
  updateState = null,
  onUpdateSettings,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onExportDiagnostics,
  pairedDevices = [],
  remoteStatus = { connected: false, relayUrl: null },
  onCreatePairing,
  onConnectRelay,
  onDisconnectRelay,
  onStartDirectRemote,
  onStopDirectRemote,
  onRenamePairedDevice,
  onUpdatePairedDeviceTtl,
  onRevokePairedDevice,
  onAddAccount,
  onRenameAccount,
  onReauthAccount,
  onRemoveAccount,
}: AccountsSettingsProps) {
  const [newLabel, setNewLabel] = useState('');
  const [newAuthMethod, setNewAuthMethod] = useState<AccountAuthMethod>('oauth-personal');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [customPathDraft, setCustomPathDraft] = useState(settings.customAgyPath ?? '');
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const atLimit = accounts.length >= MAX_ACCOUNTS;
  const cliMissing = engineHealth !== null && !engineHealth.installed;

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label || atLimit || busyId) return;
    setError(null);
    setBusyId('__add__');
    try {
      await onAddAccount(label, newAuthMethod);
      setNewLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveRename = async (accountId: string) => {
    const trimmed = editingLabel.trim();
    if (!trimmed) return;
    setError(null);
    setBusyId(accountId);
    try {
      await onRenameAccount(accountId, trimmed);
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleAction = async (accountId: string, fn: () => Promise<void>) => {
    setError(null);
    setBusyId(accountId);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mg-panel" aria-label="Accounts settings">
      <div className="mg-panel-header">
        <div>
          <h1 className="mg-task-title">
            Accounts ({accounts.length}/{MAX_ACCOUNTS})
          </h1>
          <p className="mg-muted">
            Each account signs in through Google&apos;s own flow inside an isolated profile folder.
            No passwords or tokens are stored by Multi-Gravity.
          </p>
        </div>
      </div>

      {cliMissing && (
        <div className="mg-callout mg-callout--warning" role="alert">
          <div className="mg-callout-title">
            <Terminal size={16} aria-hidden="true" />
            <strong>Antigravity CLI (`agy`) is not installed</strong>
          </div>
          <p className="mg-cli-missing-copy">
            Install `agy` before signing in accounts, then relaunch Multi-Gravity:
          </p>
          <pre className="mg-code">
            {`# macOS / Linux\ncurl -fsSL https://antigravity.google/cli/install.sh | bash\n\n# Windows PowerShell\nirm https://antigravity.google/cli/install.ps1 | iex`}
          </pre>
        </div>
      )}

      {engineHealth?.installed && !engineHealth.compatible && (
        <div className="mg-callout mg-callout--warning" role="alert">
          <strong>Engine version warning:</strong> {engineHealth.errorMessage}
        </div>
      )}

      {error && (
        <div className="mg-callout mg-callout--danger" role="alert">
          {error}
        </div>
      )}

      <form className="mg-add-account-form" onSubmit={(e) => void handleAdd(e)}>
        <input
          type="text"
          className="mg-input"
          aria-label="New account label"
          placeholder={
            atLimit
              ? `Limit of ${MAX_ACCOUNTS} accounts reached`
              : 'Account label (e.g. Work Pro, Client A)'
          }
          value={newLabel}
          disabled={atLimit || cliMissing || busyId !== null}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <select
          className="mg-select"
          aria-label="Account sign-in type"
          value={newAuthMethod}
          disabled={atLimit || cliMissing || busyId !== null}
          onChange={(e) => setNewAuthMethod(e.target.value as AccountAuthMethod)}
        >
          <option value="oauth-personal">Google (Personal)</option>
          <option value="oauth-business">Business Account</option>
        </select>
        <button
          type="submit"
          className="mg-btn mg-btn--primary"
          disabled={!newLabel.trim() || atLimit || cliMissing || busyId !== null}
        >
          <UserPlus size={14} aria-hidden="true" />
          <span>{busyId === '__add__' ? 'Signing in via browser...' : 'Add & Sign In'}</span>
        </button>
      </form>

      <div className="mg-account-cards">
        {accounts.length === 0 ? (
          <div className="mg-rail-empty">
            No accounts configured. Add up to {MAX_ACCOUNTS} Google AI Pro accounts above.
          </div>
        ) : (
          accounts.map((acc) => {
            const isEditing = editingId === acc.id;
            const isBusy = busyId === acc.id;
            return (
              <article key={acc.id} className="mg-card">
                <div className="mg-card-row">
                  <div className="mg-card-info">
                    {isEditing ? (
                      <div className="mg-inline-edit">
                        <input
                          type="text"
                          className="mg-input"
                          aria-label={`Rename ${acc.label}`}
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                        />
                        <button
                          type="button"
                          className="mg-btn mg-btn--primary"
                          disabled={isBusy}
                          onClick={() => void handleSaveRename(acc.id)}
                        >
                          Save
                        </button>
                        <button type="button" className="mg-btn" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <strong>{acc.label}</strong>
                        <span className="mg-pill">
                          {acc.authMethod === 'oauth-business' ? 'Business' : 'Google'}
                        </span>
                        <StatusBadge status={acc.status} />
                      </>
                    )}
                  </div>
                  <div className="mg-card-actions">
                    <button
                      type="button"
                      className="mg-btn"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingId(acc.id);
                        setEditingLabel(acc.label);
                      }}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      className="mg-btn"
                      disabled={isBusy || cliMissing}
                      onClick={() => void handleAction(acc.id, () => onReauthAccount(acc.id))}
                    >
                      <RefreshCw size={13} aria-hidden="true" />
                      <span>Re-authenticate</span>
                    </button>
                    <button
                      type="button"
                      className="mg-btn mg-btn--danger"
                      disabled={isBusy}
                      onClick={() => void handleAction(acc.id, () => onRemoveAccount(acc.id))}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
                <div className="mg-muted mg-text-sm">
                  Profile: <code>{acc.profileFolder}</code>
                </div>
              </article>
            );
          })
        )}
      </div>

      {onUpdateSettings && (
        <section className="mg-card" aria-label="Power & runtime preferences">
          <label className="mg-check-row">
            <input
              type="checkbox"
              checked={settings.keepAwake}
              onChange={(e) => void onUpdateSettings({ keepAwake: e.target.checked })}
            />
            <span>
              Keep computer awake while tasks are running (<code>powerSaveBlocker</code>)
            </span>
          </label>
          <div className="mg-mt-3">
            <label htmlFor="mg-custom-agy-path" className="mg-path-label">
              Custom <code>agy</code> binary path override (optional)
            </label>
            <div className="mg-inline-edit">
              <input
                id="mg-custom-agy-path"
                type="text"
                className="mg-input"
                placeholder="/opt/homebrew/bin/agy or C:\Users\...\agy.exe"
                value={customPathDraft}
                onChange={(e) => setCustomPathDraft(e.target.value)}
              />
              <button
                type="button"
                className="mg-btn mg-btn--primary"
                onClick={() =>
                  void onUpdateSettings({ customAgyPath: customPathDraft.trim() || null })
                }
              >
                Save Path
              </button>
              {settings.customAgyPath && (
                <button
                  type="button"
                  className="mg-btn"
                  onClick={() => {
                    setCustomPathDraft('');
                    void onUpdateSettings({ customAgyPath: null });
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {onCheckForUpdates && (
        <section className="mg-card" aria-label="Application updates">
          <div className="mg-card-row">
            <div>
              <strong>Application Updates</strong>
              <div className="mg-muted mg-text-sm" aria-live="polite">
                {updateState?.status === 'checking'
                  ? 'Checking for updates...'
                  : updateState?.status === 'available'
                    ? `Update available: v${updateState.availableVersion}`
                    : updateState?.status === 'downloading'
                      ? `Downloading update... ${updateState.progressPercent ?? 0}%`
                      : updateState?.status === 'downloaded'
                        ? `Update v${updateState.availableVersion} ready to install.`
                        : updateState?.status === 'not_available'
                          ? `Up to date (v${updateState.currentVersion}).`
                          : updateState?.status === 'error'
                            ? `Update error: ${updateState.errorMessage ?? 'unknown'}`
                            : `Current version: v${updateState?.currentVersion ?? '0.1.0'}`}
              </div>
            </div>
            <div className="mg-card-actions">
              <button
                type="button"
                className="mg-btn"
                disabled={
                  updateState?.status === 'checking' || updateState?.status === 'downloading'
                }
                onClick={() => void onCheckForUpdates()}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Check for updates</span>
              </button>
              {updateState?.status === 'available' && onDownloadUpdate && (
                <button
                  type="button"
                  className="mg-btn mg-btn--primary"
                  onClick={() => void onDownloadUpdate()}
                >
                  Download update
                </button>
              )}
              {updateState?.status === 'downloaded' && onInstallUpdate && (
                <button
                  type="button"
                  className="mg-btn mg-btn--primary"
                  onClick={() => void onInstallUpdate()}
                >
                  Restart to update
                </button>
              )}
            </div>
          </div>
          {updateState?.status === 'downloading' && (
            <progress
              aria-label="Update download progress"
              className="mg-progress-full"
              max={100}
              value={updateState.progressPercent ?? 0}
            />
          )}
        </section>
      )}

      {onExportDiagnostics && (
        <section className="mg-card" aria-label="Diagnostic bundle">
          <div className="mg-card-row">
            <div>
              <strong>Diagnostic Bundle</strong>
              <div className="mg-muted mg-text-sm">
                Exports redacted logs, engine version, and table counts (zero credentials or code).
              </div>
              {diagMessage && (
                <div className="mg-muted mg-text-sm mg-mt-1" aria-live="polite">
                  {diagMessage}
                </div>
              )}
            </div>
            <button
              type="button"
              className="mg-btn"
              onClick={async () => {
                const saved = await onExportDiagnostics();
                if (typeof saved === 'string' && saved) {
                  setDiagMessage(`Saved to ${saved}`);
                }
              }}
            >
              Export Diagnostics
            </button>
          </div>
        </section>
      )}

      {onCreatePairing && (
        <PairedDevicesSettings
          devices={pairedDevices}
          remoteStatus={remoteStatus}
          onCreatePairing={onCreatePairing}
          onConnectRelay={onConnectRelay ?? (() => {})}
          onDisconnectRelay={onDisconnectRelay ?? (() => {})}
          onStartDirectRemote={onStartDirectRemote}
          onStopDirectRemote={onStopDirectRemote}
          onRenameDevice={onRenamePairedDevice ?? (() => {})}
          onUpdateTtl={onUpdatePairedDeviceTtl ?? (() => {})}
          onRevokeDevice={onRevokePairedDevice ?? (() => {})}
        />
      )}
    </section>
  );
}
