import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FolderChips } from './FolderChips';

describe('FolderChips (FR7)', () => {
  it('renders editable and read-only folder chips, file stats, and large folder warning', () => {
    const html = renderToStaticMarkup(
      <FolderChips
        folders={[
          {
            folderPath: '/repo/backend',
            mode: 'editable',
            ignorePatterns: ['node_modules', 'dist'],
            scan: {
              folderPath: '/repo/backend',
              fileCount: 42,
              totalBytes: 20480,
              truncated: false,
              exceedsWarningThreshold: false,
            },
          },
          {
            folderPath: '/repo/big-docs',
            mode: 'read_only',
            ignorePatterns: ['build'],
            scan: {
              folderPath: '/repo/big-docs',
              fileCount: 6200,
              totalBytes: 80 * 1024 * 1024,
              truncated: false,
              exceedsWarningThreshold: true,
              warningReason: 'Large folder: 6,200 files (threshold 5,000)',
            },
          },
        ]}
        onAddFolders={() => {}}
        onAddFiles={() => {}}
        onToggleMode={() => {}}
        onUpdateIgnorePatterns={() => {}}
        onRemoveFolder={() => {}}
        onRemoveAttachment={() => {}}
        attachments={[
          {
            id: 'att-img',
            name: 'mockup.png',
            filePath: '/repo/mockup.png',
            mimeType: 'image/png',
            size: 2048,
            kind: 'image',
          },
        ]}
      />
    );

    expect(html).toContain('backend');
    expect(html).toContain('Editable');
    expect(html).toContain('big-docs');
    expect(html).toContain('Read-only');
    expect(html).toContain('42 files');
    expect(html).toContain('Large folder warning');
    expect(html).toContain('Dismiss large folder warning');
    expect(html).toContain('Attach Files');
    expect(html).toContain('mockup.png');
    expect(html).toContain('Remove attachment mockup.png');
  });
});
