import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_META,
  type ApprovalRequestPayload,
  type ChangeSet,
} from '@multigravity/shared';
import { AppShell } from './AppShell';
import { ApprovalPromptBanner } from './ApprovalPromptBanner';
import { DiffReview } from './DiffReview';
import { StatusBadge } from './StatusBadge';

describe('Accessibility & Non-Color-Only Status Enforcement (Step 057)', () => {
  it('enforces icon + text + role="status" + aria-live + aria-label on every StatusBadge', () => {
    for (const status of ACCOUNT_STATUSES) {
      const html = renderToStaticMarkup(<StatusBadge status={status} />);
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain(`aria-label="Status: ${ACCOUNT_STATUS_META[status].label}"`);
      expect(html).toContain('<svg');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain(ACCOUNT_STATUS_META[status].label);
    }
  });

  it('uses landmark roles and focus-visible ring styles across shell, approvals, and diffs', () => {
    const shellHtml = renderToStaticMarkup(
      <AppShell railContent={<nav aria-label="Accounts" />} topbarContent={<span>Top</span>}>
        <div>Body</div>
      </AppShell>
    );
    expect(shellHtml).toContain('<aside class="mg-rail" aria-label="Account rail">');
    expect(shellHtml).toContain('<header class="mg-topbar">');
    expect(shellHtml).toContain('<main class="mg-workspace">');

    const approval: ApprovalRequestPayload = {
      id: 'apr-1',
      accountId: 'acc-1',
      taskId: 't-1',
      title: 'Delete build output',
      kind: 'delete',
      riskLevel: 'high',
      commandOrPath: 'rm -rf dist',
      createdAt: 1,
    };
    const approvalHtml = renderToStaticMarkup(
      <ApprovalPromptBanner approvals={[approval]} onRespond={() => {}} />
    );
    expect(approvalHtml).toContain('role="region"');
    expect(approvalHtml).toContain('aria-label="Pending command approvals"');
    expect(approvalHtml).toContain('role="alert"');
    expect(approvalHtml).toContain('HIGH RISK');
    expect(approvalHtml).toContain('DELETE');

    const cs: ChangeSet = {
      id: 'cs-1',
      taskId: 't-1',
      diff: 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,1 @@\n-oldLine\n+newLine\n',
      files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 1 }],
      reviewState: 'pending',
      reviewComment: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const diffHtml = renderToStaticMarkup(
      <DiffReview
        taskTitle="Task 1"
        changeSet={cs}
        onBack={() => {}}
        onRefresh={() => {}}
        onReview={() => {}}
      />
    );
    expect(diffHtml).toContain('aria-label="Changed files"');
    expect(diffHtml).toContain('aria-current="true"');
    expect(diffHtml).toContain('<th scope="col" colSpan="2">Before</th>');
    expect(diffHtml).toContain('<th scope="col" colSpan="2">After</th>');
    expect(diffHtml).toContain('-1');
    expect(diffHtml).toContain('+1');

    const css = readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/src/styles/app.css'),
      'utf8'
    );
    expect(css).toContain(':focus-visible');
    expect(css).toContain('var(--focus-ring)');
  });
});
