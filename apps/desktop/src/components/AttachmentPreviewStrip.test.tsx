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
});
