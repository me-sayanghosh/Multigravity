import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';

describe('account-keyed Zustand store', () => {
  beforeEach(() => {
    useAppStore.getState().reset();
  });

  it('preserves background streams for inactive accounts when switching active account', () => {
    useAppStore.getState().applyBootState({
      appName: 'Multi-Gravity',
      version: '0.1.0',
      engineHealth: {
        installed: true,
        binaryPath: '/usr/local/bin/agy',
        version: '1.5.19',
        pinnedVersion: '1.5.19',
        compatible: true,
      },
      accounts: [
        {
          id: 'acc-1',
          label: 'Work',
          profileFolder: '/tmp/p1',
          status: 'running',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'acc-2',
          label: 'Personal',
          profileFolder: '/tmp/p2',
          status: 'running',
          createdAt: 2,
          updatedAt: 2,
        },
      ],
      tasks: [
        {
          id: 'task-1',
          accountId: 'acc-1',
          title: 'Task 1',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 1,
          finishedAt: null,
        },
        {
          id: 'task-2',
          accountId: 'acc-2',
          title: 'Task 2',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 2,
          finishedAt: null,
        },
      ],
      pendingApprovals: [],
    });

    expect(useAppStore.getState().activeAccountId).toBe('acc-1');
    useAppStore.getState().selectAccount('acc-2');
    expect(useAppStore.getState().activeAccountId).toBe('acc-2');

    // Background stream arrives for acc-1 while user is looking at acc-2
    useAppStore.getState().applyEventBatch([
      {
        type: 'message:delta',
        accountId: 'acc-1',
        taskId: 'task-1',
        messageId: 'm1',
        delta: 'Hello ',
        timestamp: 10,
      },
      {
        type: 'message:delta',
        accountId: 'acc-1',
        taskId: 'task-1',
        messageId: 'm1',
        delta: 'world!',
        timestamp: 11,
      },
      {
        type: 'account:status',
        accountId: 'acc-1',
        status: 'done',
        timestamp: 12,
      },
    ]);

    const state = useAppStore.getState();
    expect(state.activeAccountId).toBe('acc-2');
    expect(state.accountsById['acc-1']?.status).toBe('done');
    expect(state.messagesByTask['task-1']?.[0]?.content).toBe('Hello world!');
  });

  it('supports explicit New Task draft sentinel via selectNewTask without overriding on task updates', () => {
    useAppStore.getState().applyBootState({
      appName: 'Multi-Gravity',
      version: '0.1.0',
      engineHealth: {
        installed: true,
        binaryPath: '/usr/local/bin/agy',
        version: '1.5.19',
        pinnedVersion: '1.5.19',
        compatible: true,
      },
      accounts: [
        {
          id: 'acc-1',
          label: 'Work',
          profileFolder: '/tmp/p1',
          status: 'done',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tasks: [
        {
          id: 'task-1',
          accountId: 'acc-1',
          title: 'First task',
          state: 'done',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 1,
          finishedAt: 2,
        },
      ],
      pendingApprovals: [],
    });

    expect(useAppStore.getState().activeTaskByAccount['acc-1']).toBe('task-1');
    useAppStore.getState().selectNewTask('acc-1');
    expect(useAppStore.getState().activeTaskByAccount['acc-1']).toBeNull();

    useAppStore.getState().applyEventBatch([
      {
        type: 'task:updated',
        task: {
          id: 'task-1',
          accountId: 'acc-1',
          title: 'First task',
          state: 'done',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 1,
          finishedAt: 3,
        },
      },
    ]);
    expect(useAppStore.getState().activeTaskByAccount['acc-1']).toBeNull();
  });
});

describe('account:removed cleans up activeTaskByAccount sentinel', () => {
  it('removes the sentinel entry for the removed account', () => {
    useAppStore.setState({
      accountOrder: ['acc-1', 'acc-2'],
      accountsById: {
        'acc-1': {
          id: 'acc-1',
          label: 'A',
          status: 'idle',
          updatedAt: 0,
          profileFolder: '/tmp/pa',
          createdAt: 0,
        },
        'acc-2': {
          id: 'acc-2',
          label: 'B',
          status: 'idle',
          updatedAt: 0,
          profileFolder: '/tmp/pb',
          createdAt: 0,
        },
      },
      tasksByAccount: { 'acc-1': [], 'acc-2': [] },
      activeAccountId: 'acc-1',
      activeTaskByAccount: { 'acc-1': 'task-99', 'acc-2': 'task-77' },
    });

    useAppStore.getState().applyEventBatch([{ type: 'account:removed', accountId: 'acc-1' }]);

    const state = useAppStore.getState();
    expect('acc-1' in state.activeTaskByAccount).toBe(false);
    // Other accounts are unaffected
    expect(state.activeTaskByAccount['acc-2']).toBe('task-77');
  });

  it('tracks per-account connected project folders, task scoping, and folder removal', () => {
    useAppStore.getState().applyBootState({
      appName: 'Multi-Gravity',
      version: '0.1.0',
      engineHealth: {
        installed: true,
        binaryPath: '/usr/local/bin/agy',
        version: '1.5.19',
        pinnedVersion: '1.5.19',
        compatible: true,
      },
      accounts: [
        {
          id: 'acc-1',
          label: 'sayanghosh1887@gmail.com',
          profileFolder: '/tmp/p1',
          status: 'idle',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      accountProjects: [
        {
          id: 'proj-1',
          accountId: 'acc-1',
          folderPath: '/Desktop/portfolio-2.0',
          displayName: 'portfolio-2.0',
          defaultMode: 'editable',
          createdAt: 1,
          lastUsedAt: 10,
        },
      ],
      tasks: [
        {
          id: 'task-proj',
          accountId: 'acc-1',
          title: 'Portfolio fix',
          state: 'done',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          projectFolder: '/Desktop/portfolio-2.0',
          createdAt: 10,
          finishedAt: 11,
        },
        {
          id: 'task-gen',
          accountId: 'acc-1',
          title: 'hii',
          state: 'done',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          projectFolder: null,
          createdAt: 5,
          finishedAt: 6,
        },
      ],
      pendingApprovals: [],
    });

    expect(useAppStore.getState().projectsByAccount['acc-1']).toHaveLength(1);
    expect(useAppStore.getState().activeProjectByAccount['acc-1']).toBe('/Desktop/portfolio-2.0');

    useAppStore.getState().selectTask('acc-1', 'task-gen');
    expect(useAppStore.getState().activeProjectByAccount['acc-1']).toBeNull();

    useAppStore.getState().selectNewTaskInFolder('acc-1', '/Desktop/portfolio-2.0');
    expect(useAppStore.getState().activeProjectByAccount['acc-1']).toBe('/Desktop/portfolio-2.0');
    expect(useAppStore.getState().activeTaskByAccount['acc-1']).toBeNull();

    useAppStore.getState().applyEventBatch([
      {
        type: 'account:project-added',
        accountId: 'acc-1',
        project: {
          id: 'proj-2',
          accountId: 'acc-1',
          folderPath: '/Desktop/Multigravity',
          displayName: 'Multigravity',
          defaultMode: 'editable',
          createdAt: 20,
          lastUsedAt: 20,
        },
      },
    ]);
    expect(useAppStore.getState().projectsByAccount['acc-1']).toHaveLength(2);

    useAppStore.getState().selectFolder('acc-1', '/Desktop/Multigravity');
    expect(useAppStore.getState().activeProjectByAccount['acc-1']).toBe('/Desktop/Multigravity');
    expect(useAppStore.getState().activeTaskByAccount['acc-1']).toBeNull();

    useAppStore.getState().applyEventBatch([
      {
        type: 'account:project-removed',
        accountId: 'acc-1',
        folderPath: '/Desktop/Multigravity',
      },
    ]);
    expect(useAppStore.getState().projectsByAccount['acc-1']).toHaveLength(1);
    expect(useAppStore.getState().activeProjectByAccount['acc-1']).toBe('/Desktop/portfolio-2.0');
  });

  it('tracks task and settings permissionMode updates', () => {
    useAppStore.getState().applyEventBatch([
      {
        type: 'account:updated',
        account: {
          id: 'acc-1',
          label: 'Work',
          profileFolder: '/tmp/p1',
          status: 'idle',
          createdAt: 1,
          updatedAt: 1,
        },
      },
      {
        type: 'task:updated',
        task: {
          id: 't1',
          accountId: 'acc-1',
          title: 'Perm test',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          permissionMode: 'turbo',
          conversationId: null,
          createdAt: 2,
          finishedAt: null,
        },
      },
      {
        type: 'settings:updated',
        settings: {
          keepAwake: false,
          customAgyPath: null,
          trustedFolders: [],
          permissionMode: 'auto',
        },
      },
    ]);

    expect(useAppStore.getState().tasksByAccount['acc-1']?.[0]?.permissionMode).toBe('turbo');
    expect(useAppStore.getState().settings.permissionMode).toBe('auto');
  });

  it('defaults activeScreen to task on startup and tracks Back/Forward screen history', () => {
    expect(useAppStore.getState().activeScreen).toBe('task');
    useAppStore.getState().applyBootState({
      appName: 'Multi-Gravity',
      version: '0.1.0',
      engineHealth: {
        installed: true,
        binaryPath: '/usr/local/bin/agy',
        version: '1.5.19',
        pinnedVersion: '1.5.19',
        compatible: true,
      },
      accounts: [],
      tasks: [],
      pendingApprovals: [],
    });
    expect(useAppStore.getState().activeScreen).toBe('task');

    useAppStore.getState().setActiveScreen('history');
    useAppStore.getState().setActiveScreen('scheduled');
    expect(useAppStore.getState().activeScreen).toBe('scheduled');

    useAppStore.getState().goBackScreen();
    expect(useAppStore.getState().activeScreen).toBe('history');
    useAppStore.getState().goBackScreen();
    expect(useAppStore.getState().activeScreen).toBe('task');
    useAppStore.getState().goForwardScreen();
    expect(useAppStore.getState().activeScreen).toBe('history');
  });
});
