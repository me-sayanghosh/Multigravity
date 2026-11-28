import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '@multigravity/shared';
import { DiffReview, parsePatchToSideBySide } from './DiffReview';

describe('DiffReview (FR8)', () => {
  it('parses unified patch into side-by-side before/after rows', () => {
    const patch = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1,2 +1,2 @@',
      '-const x = 1;',
      '+const x = 2;',
      ' export { x };',
    ].join('\n');

    const rows = parsePatchToSideBySide(patch);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      leftNum: 1,
      leftText: 'const x = 1;',
      leftType: 'del',
      rightNum: 1,
      rightText: 'const x = 2;',
      rightType: 'add',
    });
    expect(rows[1]).toMatchObject({ leftType: 'context', rightType: 'context' });
  });

  it('renders file list, side-by-side diff, and approve/reject/request-changes controls', () => {
    const changeSet: ChangeSet = {
      id: 'cs-1',
      taskId: 't-1',
      files: [{ path: 'src/app.ts', status: 'modified', additions: 1, deletions: 1 }],
      diff: [
        'diff --git a/src/app.ts b/src/app.ts',
        '--- a/src/app.ts',
        '+++ b/src/app.ts',
        '@@ -1 +1 @@',
        '-const oldVal = 1;',
        '+const newVal = 2;',
      ].join('\n'),
      reviewState: 'pending',
      reviewComment: null,
      createdAt: 1,
      updatedAt: 1,
    };

    const html = renderToStaticMarkup(
      <DiffReview
        taskTitle="Refactor app"
        changeSet={changeSet}
        onBack={() => {}}
        onRefresh={() => {}}
        onReview={() => {}}
      />
    );

    expect(html).toContain('src/app.ts');
    expect(html).toContain('const oldVal = 1;');
    expect(html).toContain('const newVal = 2;');
    expect(html).toContain('Approve &amp; Apply');
    expect(html).toContain('Request Changes');
    expect(html).toContain('Reject');
  });
});
