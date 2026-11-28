import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorkspaceCodeEditor } from './WorkspaceCodeEditor';

describe('WorkspaceCodeEditor (Step 109)', () => {
  it('renders file tree, multi-tab strip, dirty indicator, syntax badge, and read-only lock', () => {
    const html = renderToStaticMarkup(
      <WorkspaceCodeEditor
        taskTitle="Edit API"
        files={[
          {
            id: '/wt/src/server.ts',
            rootFolderPath: '/wt',
            relativePath: 'src/server.ts',
            readOnly: false,
          },
          {
            id: '/ref/README.md',
            rootFolderPath: '/ref',
            relativePath: 'README.md',
            readOnly: true,
          },
        ]}
        tabs={[
          {
            fileId: '/wt/src/server.ts',
            rootFolderPath: '/wt',
            relativePath: 'src/server.ts',
            content: 'export const port = 8080;',
            savedContent: 'export const port = 3000;',
            readOnly: false,
          },
          {
            fileId: '/ref/README.md',
            rootFolderPath: '/ref',
            relativePath: 'README.md',
            content: '# Docs',
            savedContent: '# Docs',
            readOnly: true,
          },
        ]}
        activeFileId="/wt/src/server.ts"
        onBack={() => {}}
        onSelectFile={() => {}}
        onSelectTab={() => {}}
        onCloseTab={() => {}}
        onChangeContent={() => {}}
        onSaveFile={() => {}}
      />
    );

    expect(html).toContain('Code Editor: Edit API');
    expect(html).toContain('src/server.ts *');
    expect(html).toContain('typescript');
    expect(html).toContain('export const port = 8080;');
    expect(html).toContain('read-only reference');

    const readOnlyHtml = renderToStaticMarkup(
      <WorkspaceCodeEditor
        taskTitle="Inspect Docs"
        files={[
          {
            id: '/ref/README.md',
            rootFolderPath: '/ref',
            relativePath: 'README.md',
            readOnly: true,
          },
        ]}
        tabs={[
          {
            fileId: '/ref/README.md',
            rootFolderPath: '/ref',
            relativePath: 'README.md',
            content: '# Read only docs',
            savedContent: '# Read only docs',
            readOnly: true,
          },
        ]}
        activeFileId="/ref/README.md"
        onBack={() => {}}
        onSelectFile={() => {}}
        onSelectTab={() => {}}
        onCloseTab={() => {}}
        onChangeContent={() => {}}
        onSaveFile={() => {}}
      />
    );
    expect(readOnlyHtml).toContain('Read-Only Folder');
    expect(readOnlyHtml).toContain('markdown');
  });
});
