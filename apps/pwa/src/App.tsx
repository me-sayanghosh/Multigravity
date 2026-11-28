import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { AppEvent, ChangeSet, Message, ModelDescriptor } from '@multigravity/shared';
import {
  Activity,
  FileDiff,
  Fingerprint,
  LayoutGrid,
  Lock,
  QrCode,
  Shield,
  Smartphone,
  Unplug,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AuthGateScreen } from './components/AuthGateScreen';
import { MobileAccountsScreen } from './components/MobileAccountsScreen';
import { MobileApprovalBanner } from './components/MobileApprovalBanner';
import { MobileDiffReviewScreen } from './components/MobileDiffReviewScreen';
import { MobileLiveOutputScreen } from './components/MobileLiveOutputScreen';
import { MobilePromptComposer } from './components/MobilePromptComposer';
import { getPwaTitle } from './index';
import { PwaAuthManager, type AuthGateStatus } from './lib/authGate';
import {
  clearPairingSession,
  clearUrlFragment,
  ingestPairingUrl,
  loadPairingSession,
  loadStoredPairingRecord,
  savePairingRecord,
  type StoredPairingRecord,
} from './lib/pairingStore';
import {
  formatDesktopStatusBanner,
  PwaRelayClient,
  type RelayClientStatus,
} from './lib/relayClient';
import { subscribeBrowserWebPush } from './lib/pushClient';
import { useRemoteStore, type RemoteSnapshotPayload } from './store/remoteStore';

