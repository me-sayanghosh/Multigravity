import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ComposerPlusMenu } from './ComposerPlusMenu';

describe('ComposerPlusMenu', () => {
  it('renders the Antigravity + trigger button with accessible menu attributes', () => {
    const html = renderToStaticMarkup(
      <ComposerPlusMenu
        queuedCount={2}
        onPickFiles={() => {}}
        onPickFolders={() => {}}
        onInsertMention={() => {}}
        onInsertSlash={() => {}}
        onToggleQueue={() => {}}
      />
    );
    expect(html).toContain('aria-label="Add attachments or context"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
  });
});
