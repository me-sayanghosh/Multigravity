import { useEffect, useState } from 'react';
import { AlertTriangle, FileText, Folder, Image as ImageIcon, Lock, Pencil, X } from 'lucide-react';
import type { FolderScanResult, PromptAttachment, WorkspaceRootMode } from '@multigravity/shared';
import { getAttachmentPreviewDataUrl } from '../lib/composerAttachments';

export interface DraftFolderAttachment {
  folderPath: string;
  mode: WorkspaceRootMode;
  ignorePatterns: string[];
  scan?: FolderScanResult;
}

interface AttachmentPreviewStripProps {
  folders: DraftFolderAttachment[];
  attachments: PromptAttachment[];
  locked?: boolean;
  onToggleMode: (folderPath: string) => void;
  onUpdateIgnorePatterns: (folderPath: string, patterns: string[]) => void;
  onRemoveFolder: (folderPath: string) => void;
  onRemoveAttachment: (attachmentId: string) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentPreviewStrip({
  folders,
  attachments,
  locked = false,
  onToggleMode,
  onUpdateIgnorePatterns,
  onRemoveFolder,
  onRemoveAttachment,
}: AttachmentPreviewStripProps) {
  const [editingIgnoreFor, setEditingIgnoreFor] = useState<string | null>(null);
  const [ignoreDraft, setIgnoreDraft] = useState('');
  const [dismissedWarningsKey, setDismissedWarningsKey] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<PromptAttachment | null>(null);

  useEffect(() => {
    if (!previewAttachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewAttachment]);

  const largeFolders = folders.filter((f) => f.scan?.exceedsWarningThreshold);
  const warningSignature = largeFolders.map((f) => f.folderPath).join('|');
  const showLargeWarning = largeFolders.length > 0 && dismissedWarningsKey !== warningSignature;

  if (folders.length === 0 && attachments.length === 0) {
    return null;
  }

  const imageThumbs = attachments.filter((a) => getAttachmentPreviewDataUrl(a) !== null);
  const fileChips = attachments.filter((a) => getAttachmentPreviewDataUrl(a) === null);

  return (
    <div className="mg-composer-attachments" aria-label="Attached workspace folders and files">
      {imageThumbs.length > 0 && (
        <div className="mg-thumb-strip" role="list" aria-label="Image and screenshot previews">
          {imageThumbs.map((att) => {
            const previewUrl = getAttachmentPreviewDataUrl(att)!;
            return (
              <div
                key={att.id}
                role="listitem"
                className="mg-thumb-card mg-file-attachment-chip"
                title={att.filePath ?? att.name}
              >
                <button
                  type="button"
                  className="mg-thumb-preview-btn"
                  aria-label={`Preview ${att.name}`}
                  onClick={() => setPreviewAttachment(att)}
                >
                  <img src={previewUrl} alt={att.name} className="mg-thumb-img" />
                </button>
                <button
                  type="button"
                  className="mg-thumb-remove"
                  aria-label={`Remove attachment ${att.name}`}
                  onClick={() => onRemoveAttachment(att.id)}
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {(fileChips.length > 0 || folders.length > 0) && (
        <div className="mg-folder-chips">
          {fileChips.map((att) => (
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
              <button
                type="button"
                className="mg-chip-remove"
                aria-label={`Remove attachment ${att.name}`}
                onClick={() => onRemoveAttachment(att.id)}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </div>
          ))}

          {folders.map((folder) => {
            const baseName =
              folder.folderPath.split(/[\\/]/).filter(Boolean).pop() ?? folder.folderPath;
            const isEditable = folder.mode === 'editable';
            return (
              <div key={folder.folderPath} className="mg-folder-chip" title={folder.folderPath}>
                <Folder size={11} aria-hidden="true" />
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

      {editingIgnoreFor && (
        <div className="mg-ignore-editor">
          <label className="mg-field-label" htmlFor="mg-strip-ignore-input">
            Ignore patterns (comma-separated)
          </label>
          <div className="mg-inline-edit">
            <input
              id="mg-strip-ignore-input"
              className="mg-input"
              value={ignoreDraft}
              onChange={(e) => setIgnoreDraft(e.target.value)}
            />
            <button
              type="button"
              className="mg-btn mg-btn--primary"
              onClick={() => {
                const patterns = ignoreDraft
                  .split(',')
                  .map((p) => p.trim())
                  .filter(Boolean);
                onUpdateIgnorePatterns(editingIgnoreFor, patterns);
                setEditingIgnoreFor(null);
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {showLargeWarning && (
        <div className="mg-callout mg-callout--warning" role="status">
          <AlertTriangle size={14} aria-hidden="true" />
          <div style={{ flex: 1 }}>
            <strong>Large workspace detected:</strong>{' '}
            {largeFolders.map((f) => f.scan?.warningReason).join('; ')}
          </div>
          <button
            type="button"
            className="mg-btn"
            aria-label="Dismiss large workspace warning"
            onClick={() => setDismissedWarningsKey(warningSignature)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mg-composer-divider" aria-hidden="true" />

      {previewAttachment && getAttachmentPreviewDataUrl(previewAttachment) && (
        <div
          className="mg-modal-backdrop"
          role="presentation"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="mg-modal mg-lightbox-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Preview ${previewAttachment.name}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mg-modal-header">
              <strong className="mg-modal-title">{previewAttachment.name}</strong>
              <button
                type="button"
                className="mg-btn"
                aria-label="Close image preview"
                onClick={() => setPreviewAttachment(null)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <img
              src={getAttachmentPreviewDataUrl(previewAttachment)!}
              alt={previewAttachment.name}
              className="mg-lightbox-img"
            />
          </div>
        </div>
      )}
    </div>
  );
}
