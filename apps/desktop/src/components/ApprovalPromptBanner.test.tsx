import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApprovalPromptBanner } from './ApprovalPromptBanner';

describe('ApprovalPromptBanner (FR8)', () => {
  it('renders high-risk delete command with Approve, Reject, and Inspect/Edit buttons', () => {
    const html = renderToStaticMarkup(
      <ApprovalPromptBanner
        approvals={[
          {
            id: 'apr-1',
            accountId: 'acc-1',
            taskId: 'task-1',
            title: 'rm -rf ./tmp-out',
            kind: 'delete',
            riskLevel: 'high',
            commandOrPath: 'rm -rf ./tmp-out',
            createdAt: 100,
          },
        ]}
        onRespond={() => {}}
      />
    );

    expect(html).toContain('Approval needed');
    expect(html).toContain('HIGH RISK');
    expect(html).toContain('rm -rf ./tmp-out');
    expect(html).toContain('Approve');
    expect(html).toContain('Reject');
    expect(html).toContain('Inspect / Edit');
  });
});
