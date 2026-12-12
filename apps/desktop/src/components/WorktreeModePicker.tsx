import { useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, GitBranch, Laptop } from 'lucide-react';
import { useDismissablePopover } from '../hooks/useDismissablePopover';

export type WorkspaceExecutionMode = 'local' | 'worktree';

export interface WorktreeModePickerProps {
  mode: WorkspaceExecutionMode;
  branchName?: string;
  locked?: boolean;
  defaultOpen?: boolean;
  onChangeMode: (mode: WorkspaceExecutionMode) => void;
}

const MODE_LABELS: Record<WorkspaceExecutionMode, string> = {
  local: 'Local',
  worktree: 'New Worktree',
};

export function WorktreeModePicker({
  mode,
  branchName,
  locked = false,
  defaultOpen = false,
  onChangeMode,
}: WorktreeModePickerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useDismissablePopover(open, rootRef, () => setOpen(false));

  return (
    <div ref={rootRef} className="mg-worktree-drawer">
      <div className="mg-worktree-anchor">
        <button
          type="button"
          className="mg-worktree-trigger"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Execution target: ${MODE_LABELS[mode]}`}
          disabled={locked}
          onClick={() => setOpen((prev) => !prev)}
        >
          {mode === 'local' ? (
            <Laptop size={13} aria-hidden="true" />
          ) : (
            <GitBranch size={13} aria-hidden="true" />
          )}
          <span>{MODE_LABELS[mode]}</span>
          {open ? (
            <ChevronUp size={12} aria-hidden="true" />
          ) : (
            <ChevronDown size={12} aria-hidden="true" />
          )}
        </button>

        {open && (
          <div className="mg-worktree-popover" role="menu" aria-label="Execution target">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={mode === 'local'}
              className={`mg-worktree-option ${mode === 'local' ? 'mg-worktree-option--active' : ''}`}
              onClick={() => {
                onChangeMode('local');
                setOpen(false);
              }}
            >
              <Laptop size={14} aria-hidden="true" />
              <span className="mg-worktree-option-label">Local</span>
              {mode === 'local' && <Check size={13} aria-hidden="true" />}
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={mode === 'worktree'}
              className={`mg-worktree-option ${mode === 'worktree' ? 'mg-worktree-option--active' : ''}`}
              onClick={() => {
                onChangeMode('worktree');
                setOpen(false);
              }}
            >
              <GitBranch size={14} aria-hidden="true" />
              <span className="mg-worktree-option-label">New Worktree</span>
              {mode === 'worktree' && <Check size={13} aria-hidden="true" />}
            </button>
          </div>
        )}
      </div>

      {branchName && (
        <span className="mg-worktree-branch" title={`Git branch: ${branchName}`}>
          <GitBranch size={12} aria-hidden="true" />
          <span>{branchName}</span>
        </span>
      )}
    </div>
  );
}
