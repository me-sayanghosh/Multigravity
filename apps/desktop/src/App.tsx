import { useEffect, useState } from 'react';
import { APP_NAME } from '@multigravity/shared';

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
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '24px' }}>
      <h1>{APP_NAME}</h1>
      <p data-testid="ipc-status">IPC bridge: {ipcStatus}</p>
    </main>
  );
}
