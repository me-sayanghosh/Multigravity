import type { ReactNode } from 'react';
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
  return (
    <div className="mg-shell">
      <aside className="mg-rail" aria-label="Account rail">
        <div className="mg-rail-header">
          <span className="mg-brand">{APP_NAME}</span>
          {railHeaderAction}
        </div>
        {railContent}
      </aside>
      <div className="mg-main">
        <header className="mg-topbar">{topbarContent}</header>
        <main className="mg-workspace">{children}</main>
      </div>
    </div>
  );
}
