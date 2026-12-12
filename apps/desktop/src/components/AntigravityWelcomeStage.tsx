import { useRef, useState } from 'react';
import { Check, ChevronDown, Folder, FolderPlus, User, UserPlus } from 'lucide-react';
import { getFolderDisplayName, type Account } from '@multigravity/shared';
import { StatusBadge } from './StatusBadge';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import type { DraftFolderAttachment } from './AttachmentPreviewStrip';

export interface AntigravityWelcomeStageProps {
  account: Account | null;
  /** All accounts, so a new chat can be started on any of them. */
  accounts?: Account[];
  onSelectAccount?: (accountId: string) => void;
  draftFolders?: DraftFolderAttachment[];
  onPickFolders?: () => Promise<void> | void;
  onAddAccount?: () => void;
}

export function AntigravityWelcomeStage({
  account,
  accounts = [],
  onSelectAccount,
  draftFolders = [],
  onPickFolders,
  onAddAccount,
}: AntigravityWelcomeStageProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useDismissablePopover(menuOpen, rootRef, () => setMenuOpen(false));
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountRootRef = useRef<HTMLDivElement | null>(null);
  useDismissablePopover(accountMenuOpen, accountRootRef, () => setAccountMenuOpen(false));

  const primaryFolder = draftFolders[0]?.folderPath ?? null;
  const folderLabel = primaryFolder ? getFolderDisplayName(primaryFolder) : 'new-project';

  return (
    <div className="mg-ag-stage-header">
      <div className="mg-ag-greeting">
        <svg className="mg-ag-mark" viewBox="0 0 48 48" width="52" height="52" aria-hidden="true">
          <path
            d="M24 6c-1.6 0-2.9.9-3.7 2.3L7.5 33.6c-1.9 3.6.7 7.9 4.8 7.9 1.9 0 3.6-1 4.5-2.7L24 24.7l7.2 14.1c.9 1.7 2.6 2.7 4.5 2.7 4.1 0 6.7-4.3 4.8-7.9L27.7 8.3C26.9 6.9 25.6 6 24 6z"
            fill="currentColor"
          />
        </svg>
        <h1 className="mg-ag-greeting-text">
          {account ? (
            <>Welcome back, {account.label}. Where should we pick up?</>
          ) : (
            <>Welcome to MultiGravity. Where should we start?</>
          )}
        </h1>
      </div>
      <div className="mg-ag-stage-top-row">
        {accounts.length > 1 && account && onSelectAccount && (
          <div ref={accountRootRef} className="mg-ag-project-picker">
            <button
              type="button"
              className="mg-ag-project-btn"
              aria-haspopup="menu"
              aria-expanded={accountMenuOpen}
              aria-label={`Account: ${account.label}`}
              onClick={() => setAccountMenuOpen((prev) => !prev)}
            >
              <User size={15} aria-hidden="true" />
              <span>{account.label}</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
            {accountMenuOpen && (
              <div
                className="mg-ag-project-menu mg-ag-account-menu"
                role="menu"
                aria-label="Accounts"
              >
                {accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={acc.id === account.id}
                    className="mg-ag-project-menu-add"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onSelectAccount(acc.id);
                    }}
                  >
                    {acc.id === account.id ? (
                      <Check size={13} aria-hidden="true" />
                    ) : (
                      <span style={{ width: 13 }} aria-hidden="true" />
                    )}
                    <span className="mg-ag-project-menu-name">{acc.label}</span>
                    <StatusBadge status={acc.status} compact />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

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

        {!account && onAddAccount && (
          <button type="button" className="mg-ag-signin-pill" onClick={onAddAccount}>
            <UserPlus size={13} aria-hidden="true" />
            <span>Add Google AI Pro Account</span>
          </button>
        )}
      </div>
    </div>
  );
}
