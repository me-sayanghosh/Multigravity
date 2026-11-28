import { useEffect, useState } from 'react';
import { APP_NAME } from '@multigravity/shared';
import { AppShell } from './components/AppShell';
import { StatusBadge } from './components/StatusBadge';

export function App() {
  const [ipcStatus, setIpcStatus] = useState<'checking' | 'connected' | 'offline'>('checking');

  useEffect(() => {
    let active = true;
    const bridge = window.multigravity;
    if (!bridge) {
      setIpcStatus('offline');
      return;
    }
    bridge
      .ping()
      .then((res) => {
        if (active && res.ok) setIpcStatus('connected');
      })
      .catch(() => {
        if (active) setIpcStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell
      railContent={
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: 0 }}>
          No accounts signed in yet.
        </p>
      }
      topbarContent={
        <>
          <strong>{APP_NAME}</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <StatusBadge status={ipcStatus === 'connected' ? 'done' : 'idle'} compact />
            <span data-testid="ipc-status" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              IPC: {ipcStatus}
            </span>
          </div>
        </>
      }
    >
      <section>
        <h1 style={{ marginTop: 0 }}>Welcome to {APP_NAME}</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Isolated multi-account agent workspace shell ready.
        </p>
      </section>
    </AppShell>
  );
}
