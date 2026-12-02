import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LocalPermissionsPicker } from './LocalPermissionsPicker';

describe('LocalPermissionsPicker', () => {
  it('renders trigger pill and all 4 Antigravity permission modes when open', () => {
    const html = renderToStaticMarkup(
      <LocalPermissionsPicker mode="turbo" defaultOpen onChange={() => {}} />
    );

    expect(html).toContain('Local permissions: Turbo');
    expect(html).toContain('Local Permissions');
    expect(html).toContain('Request Review');
    expect(html).toContain('Every command requires approval.');
    expect(html).toContain('Default');
    expect(html).toContain('Ask before sensitive operations.');
    expect(html).toContain('Auto');
    expect(html).toContain('Automatically decide if commands run.');
    expect(html).toContain('Turbo');
    expect(html).toContain('Run all commands without restrictions.');
    expect(html).toContain('aria-checked="true"');
  });
});
