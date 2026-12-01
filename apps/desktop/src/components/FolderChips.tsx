import { useState } from 'react';
import {
  AlertTriangle,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Lock,
  Paperclip,
  Pencil,
  X,
} from 'lucide-react';
import type { FolderScanResult, PromptAttachment, WorkspaceRootMode } from '@multigravity/shared';

export interface DraftFolderAttachment {
  folderPath: string;
  mode: WorkspaceRootMode;
  ignorePatterns: string[];
  scan?: FolderScanResult;
}

interface FolderChipsProps {
  folders: DraftFolderAttachment[];
  attachments?: PromptAttachment[];
  locked?: boolean;
  onAddFolders: () => Promise<void> | void;
  onAddFiles?: () => Promise<void> | void;
  onToggleMode: (folderPath: string) => void;
  onUpdateIgnorePatterns: (folderPath: string, patterns: string[]) => void;
  onRemoveFolder: (folderPath: string) => void;
  onRemoveAttachment?: (attachmentId: string) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FolderChips({
  folders,
  attachments = [],
  locked = false,
  onAddFolders,
  onAddFiles,
  onToggleMode,
  onUpdateIgnorePatterns,
  onRemoveFolder,
  onRemoveAttachment,
}: FolderChipsProps) {
  const [editingIgnoreFor, setEditingIgnoreFor] = useState<string | null>(null);
  const [ignoreDraft, setIgnoreDraft] = useState('');
  const [dismissedWarningsKey, setDismissedWarningsKey] = useState<string | null>(null);

  const largeFolders = folders.filter((f) => f.scan?.exceedsWarningThreshold);
  const warningSignature = largeFolders.map((f) => f.folderPath).join('|');
  const showLargeWarning = largeFolders.length > 0 && dismissedWarningsKey !== warningSignature;

  return (
    <div className="mg-folder-section" aria-label="Attached workspace folders">
      <div className="mg-folder-row">
        {folders.length > 0 && (
          <div className="mg-folder-chips">
            {folders.map((folder) => {
              const baseName =
                folder.folderPath.split(/[\\/]/).filter(Boolean).pop() ?? folder.folderPath;
              const isEditable = folder.mode === 'editable';
              return (
                <div key={folder.folderPath} className="mg-folder-chip" title={folder.folderPath}>
                  <span className="mg-folder-name">{baseName}</span>
                  <span className="mg-chip-sep" aria-hidden="true" />
                  <button
                    type="button"
                    className="mg-chip-btn"
                    disabled={locked}
                    aria-label={`Toggle mode for ${baseName}, currently ${folder.mode}`}
                    onClick={() => onToggleMode(folder.folderPath)}
                  >
                    {isEditable ? (
                      <Pencil size={11} aria-hidden="true" />
                    ) : (
                      <Lock size={11} aria-hidden="true" />
                    )}
                    <span>{isEditable ? 'Editable' : 'Read-only'}</span>
                  </button>
                  {folder.scan && (
                    <span className="mg-chip-meta">
                      {folder.scan.fileCount} files · {formatSize(folder.scan.totalBytes)}
                    </span>
                  )}
                  <button
                    type="button"
                    className="mg-chip-btn"
                    aria-label={`Edit ignore patterns for ${baseName}`}
                    onClick={() => {
                      if (editingIgnoreFor === folder.folderPath) {
                        setEditingIgnoreFor(null);
                      } else {
                        setEditingIgnoreFor(folder.folderPath);
                        setIgnoreDraft(folder.ignorePatterns.join(', '));
                      }
                    }}
                  >
                    Ignore ({folder.ignorePatterns.length})
                  </button>
                  {!locked && (
                    <button
                      type="button"
                      className="mg-chip-remove"
                      aria-label={`Remove ${baseName}`}
                      onClick={() => onRemoveFolder(folder.folderPath)}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mg-folder-chips">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="mg-folder-chip mg-file-attachment-chip"
                title={att.filePath ?? att.name}
              >
                {att.kind === 'image' ? (
                  <ImageIcon size={11} aria-hidden="true" />
                ) : (
                  <FileText size={11} aria-hidden="true" />
                )}
                <span className="mg-folder-name">{att.name}</span>
                <span className="mg-chip-meta">{formatSize(att.size)}</span>
                {onRemoveAttachment && (
                  <button
                    type="button"
                    className="mg-chip-remove"
                    aria-label={`Remove attachment ${att.name}`}
                    onClick={() => onRemoveAttachment(att.id)}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          className="mg-btn mg-btn--ghost mg-attach-btn"
          disabled={locked}
          onClick={() => void onAddFolders()}
        >
          <FolderPlus size={12} aria-hidden="true" />
          <span>Attach Folders</span>
        </button>

        {onAddFiles && (
          <button
            type="button"
            className="mg-btn mg-btn--ghost mg-attach-btn"
            aria-label="Attach Files"
            onClick={() => void onAddFiles()}
          >
            <Paperclip size={12} aria-hidden="true" />
            <span>Attach Files</span>
          </button>
        )}
      </div>

      {editingIgnoreFor && (
        <div className="mg-ignore-editor">
          <label htmlFor="mg-folder-ignore-input" style={{ fontSize: 12, fontWeight: 600 }}>
            Per-task ignore patterns (comma-separated):
          </label>
          <div className="mg-inline-edit">
            <input
              id="mg-folder-ignore-input"
              type="text"
              aria-label="Per-task ignore patterns"
              className="mg-input"
              value={ignoreDraft}
              onChange={(e) => setIgnoreDraft(e.target.value)}
            />
            <button
              type="button"
              className="mg-btn mg-btn--primary"
              onClick={() => {
                const parsed = ignoreDraft
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                onUpdateIgnorePatterns(editingIgnoreFor, parsed);
                setEditingIgnoreFor(null);
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {showLargeWarning && (
        <div className="mg-callout mg-callout--warning" role="alert">
          <div className="mg-callout-title" style={{ justifyContent: 'space-between' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} aria-hidden="true" />
              <strong>Large folder warning</strong>
            </span>
            <button
              type="button"
              className="mg-chip-remove"
              aria-label="Dismiss large folder warning"
              onClick={() => setDismissedWarningsKey(warningSignature)}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
          <ul style={{ margin: '6px 0 0 18px', padding: 0, fontSize: 12 }}>
            {largeFolders.map((f) => (
              <li key={f.folderPath}>
                <code>{f.folderPath}</code>: {f.scan?.warningReason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
