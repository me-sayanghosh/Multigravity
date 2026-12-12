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
import { extractPinned, groupTasksAcrossAccounts, pickAccountForGroup } from './RailProjects';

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
        defaultGroupBy="account"
        accounts={accounts}
        tasksByAccount={tasksByAccount}
        activeAccountId="acc-2"
        activeScreen="task"
        onSelectAccount={() => {}}
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('6 accounts');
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
        defaultGroupBy="account"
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
        defaultGroupBy="account"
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
        defaultGroupBy="account"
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
    expect(html).toContain('Automations');
    expect(html).toContain('Overview');
    expect(html).toContain('No accounts connected yet.');
    expect(html).toContain('Settings');
    expect(html).toContain('Accounts');
  });
});

describe('AccountRail projects view', () => {
  const mkTask = (
    id: string,
    title: string,
    createdAt: number,
    projectFolder: string | null,
    state = 'done'
  ) => ({ id, title, createdAt, updatedAt: createdAt, projectFolder, state }) as unknown as Task;
  const acct = (id: string, label: string) =>
    ({ id, label, status: 'idle', profileFolder: `/p/${id}` }) as unknown as Account;
  const accounts = [acct('a', 'Work Pro'), acct('b', 'Side Hustle')];
  const tasksByAccount = {
    a: [mkTask('1', 'Fix login', 30, '/dev/api'), mkTask('2', 'Loose idea', 5, null)],
    b: [
      mkTask('3', 'Add billing', 40, '/dev/api', 'running'),
      mkTask('4', 'Landing page', 20, '/dev/web'),
    ],
  };

  it('merges folders across accounts and orders by most recent chat', () => {
    const groups = groupTasksAcrossAccounts(accounts, {}, tasksByAccount);
    expect(groups.map((g) => g.displayName)).toEqual(['api', 'web', 'General']);
    expect(groups[0]?.entries.map((e) => e.task.title)).toEqual(['Add billing', 'Fix login']);
    expect(groups[0]?.entries.map((e) => e.accountId)).toEqual(['b', 'a']);
  });

  it('filters by chat title or folder, sorts by name and supports running-only', () => {
    expect(
      groupTasksAcrossAccounts(accounts, {}, tasksByAccount, { filter: 'billing' }).map(
        (g) => g.displayName
      )
    ).toEqual(['api']);
    expect(
      groupTasksAcrossAccounts(accounts, {}, tasksByAccount, { filter: 'web' })[0]?.entries
    ).toHaveLength(1);
    expect(
      groupTasksAcrossAccounts(accounts, {}, tasksByAccount, { sortBy: 'name' })[0]?.entries.map(
        (e) => e.task.title
      )
    ).toEqual(['Add billing', 'Fix login']);
    const running = groupTasksAcrossAccounts(accounts, {}, tasksByAccount, { runningOnly: true });
    expect(running.map((g) => g.entries.map((e) => e.task.title))).toEqual([['Add billing']]);
  });

  it('keeps connected folders visible even with no chats', () => {
    const groups = groupTasksAcrossAccounts(
      accounts,
      { a: [{ folderPath: '/dev/empty', displayName: 'empty' } as unknown as AccountProject] },
      {}
    );
    expect(groups.map((g) => g.displayName)).toEqual(['empty']);
  });

  it('renders the Projects header, chat rows with account chips and no account list by default', () => {
    const html = renderToStaticMarkup(
      <AccountRail
        accounts={accounts}
        tasksByAccount={tasksByAccount}
        activeAccountId="a"
        activeScreen="task"
        onSelectAccount={() => {}}
        onNavigate={() => {}}
      />
    );
    expect(html).toContain('>Projects<');
    expect(html).toContain('Add billing');
    expect(html).toContain('aria-label="Account Side Hustle"');
    expect(html).not.toContain('mg-account-item');
    expect(html).toContain('aria-label="Sidebar view options"');
  });

  it('picks the active account for a folder it belongs to, else the folder owner', () => {
    const [group] = groupTasksAcrossAccounts(accounts, {}, tasksByAccount);
    expect(pickAccountForGroup(group!, 'a', 'a')).toBe('a');
    const web = groupTasksAcrossAccounts(accounts, {}, tasksByAccount).find(
      (g) => g.displayName === 'web'
    )!;
    expect(pickAccountForGroup(web, 'a', 'a')).toBe('b');
  });
});

describe('chat management in the sidebar', () => {
  const t = (id: string, extra: Record<string, unknown> = {}) =>
    ({
      id,
      title: `Chat ${id}`,
      createdAt: 10,
      state: 'done',
      projectFolder: '/dev/api',
      ...extra,
    }) as unknown as Task;
  const acc = [{ id: 'a', label: 'Work', status: 'idle' }] as unknown as Account[];

  it('hides archived chats by default and shows only them in the archived view', () => {
    const tasks = { a: [t('1'), t('2', { archivedAt: 5 })] };
    const normal = groupTasksAcrossAccounts(acc, {}, tasks);
    expect(normal[0]?.entries.map((e) => e.task.id)).toEqual(['1']);
    const archived = groupTasksAcrossAccounts(acc, {}, tasks, { archived: 'only' });
    expect(archived[0]?.entries.map((e) => e.task.id)).toEqual(['2']);
  });

  it('moves pinned chats into their own list, newest pin first', () => {
    const tasks = { a: [t('1'), t('2', { pinnedAt: 100 }), t('3', { pinnedAt: 200 })] };
    const { pinned, rest } = extractPinned(groupTasksAcrossAccounts(acc, {}, tasks));
    expect(pinned.map((e) => e.task.id)).toEqual(['3', '2']);
    expect(rest[0]?.entries.map((e) => e.task.id)).toEqual(['1']);
  });

  it('renders row actions only when handlers are provided, and a Pinned section', () => {
    const tasks = { a: [t('1', { pinnedAt: 100 }), t('2')] };
    const base = {
      accounts: acc,
      tasksByAccount: tasks,
      activeAccountId: 'a',
      activeScreen: 'task' as const,
      onSelectAccount: () => {},
      onNavigate: () => {},
    };
    const without = renderToStaticMarkup(<AccountRail {...base} />);
    expect(without).not.toContain('Actions for Chat 1');
    const noop = async () => {};
    const withActions = renderToStaticMarkup(
      <AccountRail
        {...base}
        taskActions={{ rename: noop, setPinned: noop, setArchived: noop, remove: noop }}
      />
    );
    expect(withActions).toContain('Actions for Chat 1');
    expect(withActions).toContain('>Pinned<');
  });
});
