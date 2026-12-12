import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ArrowLeft, ArrowRight, PanelLeft } from 'lucide-react';
import { APP_NAME } from '@multigravity/shared';

export const RAIL_MIN_WIDTH = 220;
export const RAIL_MAX_WIDTH = 520;
export const RAIL_DEFAULT_WIDTH = 276;
const RAIL_WIDTH_KEY = 'mg.rail.width';

export function clampRailWidth(width: number): number {
  if (!Number.isFinite(width)) return RAIL_DEFAULT_WIDTH;
  return Math.min(RAIL_MAX_WIDTH, Math.max(RAIL_MIN_WIDTH, Math.round(width)));
}

function readRailWidth(): number {
  try {
    const raw = window.localStorage.getItem(RAIL_WIDTH_KEY);
    return raw ? clampRailWidth(Number(raw)) : RAIL_DEFAULT_WIDTH;
  } catch {
    return RAIL_DEFAULT_WIDTH;
  }
}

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
  const [railWidth, setRailWidth] = useState<number>(readRailWidth);
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(RAIL_WIDTH_KEY, String(railWidth));
    } catch {
      /* storage unavailable */
    }
  }, [railWidth]);

  const onResizeStart = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { startX: e.clientX, startWidth: railWidth };
      setResizing(true);
    },
    [railWidth]
  );
  const onResizeMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag) setRailWidth(clampRailWidth(drag.startWidth + e.clientX - drag.startX));
  };
  const onResizeEnd = () => {
    dragRef.current = null;
    setResizing(false);
  };
  const onResizeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 12;
    if (e.key === 'ArrowLeft') setRailWidth((w) => clampRailWidth(w - step));
    else if (e.key === 'ArrowRight') setRailWidth((w) => clampRailWidth(w + step));
    else if (e.key === 'Home') setRailWidth(RAIL_MIN_WIDTH);
    else if (e.key === 'End') setRailWidth(RAIL_MAX_WIDTH);
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={`mg-shell ${railCollapsed ? 'mg-shell--collapsed' : ''} ${resizing ? 'mg-shell--resizing' : ''}`}
      style={{ ['--rail-width' as string]: `${railWidth}px` }}
    >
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
        {!railCollapsed && (
          <div
            className="mg-rail-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuenow={railWidth}
            aria-valuemin={RAIL_MIN_WIDTH}
            aria-valuemax={RAIL_MAX_WIDTH}
            tabIndex={0}
            onPointerDown={onResizeStart}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeEnd}
            onPointerCancel={onResizeEnd}
            onDoubleClick={() => setRailWidth(RAIL_DEFAULT_WIDTH)}
            onKeyDown={onResizeKey}
          />
        )}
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
