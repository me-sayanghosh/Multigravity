import { describe, expect, it } from 'vitest';
import {
  createTextSnippetAttachment,
  extractClipboardFiles,
  extractDroppedFolderPaths,
  getAttachmentPreviewDataUrl,
  inferAttachmentKind,
  inferMimeType,
  mergeUniqueAttachments,
} from './composerAttachments';

describe('composerAttachments helper', () => {
  it('infers attachment kinds and mime types across screenshots, code, and binaries', () => {
    expect(inferAttachmentKind('screenshot.png', 'image/png')).toBe('image');
    expect(inferAttachmentKind('diagram.webp')).toBe('image');
    expect(inferAttachmentKind('report.pdf')).toBe('binary');
    expect(inferAttachmentKind('app.tsx')).toBe('text');

    expect(inferMimeType('shot.jpg', '', 'image')).toBe('image/jpeg');
    expect(inferMimeType('notes.md', '', 'text')).toBe('text/markdown');
    expect(inferMimeType('spec.pdf', '', 'binary')).toBe('application/pdf');
  });

  it('builds image preview data URLs and text snippet attachments', () => {
    const imgUrl = getAttachmentPreviewDataUrl({
      id: '1',
      name: 'shot.png',
      mimeType: 'image/png',
      size: 12,
      kind: 'image',
      dataBase64: 'AAAA',
    });
    expect(imgUrl).toBe('data:image/png;base64,AAAA');
    expect(
      getAttachmentPreviewDataUrl({
        id: '2',
        name: 'log.txt',
        size: 10,
        kind: 'text',
      })
    ).toBeNull();

    const snippet = createTextSnippetAttachment('line1\nline2', 'stacktrace.txt');
    expect(snippet.kind).toBe('text');
    expect(snippet.name).toBe('stacktrace.txt');
    expect(snippet.textContent).toBe('line1\nline2');
    expect(snippet.size).toBe(11);
  });

  it('deduplicates attachments by path or metadata signature', () => {
    const first = [
      { id: '1', name: 'a.ts', filePath: '/repo/a.ts', size: 100, kind: 'text' as const },
      { id: '2', name: 'shot.png', size: 50, kind: 'image' as const, dataBase64: 'XYZ' },
    ];
    const incoming = [
      { id: '3', name: 'a.ts', filePath: '/repo/a.ts', size: 100, kind: 'text' as const },
      { id: '4', name: 'shot.png', size: 50, kind: 'image' as const, dataBase64: 'XYZ' },
      { id: '5', name: 'b.ts', filePath: '/repo/b.ts', size: 80, kind: 'text' as const },
    ];
    const merged = mergeUniqueAttachments(first, incoming);
    expect(merged.map((m) => m.name)).toEqual(['a.ts', 'shot.png', 'b.ts']);
  });

  it('separates dropped directories from dropped files and extracts clipboard items', () => {
    const dirFile = { name: 'repo' } as File;
    const regularFile = { name: 'index.ts' } as File;
    const fakeTransfer = {
      files: [dirFile, regularFile],
      items: [
        { webkitGetAsEntry: () => ({ isDirectory: true }) },
        { webkitGetAsEntry: () => ({ isDirectory: false }) },
      ],
    } as unknown as DataTransfer;

    const dropped = extractDroppedFolderPaths(fakeTransfer, (f) =>
      f === dirFile ? '/tmp/repo' : '/tmp/repo/index.ts'
    );
    expect(dropped.folderPaths).toEqual(['/tmp/repo']);
    expect(dropped.files).toEqual([regularFile]);

    const fakeClip = {
      files: [],
      items: [{ kind: 'file', getAsFile: () => regularFile }],
    } as unknown as DataTransfer;
    expect(extractClipboardFiles(fakeClip)).toEqual([regularFile]);
  });
});
