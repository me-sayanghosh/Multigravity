import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Eye, Info, Lock, Shield, ShieldAlert } from 'lucide-react';
import {
  LOCAL_PERMISSION_META,
  LOCAL_PERMISSION_MODES,
  type LocalPermissionMode,
} from '@multigravity/shared';

interface LocalPermissionsPickerProps {
  mode: LocalPermissionMode;
  disabled?: boolean;
  defaultOpen?: boolean;
  onChange: (mode: LocalPermissionMode) => Promise<void> | void;
}

function ModeIcon({ mode, size = 15 }: { mode: LocalPermissionMode; size?: number }) {
  if (mode === 'request_review') return <Eye size={size} aria-hidden="true" />;
  if (mode === 'default') return <Lock size={size} aria-hidden="true" />;
  if (mode === 'auto') return <Shield size={size} aria-hidden="true" />;
  return <ShieldAlert size={size} aria-hidden="true" />;
}

export function LocalPermissionsPicker({
  mode,
  disabled = false,
  defaultOpen = false,
  onChange,
}: LocalPermissionsPickerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const currentMeta = LOCAL_PERMISSION_META[mode] ?? LOCAL_PERMISSION_META.default;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="mg-popover-anchor">
      <button
        type="button"
        className={`mg-composer-pill-btn mg-perm-trigger ${open ? 'mg-composer-pill-btn--active' : ''}`}
        aria-label={`Local permissions: ${currentMeta.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <ModeIcon mode={currentMeta.mode} size={13} />
        <span>{currentMeta.label}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="mg-antigravity-menu mg-permissions-menu"
          role="menu"
          aria-label="Local Permissions"
        >
          <div className="mg-menu-header-row">
            <span className="mg-menu-header-title">Local Permissions</span>
          </div>

          <div className="mg-menu-section">
            {LOCAL_PERMISSION_MODES.map((m) => {
              const meta = LOCAL_PERMISSION_META[m];
              const selected = m === currentMeta.mode;
              return (
                <button
                  key={m}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className={`mg-menu-row mg-perm-row ${selected ? 'mg-menu-row--selected' : ''}`}
                  onClick={() => {
                    setOpen(false);
                    void onChange(m);
                  }}
                >
                  <span className="mg-perm-row-icon">
                    <ModeIcon mode={m} size={15} />
                  </span>
                  <span className="mg-perm-row-body">
                    <span className="mg-perm-row-title-line">
                      <span className="mg-perm-row-title">{meta.label}</span>
                      {meta.isDefaultBadge && (
                        <span
                          className="mg-menu-tag"
                          title="Recommended fast local autonomy mode in Antigravity"
                        >
                          <span>Default</span>
                          <Info size={10} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                    <span className="mg-perm-row-desc">{meta.description}</span>
                  </span>
                  <span className="mg-perm-row-check">
                    {selected && <Check size={14} aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
