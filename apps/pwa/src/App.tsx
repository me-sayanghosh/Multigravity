import { Shield, Smartphone } from 'lucide-react';
import { getPwaTitle } from './index';

export function App() {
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
        <section className="mg-pwa-card">
          <h1 style={{ margin: 0, fontSize: 18 }}>Pair with Multi-Gravity Desktop</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
            Scan the QR code in your Desktop app under Accounts &amp; Remote Mobile Access to begin
            end-to-end encrypted control.
          </p>
        </section>
      </main>
    </div>
  );
}
