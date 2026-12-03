import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AttachmentPreviewStrip } from './AttachmentPreviewStrip';

describe('AttachmentPreviewStrip', () => {
  it('renders nothing when no folders or attachments are present', () => {
    const html = renderToStaticMarkup(
      <AttachmentPreviewStrip
        folders={[]}
        attachments={[]}
        onToggleMode={() => {}}
        onUpdateIgnorePatterns={() => {}}
        onRemoveFolder={() => {}}
        onRemoveAttachment={() => {}}
      />
    );
    expect(html).toBe('');
  });

  it('renders square image thumbnails, file chips, folder chips, and divider', () => {
    const html = renderToStaticMarkup(
      <AttachmentPreviewStrip
        folders={[
          {
            folderPath: '/workspace/app',
            mode: 'editable',
            ignorePatterns: ['node_modules', '.git'],
          },
        ]}
        attachments={[
          {
            id: 'img-1',
            name: 'screenshot.png',
            mimeType: 'image/png',
            size: 2048,
            kind: 'image',
            dataBase64: 'iVBORw0KGgo=',
          },
          {
            id: 'txt-1',
            name: 'error.log',
            mimeType: 'text/plain',
            size: 512,
            kind: 'text',
            textContent: 'TypeError: x',
          },
        ]}
        onToggleMode={() => {}}
        onUpdateIgnorePatterns={() => {}}
        onRemoveFolder={() => {}}
        onRemoveAttachment={() => {}}
      />
    );

    expect(html).toContain('mg-thumb-strip');
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(html).toContain('Remove attachment screenshot.png');
    expect(html).toContain('error.log');
    expect(html).toContain('Editable');
    expect(html).toContain('mg-composer-divider');
  });

  it('renders read-only mode, large workspace warning, and hides remove controls when locked', () => {
    const html = renderToStaticMarkup(
      <AttachmentPreviewStrip
        folders={[
          {
            folderPath: '/workspace/huge-repo',
            mode: 'read_only',
            ignorePatterns: ['node_modules'],
            scan: {
              folderPath: '/workspace/huge-repo',
              fileCount: 25000,
              totalBytes: 500_000_000,
              truncated: false,
              exceedsWarningThreshold: true,
              warningReason: 'Contains over 20,000 files',
            },
          },
        ]}
        attachments={[]}
        locked={true}
        onToggleMode={() => {}}
        onUpdateIgnorePatterns={() => {}}
        onRemoveFolder={() => {}}
        onRemoveAttachment={() => {}}
      />
    );

    expect(html).toContain('huge-repo');
    expect(html).toContain('Read-only');
    expect(html).toContain('Large workspace detected:');
    expect(html).toContain('Contains over 20,000 files');
    expect(html).not.toContain('aria-label="Remove huge-repo"');
  });
});
