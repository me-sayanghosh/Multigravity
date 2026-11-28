import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkspaceTrustDialog } from './WorkspaceTrustDialog';

describe('WorkspaceTrustDialog (Step 072)', () => {
  it('renders nothing when no pending untrusted folders exist', () => {
    const html = renderToStaticMarkup(
      <WorkspaceTrustDialog candidates={[]} onConfirm={() => {}} onCancel={() => {}} />
    );
    expect(html).toBe('');
  });

  it('renders trust confirmation dialog with folder metadata and read-only fallback', () => {
    const html = renderToStaticMarkup(
      <WorkspaceTrustDialog
        candidates={[
          {
            folderPath: '/Users/dev/project-alpha',
            scan: {
              folderPath: '/Users/dev/project-alpha',
              fileCount: 42,
              totalBytes: 128000,
              truncated: false,
              exceedsWarningThreshold: false,
            },
          },
        ]}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('Trust Workspace Folder?');
    expect(html).toContain('/Users/dev/project-alpha');
    expect(html).toContain('42 files');
    expect(html).toContain('Attach Read-Only');
    expect(html).toContain('Trust &amp; Attach');
  });
});
