import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_STATUS_META,
  type Account,
  type AccountProject,
  type Task,
} from '@multigravity/shared';
import { AccountRail, groupAccountTasksByFolder } from './AccountRail';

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

  it('renders user avatar on email accounts, nested project folders, scoped subchats, and General fallback', () => {
    const accounts: Account[] = [
      {
        id: 'acc-1',
        label: 'sayanghosh1887@gmail.com',
        profileFolder: '/tmp/p1',
        status: 'done',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'acc-2',
        label: 'g.moumita.polu@gmail.com',
        profileFolder: '/tmp/p2',
        status: 'idle',
        createdAt: 2,
        updatedAt: 2,
      },
    ];
    const projectsByAccount: Record<string, AccountProject[]> = {
      'acc-1': [
        {
          id: 'proj-1',
          accountId: 'acc-1',
          folderPath: '/Users/sayan/Desktop/portfolio-2.0',
          displayName: 'portfolio-2.0',
          defaultMode: 'editable',
          createdAt: 10,
          lastUsedAt: 20,
        },
      ],
      'acc-2': [],
    };
    const tasksByAccount: Record<string, Task[]> = {
      'acc-1': [
        {
          id: 't-repo',
          accountId: 'acc-1',
          title: 'Refactor hero section',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          projectFolder: '/Users/sayan/Desktop/portfolio-2.0',
          createdAt: 20,
          finishedAt: null,
        },
        {
          id: 't-gen',
          accountId: 'acc-1',
          title: 'hii',
          state: 'done',
          model: 'gemini-4-hydrogen',
          effort: 'low',
          conversationId: null,
          projectFolder: null,
          createdAt: 10,
          finishedAt: 11,
        },
      ],
      'acc-2': [],
    };

    const html = renderToStaticMarkup(
      <AccountRail
        accounts={accounts}
        projectsByAccount={projectsByAccount}
        tasksByAccount={tasksByAccount}
        activeAccountId="acc-1"
        activeProjectByAccount={{ 'acc-1': '/Users/sayan/Desktop/portfolio-2.0', 'acc-2': null }}
        activeTaskId="t-repo"
        activeScreen="task"
        onSelectAccount={() => {}}
        onSelectFolder={() => {}}
        onConnectFolder={() => {}}
        onDisconnectFolder={() => {}}
        onSelectTask={() => {}}
        onNewTaskInFolder={() => {}}
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('mg-account-avatar');
    expect(html).toContain('sayanghosh1887@gmail.com');
    expect(html).toContain('g.moumita.polu@gmail.com');
    expect(html).toContain('portfolio-2.0');
    expect(html).toContain('Refactor hero section');
    expect(html).toContain('General');
    expect(html).toContain('hii');
    expect(html).toContain('Connect folder for sayanghosh1887@gmail.com');
    expect(html).toContain('New conversation in portfolio-2.0');
    expect(html).toContain('Disconnect portfolio-2.0 from sayanghosh1887@gmail.com');
    expect(html).toContain('Connect project folder');

    const grouped = groupAccountTasksByFolder(
      projectsByAccount['acc-1']!,
      tasksByAccount['acc-1']!,
      'portfolio'
    );
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.displayName).toBe('portfolio-2.0');
    expect(grouped[0]?.tasks.map((t) => t.id)).toEqual(['t-repo']);
  });

  it('always displays Antigravity App sidebar actions even with zero accounts', () => {
    const html = renderToStaticMarkup(
      <AccountRail
        accounts={[]}
        tasksByAccount={{}}
        activeAccountId={null}
        activeScreen="task"
        onSelectAccount={() => {}}
        onNavigate={() => {}}
        onOpenSettings={() => {}}
      />
    );

    expect(html).toContain('New Conversation');
    expect(html).toContain('Conversation History');
    expect(html).toContain('Scheduled Tasks');
    expect(html).toContain('Overview');
    expect(html).toContain('No accounts connected yet.');
    expect(html).toContain('Settings');
    expect(html).toContain('Accounts');
  });
});
