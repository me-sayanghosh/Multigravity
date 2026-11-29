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

  it('renders New Conversation action, nested recent tasks, and See all toggle when account has >4 tasks', () => {
    const account: Account = {
      id: 'acc-1',
      label: 'Work Pro',
      profileFolder: '/tmp/p1',
      status: 'idle',
      createdAt: 1,
      updatedAt: 1,
    };
    const tasks: Task[] = Array.from({ length: 6 }, (_, i) => ({
      id: `t-${i + 1}`,
      accountId: 'acc-1',
      title: `Conversation ${i + 1}`,
      state: 'done',
      model: 'gemini-4-hydrogen',
      effort: 'medium',
      conversationId: null,
      createdAt: Date.now() - i * 60_000,
      finishedAt: Date.now(),
    }));

    const html = renderToStaticMarkup(
      <AccountRail
        accounts={[account]}
        tasksByAccount={{ 'acc-1': tasks }}
        activeAccountId="acc-1"
        activeTaskId="t-1"
        activeScreen="task"
        onSelectAccount={() => {}}
        onSelectTask={() => {}}
        onNewTask={() => {}}
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('New Conversation');
    expect(html).toContain('Conversation 1');
    expect(html).toContain('Conversation 4');
    expect(html).not.toContain('Conversation 5');
    expect(html).toContain('See all (6)');
  });
});
