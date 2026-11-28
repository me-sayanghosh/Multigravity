import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Keyboard, X } from 'lucide-react';

export interface ShortcutRow {
  keys: string;
  description: string;
}

export const KEYBOARD_SHORTCUTS: readonly ShortcutRow[] = [
  { keys: '⌘/Ctrl + 1..6', description: 'Switch to account 1 through 6' },
  { keys: '↑ / ↓ / Home / End', description: 'Navigate accounts in the sidebar rail' },
  { keys: '⌘/Ctrl + Shift + O', description: 'Open Multi-Account Overview' },
  { keys: '⌘/Ctrl + ,', description: 'Open Accounts & Settings' },
  { keys: '⌘/Ctrl + D', description: 'Review Diff for active task' },
  { keys: '⌘/Ctrl + /', description: 'Toggle Keyboard Shortcuts cheatsheet' },
  { keys: 'y / n', description: 'Approve or Reject pending action (outside inputs)' },
  { keys: 'Esc', description: 'Close modal or return to active task' },
];

export function getNextTrapIndex(currentIndex: number, total: number, shiftKey: boolean): number {
  if (total <= 0) return -1;
  if (currentIndex < 0) return shiftKey ? total - 1 : 0;
  return shiftKey ? (currentIndex - 1 + total) % total : (currentIndex + 1) % total;
}

interface FocusTargetLike {
  focus: () => void;
}

export function restoreFocusTarget(target: FocusTargetLike | null | undefined): boolean {
  if (!target || typeof target.focus !== 'function') return false;
  target.focus();
  return true;
}

interface ShortcutHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutHelpModal({ open, onClose }: ShortcutHelpModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    return () => {
      restoreFocusTarget(previousFocusRef.current);
      previousFocusRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusables.length === 0) return;
      const curIdx = focusables.indexOf(document.activeElement as HTMLElement);
      const nextIdx = getNextTrapIndex(curIdx, focusables.length, event.shiftKey);
      if (nextIdx >= 0) {
        event.preventDefault();
        focusables[nextIdx]?.focus();
      }
    }
  };

  return (
    <div className="mg-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="mg-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mg-shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="mg-modal-header">
          <div className="mg-callout-title">
            <Keyboard size={18} aria-hidden="true" />
            <h2 id="mg-shortcuts-title" className="mg-modal-title">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="mg-btn"
            aria-label="Close shortcuts cheatsheet"
            onClick={onClose}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <table className="mg-diff-table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th scope="col" style={{ textAlign: 'left', padding: '6px 8px' }}>
                Shortcut
              </th>
              <th scope="col" style={{ textAlign: 'left', padding: '6px 8px' }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {KEYBOARD_SHORTCUTS.map((row) => (
              <tr key={row.keys}>
                <td style={{ padding: '6px 8px' }}>
                  <code>{row.keys}</code>
                </td>
                <td style={{ padding: '6px 8px' }}>{row.description}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mg-card-actions" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="mg-btn mg-btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
