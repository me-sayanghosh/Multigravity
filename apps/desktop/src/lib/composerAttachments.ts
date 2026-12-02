import type { AttachmentKind, PromptAttachment } from '@multigravity/shared';

export const MAX_IMAGE_PREVIEW_BYTES = 5 * 1024 * 1024;
export const MAX_TEXT_INLINE_BYTES = 256 * 1024;

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|bmp)$/i;
const BINARY_EXT_RE = /\.(pdf|zip|gz|tar|tgz|dmg|exe|bin|woff2?|mp3|mp4|mov|webm)$/i;

export function inferAttachmentKind(name: string, mimeType = ''): AttachmentKind {
  if (mimeType.startsWith('image/') || IMAGE_EXT_RE.test(name)) {
    return 'image';
  }
  if (BINARY_EXT_RE.test(name)) {
    return 'binary';
  }
  return 'text';
}

export function inferMimeType(name: string, mimeType: string, kind: AttachmentKind): string {
  if (mimeType) return mimeType;
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return kind === 'image' ? 'image/png' : 'text/plain';
}

export function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read attachment data'));
    reader.readAsDataURL(blob);
  });
}

export async function filesToPromptAttachments(
  files: readonly File[],
  getPathForFile?: (file: unknown) => string
): Promise<PromptAttachment[]> {
  const results: PromptAttachment[] = [];
  for (const file of files) {
    const resolvedPath = getPathForFile?.(file) || undefined;
    const rawName =
      file.name || (file.type.startsWith('image/') ? 'screenshot.png' : 'attachment.txt');
    const kind = inferAttachmentKind(rawName, file.type);
    const mimeType = inferMimeType(rawName, file.type, kind);
    let dataBase64: string | undefined;
    let textContent: string | undefined;

    if (kind === 'image' && file.size <= MAX_IMAGE_PREVIEW_BYTES) {
      try {
        dataBase64 = await readBlobAsBase64(file);
      } catch {
        // Fallback to path-only reference when browser File cannot be read
      }
    } else if (!resolvedPath && kind === 'text' && file.size <= MAX_TEXT_INLINE_BYTES) {
      try {
        textContent = await file.text();
      } catch {
        // Fallback to metadata-only reference
      }
    }

    results.push({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: rawName,
      filePath: resolvedPath,
      mimeType,
      size: file.size,
      kind,
      dataBase64,
      textContent,
    });
  }
  return results;
}

export function extractDroppedFolderPaths(
  dataTransfer: DataTransfer | null | undefined,
  getPathForFile?: (file: unknown) => string
): { folderPaths: string[]; files: File[] } {
  if (!dataTransfer) return { folderPaths: [], files: [] };

  const folderPaths: string[] = [];
  const files: File[] = [];
  const items = Array.from(dataTransfer.items ?? []);
  const rawFiles = Array.from(dataTransfer.files ?? []);

  if (items.length > 0 && items.length === rawFiles.length) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const file = rawFiles[i]!;
      const entry =
        typeof (
          item as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory?: boolean } | null }
        ).webkitGetAsEntry === 'function'
          ? (
              item as DataTransferItem & {
                webkitGetAsEntry?: () => { isDirectory?: boolean } | null;
              }
            ).webkitGetAsEntry?.()
          : null;
      const resolvedPath = getPathForFile?.(file) || '';
      if (entry?.isDirectory && resolvedPath) {
        folderPaths.push(resolvedPath);
      } else {
        files.push(file);
      }
    }
    return { folderPaths, files };
  }

  return { folderPaths, files: rawFiles };
}

export function extractClipboardFiles(clipboardData: DataTransfer | null | undefined): File[] {
  if (!clipboardData) return [];
  const files = Array.from(clipboardData.files ?? []);
  if (files.length > 0) return files;

  const itemFiles: File[] = [];
  for (const item of Array.from(clipboardData.items ?? [])) {
    if (item.kind === 'file') {
      const f = item.getAsFile();
      if (f) itemFiles.push(f);
    }
  }
  return itemFiles;
}

export function getAttachmentPreviewDataUrl(att: PromptAttachment): string | null {
  if (att.kind !== 'image' || !att.dataBase64) return null;
  const mime = att.mimeType || 'image/png';
  return `data:${mime};base64,${att.dataBase64}`;
}

export function createTextSnippetAttachment(
  text: string,
  label = 'pasted-snippet.txt'
): PromptAttachment {
  const bytes = new TextEncoder().encode(text).byteLength;
  return {
    id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: label,
    mimeType: 'text/plain',
    size: bytes,
    kind: 'text',
    textContent: text,
  };
}

export function mergeUniqueAttachments(
  existing: readonly PromptAttachment[],
  incoming: readonly PromptAttachment[]
): PromptAttachment[] {
  const seen = new Set(
    existing.map((a) =>
      a.filePath
        ? `path:${a.filePath}`
        : `meta:${a.name}:${a.size}:${a.kind}:${a.dataBase64?.slice(0, 24) ?? ''}`
    )
  );
  const next = [...existing];
  for (const item of incoming) {
    const key = item.filePath
      ? `path:${item.filePath}`
      : `meta:${item.name}:${item.size}:${item.kind}:${item.dataBase64?.slice(0, 24) ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      next.push(item);
    }
  }
  return next;
}
