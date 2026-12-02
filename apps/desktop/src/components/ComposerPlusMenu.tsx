import { useEffect, useRef, useState } from 'react';
import { AtSign, FolderPlus, ListOrdered, Paperclip, Plus, Slash } from 'lucide-react';

interface ComposerPlusMenuProps {
  foldersLocked?: boolean;
  queuedCount?: number;
  onPickFiles?: () => Promise<void> | void;
  onPickFolders?: () => Promise<void> | void;
  onInsertMention?: () => void;
  onInsertSlash?: () => void;
  onToggleQueue?: () => void;
}

export function ComposerPlusMenu({
  foldersLocked = false,
  queuedCount = 0,
  onPickFiles,
  onPickFolders,
  onInsertMention,
  onInsertSlash,
  onToggleQueue,
}: ComposerPlusMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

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
        className={`mg-composer-icon-btn ${open ? 'mg-composer-icon-btn--active' : ''}`}
        aria-label="Add attachments or context"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Attach files, folders, @ mentions, or / actions"
        onClick={() => setOpen((prev) => !prev)}
      >
        <Plus size={16} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="mg-antigravity-menu mg-plus-menu"
          role="menu"
          aria-label="Attach and insert"
        >
          {onPickFiles && (
            <button
              type="button"
              role="menuitem"
              className="mg-menu-row"
              onClick={() => {
                setOpen(false);
                void onPickFiles();
              }}
            >
              <span className="mg-menu-row-main">
                <Paperclip size={14} aria-hidden="true" />
                <span>Attach Files</span>
              </span>
              <span className="mg-menu-hint">Images, code, logs</span>
            </button>
          )}
          {onPickFolders && (
            <button
              type="button"
              role="menuitem"
              className="mg-menu-row"
              disabled={foldersLocked}
              onClick={() => {
                setOpen(false);
                void onPickFolders();
              }}
            >
              <span className="mg-menu-row-main">
                <FolderPlus size={14} aria-hidden="true" />
                <span>Attach Folders</span>
              </span>
              <span className="mg-menu-hint">{foldersLocked ? 'Locked in chat' : 'Worktree'}</span>
            </button>
          )}
          {onInsertMention && (
            <button
              type="button"
              role="menuitem"
              className="mg-menu-row"
              onClick={() => {
                setOpen(false);
                onInsertMention();
              }}
            >
              <span className="mg-menu-row-main">
                <AtSign size={14} aria-hidden="true" />
                <span>Mention File</span>
              </span>
              <span className="mg-menu-hint">@</span>
            </button>
          )}
          {onInsertSlash && (
            <button
              type="button"
              role="menuitem"
              className="mg-menu-row"
              onClick={() => {
                setOpen(false);
                onInsertSlash();
              }}
            >
              <span className="mg-menu-row-main">
                <Slash size={14} aria-hidden="true" />
                <span>Slash Actions</span>
              </span>
              <span className="mg-menu-hint">/</span>
            </button>
          )}
          {onToggleQueue && (
            <button
              type="button"
              role="menuitem"
              className="mg-menu-row"
              onClick={() => {
                setOpen(false);
                onToggleQueue();
              }}
            >
              <span className="mg-menu-row-main">
                <ListOrdered size={14} aria-hidden="true" />
                <span>Task Queue</span>
              </span>
              {queuedCount > 0 && <span className="mg-menu-badge">{queuedCount}</span>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
