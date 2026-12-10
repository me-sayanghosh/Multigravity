import { useRef, useState } from 'react';
import { ChevronDown, Folder, FolderPlus, UserPlus } from 'lucide-react';
import { getFolderDisplayName, type Account } from '@multigravity/shared';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import type { DraftFolderAttachment } from './AttachmentPreviewStrip';

export interface AntigravityWelcomeStageProps {
  account: Account | null;
  draftFolders?: DraftFolderAttachment[];
  onPickFolders?: () => Promise<void> | void;
  onAddAccount?: () => void;
}

export function AntigravityWelcomeStage({
  account,
  draftFolders = [],
  onPickFolders,
  onAddAccount,
}: AntigravityWelcomeStageProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useDismissablePopover(menuOpen, rootRef, () => setMenuOpen(false));

  const primaryFolder = draftFolders[0]?.folderPath ?? null;
  const folderLabel = primaryFolder ? getFolderDisplayName(primaryFolder) : 'new-project';

  return (
    <div className="mg-ag-stage-header">
      <div className="mg-ag-stage-aura" aria-hidden="true" />
      <div className="mg-ag-stage-top-row">
        <div ref={rootRef} className="mg-ag-project-picker">
          <button
            type="button"
            className="mg-ag-project-btn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`Project folder: ${folderLabel}`}
            onClick={() => {
              if (onPickFolders && draftFolders.length === 0) {
                void onPickFolders();
              } else {
                setMenuOpen((prev) => !prev);
              }
            }}
          >
            <Folder size={15} aria-hidden="true" />
            <span>{folderLabel}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>

          {menuOpen && (
            <div className="mg-ag-project-menu" role="menu" aria-label="Workspace folders">
              {draftFolders.map((f) => (
                <div key={f.folderPath} className="mg-ag-project-menu-item" role="menuitem">
                  <Folder size={13} aria-hidden="true" />
                  <span className="mg-ag-project-menu-name">
                    {getFolderDisplayName(f.folderPath)}
                  </span>
                  <span className="mg-ag-project-menu-mode">{f.mode}</span>
                </div>
              ))}
              {onPickFolders && (
                <button
                  type="button"
                  role="menuitem"
                  className="mg-ag-project-menu-add"
                  onClick={() => {
                    setMenuOpen(false);
                    void onPickFolders();
                  }}
                >
                  <FolderPlus size={13} aria-hidden="true" />
                  <span>Open folder…</span>
                </button>
              )}
            </div>
          )}
        </div>

        {account ? (
          <span className="mg-ag-account-pill" title={`Active account: ${account.label}`}>
            <span className="mg-ag-account-dot" aria-hidden="true" />
            <span>{account.label}</span>
          </span>
        ) : (
          onAddAccount && (
            <button
              type="button"
              className="mg-ag-signin-pill"
              onClick={onAddAccount}
            >
              <UserPlus size={13} aria-hidden="true" />
              <span>Add Google AI Pro Account</span>
            </button>
          )
        )}
      </div>
    </div>
  );
}
