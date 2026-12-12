import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import type { Task } from '@multigravity/shared';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import { cleanIpcError } from '../lib/cleanIpcError';
import { useDismissablePopover } from '../hooks/useDismissablePopover';

export interface RailTaskActions {
  rename: (taskId: string, title: string) => Promise<unknown> | void;
  setPinned: (taskId: string, pinned: boolean) => Promise<unknown> | void;
  setArchived: (taskId: string, archived: boolean) => Promise<unknown> | void;
  remove: (taskId: string) => Promise<unknown> | void;
}

export interface RailTaskRowProps {
  task: Task;
  selected: boolean;
  /** Two-letter account chip, shown only when several accounts exist. */
  accountChip?: string;
  accountLabel?: string;
  actions?: RailTaskActions;
  onOpen: () => void;
}

const isLive = (t: Task) => t.state === 'running' || t.state === 'waiting_approval';

export function RailTaskRow({
  task,
  selected,
  accountChip,
  accountLabel,
  actions,
  onOpen,
}: RailTaskRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(task.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeMenu = () => {
    setMenuOpen(false);
    setConfirmDelete(false);
    setError(null);
  };
  useDismissablePopover(menuOpen, rootRef, closeMenu);

  useEffect(() => {
    if (renaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renaming]);

  const run = async (fn: () => Promise<unknown> | void, closeAfter = true) => {
    setError(null);
    try {
      await fn();
      if (closeAfter) closeMenu();
    } catch (err) {
      setError(cleanIpcError(err));
    }
  };

  const commitRename = async () => {
    const next = draft.trim();
    if (!actions || !next || next === task.title) {
      setRenaming(false);
      return;
    }
    try {
      await actions.rename(task.id, next);
      setRenaming(false);
    } catch (err) {
      setError(cleanIpcError(err));
    }
  };

  const onRenameKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setRenaming(false);
      setDraft(task.title);
    }
  };

  const archived = Boolean(task.archivedAt);
  const pinned = Boolean(task.pinnedAt);

  if (renaming) {
    return (
      <div className="mg-rail-task-row mg-rail-task-row--editing" ref={rootRef}>
        <input
          ref={inputRef}
          className="mg-input mg-rail-rename-input"
          aria-label={`Rename ${task.title}`}
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onRenameKey}
          onBlur={() => void commitRename()}
        />
        {error && <div className="mg-rail-row-error">{error}</div>}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`mg-rail-task-row ${menuOpen ? 'mg-rail-task-row--menu' : ''}`}
      onContextMenu={(e) => {
        if (!actions) return;
        e.preventDefault();
        setMenuOpen(true);
      }}
    >
      <button
        type="button"
        className={`mg-rail-subtask ${selected ? 'mg-rail-subtask--active' : ''}`}
        title={accountLabel ? `${task.title} — ${accountLabel}` : task.title}
        onClick={onOpen}
      >
        {pinned && <Pin size={10} aria-label="Pinned" className="mg-rail-pin-icon" />}
        <span className="mg-rail-subtask-title">{task.title}</span>
        {accountChip && (
          <span className="mg-rail-acct-chip" aria-label={`Account ${accountLabel ?? accountChip}`}>
            {accountChip}
          </span>
        )}
        {isLive(task) ? (
          <span
            className="mg-task-live-dot"
            aria-label={task.state === 'waiting_approval' ? 'Waiting' : 'Running'}
          />
        ) : (
          <span className="mg-task-count">{formatRelativeTime(task.createdAt, true)}</span>
        )}
      </button>

      {actions && (
        <button
          type="button"
          className="mg-rail-mini-btn mg-rail-task-more"
          aria-label={`Actions for ${task.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <MoreHorizontal size={13} aria-hidden="true" />
        </button>
      )}

      {menuOpen && actions && (
        <div
          className="mg-rail-menu mg-rail-task-menu"
          role="menu"
          aria-label={`${task.title} actions`}
        >
          {confirmDelete ? (
            <div className="mg-rail-confirm">
              <p>Delete this chat and its history? This can&apos;t be undone.</p>
              <div className="mg-rail-confirm-actions">
                <button
                  type="button"
                  className="mg-btn mg-btn--ghost mg-btn--compact"
                  onClick={closeMenu}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="mg-btn mg-btn--danger mg-btn--compact"
                  onClick={() => void run(() => actions.remove(task.id), false)}
                >
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  setDraft(task.title);
                  setRenaming(true);
                }}
              >
                <Pencil size={13} aria-hidden="true" />
                <span>Rename</span>
              </button>
              {!archived && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void run(() => actions.setPinned(task.id, !pinned))}
                >
                  {pinned ? (
                    <PinOff size={13} aria-hidden="true" />
                  ) : (
                    <Pin size={13} aria-hidden="true" />
                  )}
                  <span>{pinned ? 'Unpin' : 'Pin to top'}</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  void run(() => actions.setArchived(task.id, !archived), !isLive(task))
                }
              >
                {archived ? (
                  <ArchiveRestore size={13} aria-hidden="true" />
                ) : (
                  <Archive size={13} aria-hidden="true" />
                )}
                <span>{archived ? 'Restore' : 'Archive'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="mg-rail-menu-danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Delete…</span>
              </button>
            </>
          )}
          {error && <div className="mg-rail-row-error">{error}</div>}
        </div>
      )}
    </div>
  );
}
