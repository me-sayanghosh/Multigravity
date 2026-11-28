import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { useRemoteStore } from '../store/remoteStore';
import { MobileAccountsScreen } from './MobileAccountsScreen';
import { MobileLiveOutputScreen } from './MobileLiveOutputScreen';

describe('PWA Mobile Accounts & Live Output Screens (Step 100)', () => {
  beforeEach(() => {
    useRemoteStore.getState().reset();
  });

  it('renders mobile accounts list with status badges and pending approval counts', () => {
    const html = renderToStaticMarkup(
      <MobileAccountsScreen
        accounts={[
          { id: 'a1', label: 'Work Pro', status: 'running', updatedAt: 10 },
          { id: 'a2', label: 'Personal', status: 'waiting_approval', updatedAt: 20 },
        ]}
        tasksByAccount={{
          a1: [
            {
              id: 't1',
              accountId: 'a1',
              title: 'Implement auth',
              state: 'running',
              model: 'gemini-4-hydrogen',
              effort: 'high',
              conversationId: null,
              createdAt: 1,
              finishedAt: null,
            },
          ],
        }}
        approvalsById={{
          ap1: {
            id: 'ap1',
            accountId: 'a2',
            taskId: 't2',
            title: 'Run tests',
            kind: 'execute',
            riskLevel: 'medium',
            commandOrPath: 'npm test',
            createdAt: 5,
          },
        }}
        selectedAccountId="a1"
        onSelectAccount={() => {}}
      />
    );

    expect(html).toContain('Work Pro');
    expect(html).toContain('Running');
    expect(html).toContain('Implement auth');
    expect(html).toContain('Personal');
    expect(html).toContain('Waiting for Approval');
    expect(html).toContain('1 pending approval');
  });

  it('applies streaming message deltas cleanly under 2s and renders Live Output view', () => {
    const t0 = performance.now();
    const store = useRemoteStore.getState();
    store.applySnapshot({
      accounts: [{ id: 'a1', label: 'Work Pro', status: 'running', updatedAt: 1 }],
      tasks: [
        {
          id: 't1',
          accountId: 'a1',
          title: 'Refactor router',
          state: 'running',
          model: 'gemini-4-hydrogen',
          effort: 'medium',
          conversationId: null,
          createdAt: 1,
          finishedAt: null,
        },
      ],
    });
    store.applyAppEvent({
      type: 'message:delta',
      accountId: 'a1',
      taskId: 't1',
      messageId: 'm1',
      delta: 'Chunk 1 ',
      timestamp: 2,
    });
    store.applyAppEvent({
      type: 'message:delta',
      accountId: 'a1',
      taskId: 't1',
      messageId: 'm1',
      delta: 'Chunk 2',
      timestamp: 3,
    });

    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(2000);

    const updated = useRemoteStore.getState();
    const html = renderToStaticMarkup(
      <MobileLiveOutputScreen
        account={updated.accounts[0] ?? null}
        tasks={updated.tasksByAccount.a1 ?? []}
        activeTaskId="t1"
        messages={updated.messagesByTask.t1 ?? []}
        onSelectTask={() => {}}
        onRefreshMessages={() => {}}
      />
    );
    expect(html).toContain('Refactor router');
    expect(html).toContain('Chunk 1 Chunk 2');
  });
});
