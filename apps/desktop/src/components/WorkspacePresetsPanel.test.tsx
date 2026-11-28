import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkspacePresetsPanel } from './WorkspacePresetsPanel';

describe('WorkspacePresetsPanel (Step 111)', () => {
  it('renders saved presets with slot counts and 1-click launch control', () => {
    const html = renderToStaticMarkup(
      <WorkspacePresetsPanel
        presets={[
          {
            id: 'p1',
            name: 'Open my 4 workspaces',
            slots: [
              { accountId: 'a1', model: 'gemini-4-hydrogen', effort: 'high', folders: [] },
              { accountId: 'a2', model: 'gemini-4-hydrogen', effort: 'medium', folders: [] },
            ],
            createdAt: 1,
            updatedAt: 2,
          },
        ]}
        canSaveCurrent
        onSavePreset={() => {}}
        onLaunchPreset={() => {}}
        onDeletePreset={() => {}}
      />
    );

    expect(html).toContain('Saved Workspace Presets (1)');
    expect(html).toContain('Open my 4 workspaces');
    expect(html).toContain('2 workspace slots');
    expect(html).toContain('Launch Preset');
    expect(html).toContain('Save Layout');
  });
});
