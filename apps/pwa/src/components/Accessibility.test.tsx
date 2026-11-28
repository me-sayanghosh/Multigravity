import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ApprovalRequestPayload, ChangeSet } from '@multigravity/shared';
import { AuthGateScreen } from './AuthGateScreen';
import { MobileAccountsScreen } from './MobileAccountsScreen';
import { MobileApprovalBanner } from './MobileApprovalBanner';
import { MobileDiffReviewScreen } from './MobileDiffReviewScreen';
import { MobileLiveOutputScreen } from './MobileLiveOutputScreen';
import { FALLBACK_REMOTE_MODELS, MobilePromptComposer } from './MobilePromptComposer';

describe('PWA Mobile Accessibility Audit (Step 115)', () => {
  it('verifies landmarks, live regions, alertdialogs, labels, and focus-visible rules across all PWA views', () => {
    const css = readFileSync(path.resolve(process.cwd(), 'apps/pwa/src/styles/pwa.css'), 'utf8');
    expect(css).toContain(':focus-visible');

    const authHtml = renderToStaticMarkup(
      <AuthGateScreen
        status="locked"
        deviceLabel="Pixel"
        hasPasskey={true}
        canEnrollPasskey={true}
        onSetupPin={async () => {}}
        onUnlockPin={async () => true}
        onUnlockPasskey={async () => true}
        onRePair={async () => {}}
      />
    );
    expect(authHtml).toContain('aria-label="Unlock remote session"');
    expect(authHtml).toContain('aria-label="Unlock PIN"');

    const accountsHtml = renderToStaticMarkup(
      <MobileAccountsScreen
        accounts={[{ id: 'a1', label: 'Work Pro', status: 'running', updatedAt: 10 }]}
        tasksByAccount={{}}
        approvalsById={{}}
        selectedAccountId="a1"
        onSelectAccount={() => {}}
      />
    );
    expect(accountsHtml).toContain('aria-label="Accounts list"');

    const liveHtml = renderToStaticMarkup(
      <MobileLiveOutputScreen
        account={{ id: 'a1', label: 'Work Pro', status: 'running', updatedAt: 10 }}
        tasks={[]}
        activeTaskId={null}
        messages={[]}
        onSelectTask={() => {}}
        onRefreshMessages={() => {}}
      />
    );
    expect(liveHtml).toContain('aria-label="Live output"');

    const composerHtml = renderToStaticMarkup(
      <MobilePromptComposer
        accountId="a1"
        activeTask={null}
        models={FALLBACK_REMOTE_MODELS}
        isRunning={false}
        onSendPrompt={() => {}}
        onStopTask={() => {}}
      />
    );
    expect(composerHtml).toContain('aria-label="Remote prompt composer"');
    expect(composerHtml).toContain('aria-label="Remote model"');
    expect(composerHtml).toContain('aria-label="Remote effort"');
    expect(composerHtml).toContain('aria-label="Remote prompt input"');

    const approval: ApprovalRequestPayload = {
      id: 'ap-1',
      accountId: 'a1',
      taskId: 't-1',
      title: 'Run tests',
      kind: 'execute',
      riskLevel: 'medium',
      commandOrPath: 'npm test',
      createdAt: 1,
    };
    const bannerHtml = renderToStaticMarkup(
      <MobileApprovalBanner approvals={[approval]} onRespond={async () => {}} />
    );
    expect(bannerHtml).toContain('role="alertdialog"');
    expect(bannerHtml).toContain('aria-label="Approval needed: Run tests"');

    const diff: ChangeSet = {
      id: 'cs-1',
      taskId: 't-1',
      diff: 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n',
      files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 1 }],
      reviewState: 'pending',
      reviewComment: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const diffHtml = renderToStaticMarkup(
      <MobileDiffReviewScreen
        taskTitle="Diff Audit"
        changeSet={diff}
        onRefresh={() => {}}
        onReview={() => {}}
      />
    );
    expect(diffHtml).toContain('aria-label="Remote diff review"');
    expect(diffHtml).toContain('aria-label="Remote diff comment"');
  });
});
