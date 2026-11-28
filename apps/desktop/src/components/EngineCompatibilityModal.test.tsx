import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EngineCompatibilityModal } from './EngineCompatibilityModal';

describe('EngineCompatibilityModal (Step 060)', () => {
  it('renders nothing when engine is compatible or dismissed', () => {
    const ok = renderToStaticMarkup(
      <EngineCompatibilityModal
        engineHealth={{
          installed: true,
          binaryPath: '/usr/local/bin/agy',
          version: '1.5.19',
          pinnedVersion: '1.5.19',
          supportedRange: '>=1.5.19 <2.0.0',
          compatible: true,
        }}
        dismissed={false}
        onDismiss={() => {}}
        onOpenAccounts={() => {}}
      />
    );
    expect(ok).toBe('');

    const skipped = renderToStaticMarkup(
      <EngineCompatibilityModal
        engineHealth={{
          installed: true,
          binaryPath: '/usr/local/bin/agy',
          version: '2.1.0',
          pinnedVersion: '1.5.19',
          compatible: false,
        }}
        dismissed={true}
        onDismiss={() => {}}
        onOpenAccounts={() => {}}
      />
    );
    expect(skipped).toBe('');
  });

  it('renders an accessible dialog warning when installed version mismatches pinned range', () => {
    const html = renderToStaticMarkup(
      <EngineCompatibilityModal
        engineHealth={{
          installed: true,
          binaryPath: '/Users/test/.local/bin/agy',
          version: '2.0.1',
          pinnedVersion: '1.5.19',
          supportedRange: '>=1.5.19 <2.0.0',
          compatible: false,
          errorMessage: 'Installed agy v2.0.1 is outside supported range (>=1.5.19 <2.0.0).',
        }}
        dismissed={false}
        onDismiss={() => {}}
        onOpenAccounts={() => {}}
      />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Antigravity CLI Version Warning');
    expect(html).toContain('2.0.1');
    expect(html).toContain('&gt;=1.5.19 &lt;2.0.0');
    expect(html).toContain('Continue Anyway');
  });
});
