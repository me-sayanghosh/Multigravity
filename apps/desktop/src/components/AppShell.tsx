import { useState, type ReactNode } from 'react';
import { PanelLeft } from 'lucide-react';
import { APP_NAME } from '@multigravity/shared';

interface AppShellProps {
  railHeaderAction?: ReactNode;
  railContent: ReactNode;
  topbarContent?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  railHeaderAction,
  railContent,
  topbarContent,
  children,
}: AppShellProps) {
  const [railCollapsed, setRailCollapsed] = useState(false);

  return (
    <div className={`mg-shell ${railCollapsed ? 'mg-shell--collapsed' : ''}`}>
      <aside className="mg-rail" aria-label="Account rail" aria-hidden={railCollapsed || undefined}>
        <div className="mg-rail-header">
          <span className="mg-brand">{APP_NAME}</span>
          {railHeaderAction}
        </div>
        {railContent}
      </aside>
      <div className="mg-main">
        <header className="mg-topbar">
          <button
            type="button"
            className="mg-icon-btn"
            aria-label={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!railCollapsed}
            onClick={() => setRailCollapsed((prev) => !prev)}
          >
            <PanelLeft size={15} aria-hidden="true" />
          </button>
          {topbarContent}
        </header>
        <main className="mg-workspace">{children}</main>
      </div>
    </div>
  );
}
