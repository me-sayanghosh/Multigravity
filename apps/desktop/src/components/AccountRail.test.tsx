import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_META,
  type Account,
  type Task,
} from '@multigravity/shared';
import { AccountRail } from './AccountRail';

describe('AccountRail', () => {
  it('renders every account with label, icon+text status badge, active state, and task counts', () => {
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
          id: 't-1',
          accountId: 'acc-2',
          title: 'Active work',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 10,
          finishedAt: null,
        },
      ],
    };

    const html = renderToStaticMarkup(
      <AccountRail
        accounts={accounts}
        tasksByAccount={tasksByAccount}
        activeAccountId="acc-2"
        activeScreen="task"
        onSelectAccount={() => {}}
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('6/6 accounts');
    expect(html).toContain('1 running');
    expect(html).toContain('aria-current="page"');

    for (const status of ACCOUNT_STATUSES) {
      expect(html).toContain(ACCOUNT_STATUS_META[status].shortLabel);
    }
  });
});
