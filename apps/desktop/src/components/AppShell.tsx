import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, PanelLeft } from 'lucide-react';
import { APP_NAME } from '@multigravity/shared';

interface AppShellProps {
  railHeaderAction?: ReactNode;
  railContent: ReactNode;
  topbarContent?: ReactNode;
  workspaceClassName?: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  children: ReactNode;
}

export function AppShell({
  railHeaderAction,
  railContent,
  topbarContent,
  workspaceClassName = '',
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  children,
}: AppShellProps) {
  const [railCollapsed, setRailCollapsed] = useState(false);

  return (
    <div className={`mg-shell ${railCollapsed ? 'mg-shell--collapsed' : ''}`}>
      <aside className="mg-rail" aria-label="Account rail" aria-hidden={railCollapsed || undefined}>
        <div className="mg-rail-header">
          <span className="mg-brand">{APP_NAME}</span>
          <div className="mg-rail-header-actions">
            {railHeaderAction}
            <button
              type="button"
              className="mg-rail-mini-btn"
              aria-label="Collapse sidebar"
              aria-expanded={!railCollapsed}
              onClick={() => setRailCollapsed(true)}
            >
              <PanelLeft size={14} aria-hidden="true" />
            </button>
            {onGoBack && (
              <button
                type="button"
                className="mg-rail-mini-btn"
                aria-label="Go back"
                disabled={!canGoBack}
                onClick={onGoBack}
              >
                <ArrowLeft size={13} aria-hidden="true" />
              </button>
            )}
            {onGoForward && (
              <button
                type="button"
                className="mg-rail-mini-btn"
                aria-label="Go forward"
                disabled={!canGoForward}
                onClick={onGoForward}
              >
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {railContent}
      </aside>
      <div className="mg-main">
        <header className="mg-topbar">
          {railCollapsed && (
            <button
              type="button"
              className="mg-icon-btn"
              aria-label="Expand sidebar"
              aria-expanded={false}
              onClick={() => setRailCollapsed(false)}
            >
              <PanelLeft size={15} aria-hidden="true" />
            </button>
          )}
          {topbarContent}
        </header>
        <main className={`mg-workspace ${workspaceClassName}`.trim()}>{children}</main>
      </div>
    </div>
  );
}
