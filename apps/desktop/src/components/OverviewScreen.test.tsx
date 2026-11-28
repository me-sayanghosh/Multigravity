import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_STATUSES, type Account, type Task } from '@multigravity/shared';
import { OverviewScreen, computeOverviewFocusIndex } from './OverviewScreen';

describe('OverviewScreen (Step 083 / FR12)', () => {
  it('renders live cards for 1-6 accounts with status, task, effort, token meter, and quick Stop/Open', () => {
    const accounts: Account[] = ACCOUNT_STATUSES.map((status, idx) => ({
      id: `acc-${idx + 1}`,
      label: `Account ${idx + 1}`,
      profileFolder: `/tmp/p-${idx + 1}`,
      status,
      createdAt: idx + 1,
      updatedAt: idx + 1,
    }));

    const tasksByAccount: Record<string, Task[]> = {
      'acc-2': [
        {
          id: 't-2',
          accountId: 'acc-2',
          title: 'Build Overview Grid',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'xhigh',
          conversationId: null,
          createdAt: 10,
          finishedAt: null,
        },
      ],
    };

    const html = renderToStaticMarkup(
      <OverviewScreen
        accounts={accounts}
        tasksByAccount={tasksByAccount}
        activeTaskByAccount={{ 'acc-2': 't-2' }}
        usageByTask={{}}
        accountTokensByAccount={{ 'acc-2': 3200 }}
        onOpenAccount={() => {}}
        onStopTask={() => {}}
      />
    );

    expect(html).toContain('Overview (6 accounts)');
    expect(html).toContain('Account 1');
    expect(html).toContain('Account 6');
    expect(html).toContain('Build Overview Grid');
    expect(html).toContain('Extra effort');
    expect(html).toContain('3.2k acct');
    expect(html).toContain('Stop');
    expect(html).toContain('Open');
  });

  it('computes keyboard grid traversal indices cleanly', () => {
    expect(computeOverviewFocusIndex('ArrowRight', 0, 6)).toBe(1);
    expect(computeOverviewFocusIndex('ArrowLeft', 0, 6)).toBe(5);
    expect(computeOverviewFocusIndex('Home', 4, 6)).toBe(0);
    expect(computeOverviewFocusIndex('End', 0, 6)).toBe(5);
  });
});
