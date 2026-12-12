import { useMemo, useState, type FormEvent } from 'react';
import { RefreshCw, Terminal, UserPlus } from 'lucide-react';
import {
  DEFAULT_APP_SETTINGS,
  type Account,
  type AccountAuthMethod,
  type AppSettings,
  type EngineHealthStatus,
  type PairedDevice,
  type AccountIdentity,
  type RemoteBridgeStatus,
  type Task,
  type RemotePairingPayload,
  type UpdateStatePayload,
} from '@multigravity/shared';
import { PairedDevicesSettings } from './PairedDevicesSettings';
import { AccountCard, accountNeedsAttention, formatTokenCount } from './AccountCard';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';

interface AccountsSettingsProps {
  accounts: Account[];
  tasksByAccount?: Record<string, Task[]>;
  identities?: Record<string, AccountIdentity>;
  tokensByAccount?: Record<string, number>;
  onNewChat?: (accountId: string) => void;
  onOpenTask?: (accountId: string, taskId: string) => void;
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
  tasksByAccount = {},
  identities = {},
  tokensByAccount = {},
  onNewChat,
  onOpenTask,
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

  const cliMissing = engineHealth !== null && !engineHealth.installed;

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'attention'>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(accounts.slice(0, 1).map((a) => a.id))
  );
  const hasChatMatch = (acc: Account) =>
    (tasksByAccount[acc.id] ?? []).some((t) => matchesSearch(query, t.title));
  const visibleAccounts = useMemo(
    () =>
      accounts.filter((acc) => {
        if (statusFilter === 'attention' && !accountNeedsAttention(acc)) return false;
        if (
          statusFilter === 'active' &&
          acc.status !== 'running' &&
          acc.status !== 'waiting_approval'
        ) {
          return false;
        }
        return (
          matchesSearch(query, acc.label, identities[acc.id]?.email) ||
          (tasksByAccount[acc.id] ?? []).some((t) => matchesSearch(query, t.title, acc.label))
        );
      }),
    [accounts, tasksByAccount, identities, query, statusFilter]
  );
  const stats = useMemo(() => {
    const running = accounts.filter(
      (a) => a.status === 'running' || a.status === 'waiting_approval'
    ).length;
    const attention = accounts.filter(accountNeedsAttention).length;
    const tokens = accounts.reduce((sum, a) => sum + (tokensByAccount[a.id] ?? 0), 0);
    return { running, attention, tokens };
  }, [accounts, tokensByAccount]);
  const allExpanded =
    visibleAccounts.length > 0 && visibleAccounts.every((a) => expandedIds.has(a.id));
  const toggleExpanded = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label || busyId) return;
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
          <h1 className="mg-task-title">Accounts ({accounts.length})</h1>
          <p className="mg-muted">
            Each account signs in through Google&apos;s own flow inside an isolated profile folder.
            No passwords or tokens are stored by MultiGravity.
          </p>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className="mg-acct-summary" role="group" aria-label="Account summary">
          <div className="mg-acct-stat">
            <strong>{accounts.length}</strong>
            <span className="mg-muted">{accounts.length === 1 ? 'account' : 'accounts'}</span>
          </div>
          <div className="mg-acct-stat">
            <strong>{stats.running}</strong>
            <span className="mg-muted">working now</span>
          </div>
          <div className={`mg-acct-stat ${stats.attention ? 'mg-acct-stat--warn' : ''}`}>
            <strong>{stats.attention}</strong>
            <span className="mg-muted">need attention</span>
          </div>
          <div className="mg-acct-stat">
            <strong>{formatTokenCount(stats.tokens)}</strong>
            <span className="mg-muted">tokens used</span>
          </div>
        </div>
      )}

      {cliMissing && (
        <div className="mg-callout mg-callout--warning" role="alert">
          <div className="mg-callout-title">
            <Terminal size={16} aria-hidden="true" />
            <strong>Antigravity CLI (`agy`) is not installed</strong>
          </div>
          <p className="mg-cli-missing-copy">
            Install `agy` before signing in accounts, then relaunch MultiGravity:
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
          placeholder="Account label (e.g. Work Pro, Client A)"
          value={newLabel}
          disabled={cliMissing || busyId !== null}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <select
          className="mg-select"
          aria-label="Account sign-in type"
          value={newAuthMethod}
          disabled={cliMissing || busyId !== null}
          onChange={(e) => setNewAuthMethod(e.target.value as AccountAuthMethod)}
        >
          <option value="oauth-personal">Google (Personal)</option>
          <option value="oauth-business">Business Account</option>
        </select>
        <button
          type="submit"
          className="mg-btn mg-btn--primary"
          disabled={!newLabel.trim() || cliMissing || busyId !== null}
        >
          <UserPlus size={14} aria-hidden="true" />
          <span>{busyId === '__add__' ? 'Signing in with Google...' : 'Add & Sign In'}</span>
        </button>
      </form>

      {accounts.length > 0 && (
        <ScreenSearchBar
          value={query}
          onChange={setQuery}
          label="Search accounts"
          placeholder="Search by name, email or chat..."
          resultCount={visibleAccounts.length}
        >
          <span className="mg-segmented" role="group" aria-label="Filter accounts">
            {(
              [
                ['all', 'All'],
                ['active', 'Working'],
                ['attention', 'Needs attention'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                className={`mg-segmented-btn ${statusFilter === key ? 'mg-segmented-btn--active' : ''}`}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </span>
          <button
            type="button"
            className="mg-btn mg-btn--ghost mg-btn--compact"
            onClick={() =>
              setExpandedIds(allExpanded ? new Set() : new Set(visibleAccounts.map((a) => a.id)))
            }
          >
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </button>
        </ScreenSearchBar>
      )}

      <div className="mg-account-cards">
        {accounts.length === 0 ? (
          <div className="mg-rail-empty">
            No accounts configured. Add as many Google AI Pro accounts as you need above.
          </div>
        ) : visibleAccounts.length === 0 ? (
          <div className="mg-rail-empty">
            {query.trim()
              ? `No accounts or chats match “${query.trim()}”.`
              : 'No accounts in this view.'}
          </div>
        ) : (
          visibleAccounts.map((acc) => (
            <AccountCard
              key={acc.id}
              account={acc}
              identity={identities[acc.id]}
              tokens={tokensByAccount[acc.id] ?? 0}
              onNewChat={onNewChat ? () => onNewChat(acc.id) : undefined}
              tasks={tasksByAccount[acc.id] ?? []}
              expanded={expandedIds.has(acc.id) || (query.trim().length > 0 && hasChatMatch(acc))}
              busy={busyId === acc.id}
              cliMissing={cliMissing}
              editing={editingId === acc.id}
              editingLabel={editingLabel}
              onToggle={() => toggleExpanded(acc.id)}
              onOpenTask={(accountId, taskId) => onOpenTask?.(accountId, taskId)}
              onStartRename={() => {
                setEditingId(acc.id);
                setEditingLabel(acc.label);
              }}
              onChangeRename={setEditingLabel}
              onSaveRename={() => void handleSaveRename(acc.id)}
              onCancelRename={() => setEditingId(null)}
              onReauth={() => void handleAction(acc.id, () => onReauthAccount(acc.id))}
              onRemove={() => void handleAction(acc.id, () => onRemoveAccount(acc.id))}
            />
          ))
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