export function App() {
  const auth = useMemo(() => new PwaAuthManager(), []);
  const clientRef = useRef<PwaRelayClient | null>(null);
  const fetchedMessagesRef = useRef(new Set<string>());
  const fetchedModelsRef = useRef(new Set<string>());
  const [pairingRecord, setPairingRecord] = useState<StoredPairingRecord | null>(null);
  const [gateStatus, setGateStatus] = useState<AuthGateStatus>('unpaired');
  const [activeTab, setActiveTab] = useState<'accounts' | 'live' | 'review' | 'device'>('accounts');
  const [relayStatus, setRelayStatus] = useState<RelayClientStatus>({
    socketState: 'disconnected',
    desktopOnline: false,
    lastSeenDesktopAt: null,
    revoked: false,
    error: null,
  });
  const [urlInput, setUrlInput] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('My Phone');
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accounts = useRemoteStore((s) => s.accounts);
  const tasksByAccount = useRemoteStore((s) => s.tasksByAccount);
  const messagesByTask = useRemoteStore((s) => s.messagesByTask);
  const approvalsById = useRemoteStore((s) => s.approvalsById);
  const changeSetsByTask = useRemoteStore((s) => s.changeSetsByTask);
  const modelsByAccount = useRemoteStore((s) => s.modelsByAccount);
  const selectedAccountId = useRemoteStore((s) => s.selectedAccountId);
  const selectedTaskByAccount = useRemoteStore((s) => s.selectedTaskByAccount);
  const setSelectedAccountId = useRemoteStore((s) => s.setSelectedAccountId);
  const setSelectedTask = useRemoteStore((s) => s.setSelectedTask);
  const setMessagesForTask = useRemoteStore((s) => s.setMessagesForTask);
  const setChangeSetForTask = useRemoteStore((s) => s.setChangeSetForTask);
  const setModelsForAccount = useRemoteStore((s) => s.setModelsForAccount);
  const applySnapshot = useRemoteStore((s) => s.applySnapshot);
  const applyAppEvent = useRemoteStore((s) => s.applyAppEvent);
  const resetStore = useRemoteStore((s) => s.reset);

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

      const existing = await loadStoredPairingRecord();
      if (active && existing) {
        setPairingRecord(existing);
        setGateStatus(auth.getStatus(existing));
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, [auth]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyDeepLink = (
      accountId: string | null,
      taskId: string | null,
      eventType: string | null
    ) => {
      if (!accountId) return;
      setSelectedAccountId(accountId);
      if (taskId) setSelectedTask(accountId, taskId);
      setActiveTab(eventType === 'approval_needed' ? 'review' : 'live');
    };

    const params = new URLSearchParams(window.location.search);
    const paramAccount = params.get('accountId');
    if (paramAccount) {
      applyDeepLink(paramAccount, params.get('taskId'), params.get('eventType'));
      if (window.history?.replaceState) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    }

    const onSwMessage = (ev: MessageEvent) => {
      const payload = ev.data as {
        type?: string;
        accountId?: string | null;
        taskId?: string | null;
        eventType?: string | null;
      } | null;
      if (payload?.type === 'mg:notification-focus') {
        applyDeepLink(payload.accountId ?? null, payload.taskId ?? null, payload.eventType ?? null);
      }
    };

    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);
    return () => {
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
    };
  }, [setSelectedAccountId, setSelectedTask]);

  useEffect(() => {
    if (gateStatus !== 'unlocked' || !pairingRecord) return;
    const checkLock = () => {
      const next = auth.getStatus(pairingRecord);
      if (next !== 'unlocked') {
        setGateStatus(next);
      }
    };
    const timer = setInterval(checkLock, 15_000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkLock();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [auth, gateStatus, pairingRecord]);

  useEffect(() => {
    if (gateStatus !== 'unlocked' || !pairingRecord) return;
    let disposed = false;
    let client: PwaRelayClient | null = null;
    let unsubStatus: (() => void) | null = null;
    let unsubEvents: (() => void) | null = null;

    void loadPairingSession().then((loaded) => {
      if (disposed || !loaded) return;
      client = new PwaRelayClient({
        record: loaded.record,
        keys: loaded.keys,
      });
      clientRef.current = client;

      let sentPairOrSync = false;
      unsubStatus = client.onStatusChange((next) => {
        if (disposed) return;
        setRelayStatus(next);
        if (next.socketState === 'connected' && next.desktopOnline && !sentPairOrSync && client) {
          sentPairOrSync = true;
          if (!loaded.record.pairConfirmed) {
            void client.sendPairRequest().catch(() => {});
          } else {
            void client
              .callRpc<RemoteSnapshotPayload>('get_snapshot')
              .then((snap) => {
                if (!disposed) applySnapshot(snap);
              })
              .catch(() => {});
          }
        }
        if (!next.desktopOnline) {
          sentPairOrSync = false;
        }
      });

      unsubEvents = client.onEvent((ev) => {
        if (disposed) return;
        if (ev.kind === 'pair_confirmed') {
          const updated: StoredPairingRecord = {
            ...loaded.record,
            pairConfirmed: true,
            sessionExpiresAt: ev.sessionExpiresAt ?? loaded.record.sessionExpiresAt,
          };
          void savePairingRecord(updated);
          setPairingRecord(updated);
          if (ev.snapshot) {
            applySnapshot(ev.snapshot as RemoteSnapshotPayload);
          }
          return;
        }
        if (ev.kind === 'event' && ev.data) {
          applyAppEvent(ev.data as AppEvent);
        }
      });

      client.connect();
    });

    return () => {
      disposed = true;
      unsubStatus?.();
      unsubEvents?.();
      client?.disconnect();
      if (clientRef.current === client) {
        clientRef.current = null;
      }
    };
  }, [gateStatus, pairingRecord, applySnapshot, applyAppEvent]);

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
    clientRef.current?.disconnect();
    await clearPairingSession();
    await auth.clearAuth();
    resetStore();
    setPairingRecord(null);
    setGateStatus('unpaired');
  };

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null;
  const activeAccountTasks = selectedAccount ? (tasksByAccount[selectedAccount.id] ?? []) : [];
  const activeTaskId = selectedAccount
    ? (selectedTaskByAccount[selectedAccount.id] ?? activeAccountTasks[0]?.id ?? null)
    : null;
  const activeTask = activeAccountTasks.find((t) => t.id === activeTaskId) ?? null;
  const activeMessages = activeTaskId ? (messagesByTask[activeTaskId] ?? []) : [];
  const activeChangeSet = activeTaskId ? (changeSetsByTask[activeTaskId] ?? null) : null;
  const activeModels = selectedAccount ? (modelsByAccount[selectedAccount.id] ?? []) : [];
  const allApprovals = Object.values(approvalsById);
  const accountApprovals = selectedAccount
    ? allApprovals.filter((a) => a.accountId === selectedAccount.id)
    : allApprovals;

  const refreshTaskDiff = (taskId: string) => {
    const client = clientRef.current;
    if (!client) return;
    void client
      .callRpc<{ changeSet: ChangeSet | null }>('get_diff', { taskId })
      .then((res) => setChangeSetForTask(taskId, res.changeSet ?? null))
      .catch(() => {});
  };

  const refreshTaskMessages = (taskId: string) => {
    const client = clientRef.current;
    if (!client) return;
    void client
      .callRpc<{ messages: Message[] }>('list_messages', { taskId })
      .then((res) => setMessagesForTask(taskId, res.messages ?? []))
      .catch(() => {
        fetchedMessagesRef.current.delete(taskId);
      });
  };

  useEffect(() => {
    if (!relayStatus.desktopOnline) {
      fetchedMessagesRef.current.clear();
      fetchedModelsRef.current.clear();
      return;
    }
    if (
      gateStatus === 'unlocked' &&
      activeTab === 'live' &&
      activeTaskId &&
      !messagesByTask[activeTaskId] &&
      !fetchedMessagesRef.current.has(activeTaskId)
    ) {
      fetchedMessagesRef.current.add(activeTaskId);
      refreshTaskMessages(activeTaskId);
    }
    if (
      gateStatus === 'unlocked' &&
      selectedAccount &&
      relayStatus.desktopOnline &&
      !modelsByAccount[selectedAccount.id] &&
      !fetchedModelsRef.current.has(selectedAccount.id) &&
      clientRef.current
    ) {
      fetchedModelsRef.current.add(selectedAccount.id);
      void clientRef.current
        .callRpc<{ models: ModelDescriptor[] }>('get_models', { accountId: selectedAccount.id })
        .then((res) => setModelsForAccount(selectedAccount.id, res.models ?? []))
        .catch(() => {
          fetchedModelsRef.current.delete(selectedAccount.id);
        });
    }
  }, [
    gateStatus,
    activeTab,
    activeTaskId,
    messagesByTask,
    selectedAccount,
    relayStatus.desktopOnline,
    modelsByAccount,
    setModelsForAccount,
  ]);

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
        ) : activeTab === 'accounts' ? (
          <MobileAccountsScreen
            accounts={accounts}
            tasksByAccount={tasksByAccount}
            approvalsById={approvalsById}
            selectedAccountId={selectedAccount?.id ?? null}
            onSelectAccount={(accountId) => {
              setSelectedAccountId(accountId);
              setActiveTab('live');
            }}
          />
        ) : activeTab === 'live' ? (
          <>
            <MobileApprovalBanner
              approvals={accountApprovals}
              onRespond={async (approvalId, approved, editedCommand) => {
                await clientRef.current?.callRpc('respond_approval', {
                  approvalId,
                  approved,
                  editedCommand,
                });
              }}
            />
            <MobileLiveOutputScreen
              account={selectedAccount}
              tasks={activeAccountTasks}
              activeTaskId={activeTaskId}
              messages={activeMessages}
              onSelectTask={(taskId) => {
                if (selectedAccount) setSelectedTask(selectedAccount.id, taskId);
                refreshTaskMessages(taskId);
              }}
              onRefreshMessages={refreshTaskMessages}
            />
            {selectedAccount && (
              <MobilePromptComposer
                accountId={selectedAccount.id}
                activeTask={activeTask}
                models={activeModels}
                isRunning={selectedAccount.status === 'running'}
                disabled={!relayStatus.desktopOnline}
                onSendPrompt={async (params) => {
                  const client = clientRef.current;
                  if (!client) return;
                  try {
                    setError(null);
                    const action = params.enqueue ? 'enqueue_task' : 'send_prompt';
                    const res = await client.callRpc<{ task?: { id: string } }>(action, params);
                    if (res?.task?.id) {
                      setSelectedTask(params.accountId, res.task.id);
                    }
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  }
                }}
                onStopTask={async (taskId) => {
                  await clientRef.current?.callRpc('stop_task', { taskId });
                }}
              />
            )}
          </>
        ) : activeTab === 'review' ? (
          <>
            <MobileApprovalBanner
              approvals={allApprovals}
              onRespond={async (approvalId, approved, editedCommand) => {
                await clientRef.current?.callRpc('respond_approval', {
                  approvalId,
                  approved,
                  editedCommand,
                });
              }}
            />
            <MobileDiffReviewScreen
              taskTitle={activeTask?.title ?? null}
              changeSet={activeChangeSet}
              onRefresh={() => {
                if (activeTaskId) refreshTaskDiff(activeTaskId);
              }}
              onReview={async (changeSetId, decision, comment) => {
                const client = clientRef.current;
                if (!client) return;
                const res = await client.callRpc<{ changeSet: ChangeSet }>('review_diff', {
                  changeSetId,
                  decision,
                  comment,
                });
                if (res?.changeSet && activeTaskId) {
                  setChangeSetForTask(activeTaskId, res.changeSet);
                }
              }}
            />
          </>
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
              className="mg-pwa-btn"
              onClick={async () => {
                setError(null);
                setPushNotice(null);
                try {
                  const res = await subscribeBrowserWebPush({
                    relayUrl: pairingRecord.relayUrl,
                    roomId: pairingRecord.roomId,
                    deviceId: pairingRecord.mobileId,
                  });
                  if (!res.subscribed) {
                    setError('Web Push permission was not granted or Relay push endpoint failed.');
                    return;
                  }
                  if (clientRef.current && res.subscription) {
                    await clientRef.current
                      .callRpc('register_push_subscription', {
                        subscription: res.subscription,
                      })
                      .catch(() => {});
                  }
                  setPushNotice('Web Push alerts enabled for this device.');
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              <span>Enable Web Push Alerts</span>
            </button>
            {pushNotice && (
              <div style={{ fontSize: 12, color: 'var(--success)' }} role="status">
                {pushNotice}
              </div>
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

      {gateStatus === 'unlocked' && pairingRecord && (
        <nav className="mg-pwa-nav" aria-label="Remote navigation">
          <button
            type="button"
            className={`mg-pwa-nav-btn ${activeTab === 'accounts' ? 'mg-pwa-nav-btn--active' : ''}`}
            onClick={() => setActiveTab('accounts')}
          >
            <LayoutGrid size={16} aria-hidden="true" />
            <span>Accounts</span>
          </button>
          <button
            type="button"
            className={`mg-pwa-nav-btn ${activeTab === 'live' ? 'mg-pwa-nav-btn--active' : ''}`}
            onClick={() => setActiveTab('live')}
          >
            <Activity size={16} aria-hidden="true" />
            <span>Live</span>
          </button>
          <button
            type="button"
            className={`mg-pwa-nav-btn ${activeTab === 'review' ? 'mg-pwa-nav-btn--active' : ''}`}
            onClick={() => {
              setActiveTab('review');
              if (activeTaskId) refreshTaskDiff(activeTaskId);
            }}
          >
            <FileDiff size={16} aria-hidden="true" />
            <span>Review{allApprovals.length > 0 ? ` (${allApprovals.length})` : ''}</span>
          </button>
          <button
            type="button"
            className={`mg-pwa-nav-btn ${activeTab === 'device' ? 'mg-pwa-nav-btn--active' : ''}`}
            onClick={() => setActiveTab('device')}
          >
            <Smartphone size={16} aria-hidden="true" />
            <span>Device</span>
          </button>
        </nav>
      )}
    </div>
  );
}
