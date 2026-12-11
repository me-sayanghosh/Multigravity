import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Message } from '@multigravity/shared';
import { MessageStream, splitCodeBlocks } from './MessageStream';

describe('MessageStream (FR6)', () => {
  it('splits fenced code blocks safely without raw HTML injection', () => {
    const segs = splitCodeBlocks('Here is code:\n```ts\nconst a = 1;\n```\nDone.');
    expect(segs).toHaveLength(3);
    expect(segs[1]).toEqual({ kind: 'code', lang: 'ts', body: 'const a = 1;\n' });
  });

  it('renders collapsible tool calls and code blocks without log filter clutter', () => {
    const msgs: Message[] = [
      {
        id: 'm1',
        taskId: 't1',
        role: 'assistant',
        content: 'Updated:\n```ts\nexport const ok = true;\n```',
        timestamp: 1,
      },
      {
        id: 'm2',
        taskId: 't1',
        role: 'tool',
        content: 'npm test\nAll passed',
        timestamp: 2,
      },
    ];

    const html = renderToStaticMarkup(<MessageStream accountLabel="Work Pro" messages={msgs} />);
    expect(html).not.toContain('Filter logs...');
    expect(html).not.toContain('mg-stream-toolbar');
    expect(html).toContain('<details');
    expect(html).toContain('npm test');
    expect(html).toContain('export const ok = true;');
    expect(html).toContain('Copy');
  });

  it('renders Markdown headings, lists, bold, inline code, and file link pills instead of raw syntax', () => {
    const msgs: Message[] = [
      {
        id: 'm-md',
        taskId: 't1',
        role: 'assistant',
        content:
          '### Summary\n\n1. **First item** in [package.json](file:///Users/test/repo/package.json)\n2. Run `npm test`\n',
        timestamp: 3,
      },
    ];

    const html = renderToStaticMarkup(<MessageStream accountLabel="Work Pro" messages={msgs} />);
    expect(html).toContain('<h4');
    expect(html).toContain('<ol');
    expect(html).toContain('<strong>First item</strong>');
    expect(html).toContain('mg-file-pill');
    expect(html).toContain('JSON');
    expect(html).toContain('package.json');
    expect(html).toContain('<code class="mg-inline-code">npm test</code>');
    // Raw markdown delimiters should not appear literally
    expect(html).not.toContain('**First item**');
    expect(html).not.toContain('](file://');
  });

  it('renders Markdown tables, horizontal rules, and inline ChangeSet diff summary card', () => {
    const msgs: Message[] = [
      {
        id: 'm-tbl',
        taskId: 't1',
        role: 'assistant',
        content: '| File | Role |\n| --- | --- |\n| `App.tsx` | Shell |\n\n---\nDone.',
        timestamp: 5,
      },
    ];

    const html = renderToStaticMarkup(
      <MessageStream
        accountLabel="Work Pro"
        messages={msgs}
        changeSet={{
          id: 'cs-1',
          taskId: 't1',
          diff: '',
          files: [
            { path: 'apps/desktop/src/App.tsx', status: 'modified', additions: 12, deletions: 3 },
            {
              path: 'apps/desktop/src/styles/app.css',
              status: 'modified',
              additions: 40,
              deletions: 5,
            },
          ],
          reviewState: 'pending',
          reviewComment: null,
          createdAt: 1,
          updatedAt: 2,
        }}
        onReviewDiff={() => {}}
      />
    );

    expect(html).toContain('<table class="mg-md-table">');
    expect(html).toContain('<hr class="mg-md-hr"/>');
    expect(html).toContain('2 files changed');
    expect(html).toContain('+52');
    expect(html).toContain('-8');
    expect(html).toContain('App.tsx');
    expect(html).toContain('Review');
  });

  it('renders nested sub-bullets inside ordered lists', () => {
    const html = renderToStaticMarkup(
      <MessageStream
        accountLabel="Work Pro"
        messages={[
          {
            id: 'm-nest',
            taskId: 't1',
            role: 'assistant',
            content: '1. **Top point**\n  - Nested child detail\n  - Second detail',
            timestamp: 10,
          },
        ]}
      />
    );
    expect(html).toContain('<ol class="mg-md-list">');
    expect(html).toContain('<ul class="mg-md-list mg-md-sublist">');
    expect(html).toContain('Nested child detail');
  });

  it('renders user attachment pills when message metadata includes attachments', () => {
    const html = renderToStaticMarkup(
      <MessageStream
        accountLabel="Work Pro"
        messages={[
          {
            id: 'm-user-att',
            taskId: 't1',
            role: 'user',
            content: 'Inspect these screenshots',
            metadata: {
              attachments: [
                {
                  id: 'att-1',
                  name: 'screen.png',
                  size: 1024,
                  kind: 'image',
                },
              ],
            },
            timestamp: 11,
          },
        ]}
      />
    );
    expect(html).toContain('Message attachments');
    expect(html).toContain('screen.png');
    expect(html).toContain('Inspect these screenshots');
  });

  it('renders inline image thumbnails when attachment includes base64 preview data', () => {
    const html = renderToStaticMarkup(
      <MessageStream
        accountLabel="Work Pro"
        messages={[
          {
            id: 'm-user-img',
            taskId: 't1',
            role: 'user',
            content: 'Check this bug',
            metadata: {
              attachments: [
                {
                  id: 'att-img',
                  name: 'bug.png',
                  mimeType: 'image/png',
                  size: 120,
                  kind: 'image',
                  dataBase64: 'iVBORw0KGgo=',
                },
              ],
            },
            timestamp: 12,
          },
        ]}
      />
    );
    expect(html).toContain('mg-msg-image-thumb');
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
  });
});
