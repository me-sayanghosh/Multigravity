import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_STATUSES, ACCOUNT_STATUS_META } from '@multigravity/shared';
import { AppShell } from './AppShell';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge and AppShell', () => {
  it('renders every status with icon + explicit text label (never color alone)', () => {
    for (const status of ACCOUNT_STATUSES) {
      const html = renderToStaticMarkup(<StatusBadge status={status} />);
      expect(html).toContain(ACCOUNT_STATUS_META[status].label);
      expect(html).toContain('<svg');
      expect(html).toContain(`data-status="${status}"`);
    }
  });

  it('renders rail and main workspace landmarks inside AppShell', () => {
    const html = renderToStaticMarkup(
      <AppShell railContent={<div>Accounts</div>} topbarContent={<div>Header</div>}>
        <div>Workspace</div>
      </AppShell>
    );
    expect(html).toContain('aria-label="Account rail"');
    expect(html).toContain('Accounts');
    expect(html).toContain('Header');
    expect(html).toContain('Workspace');
  });
});
