import { performance } from 'node:perf_hooks';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Account, AccountProject, AppEvent, Message, Task } from '@multigravity/shared';
import { AccountRail, groupAccountTasksByFolder } from './components/AccountRail';
import { MessageStream } from './components/MessageStream';
import { useAppStore } from './store/appStore';

describe('UI NFR Benchmark (Step 069)', () => {
  it('keeps UI store batching + virtualized MessageStream render under 100ms across 6 rapid agent streams', () => {
    useAppStore.getState().reset();
    const events: AppEvent[] = [];
    for (let acc = 1; acc <= 6; acc++) {
      for (let i = 0; i < 1000; i++) {
        events.push({
          type: 'message:delta',
          accountId: `acc-${acc}`,
          taskId: `t-${acc}`,
          messageId: `msg-${acc}`,
          delta: `chunk-${i} `,
          timestamp: i,
        });
      }
    }

    const messages: Message[] = Array.from({ length: 6000 }, (_, i) => ({
      id: `m-${i}`,
      taskId: 't-1',
      role: i % 4 === 0 ? 'tool' : 'assistant',
      content: `Line ${i}: rapid parallel streaming line`,
      timestamp: i,
    }));

    const t0 = performance.now();
    useAppStore.getState().applyEventBatch(events);
    const html = renderToStaticMarkup(<MessageStream accountLabel="Bench" messages={messages} />);
    const renderMs = performance.now() - t0;

    expect(html).toContain('Line 5999');
    expect(renderMs).toBeLessThan(100);
  });

  it('groups and renders 3-level sidebar folders and 500 sessions under 50ms', () => {
    const accounts: Account[] = Array.from({ length: 6 }, (_, i) => ({
      id: `acc-${i + 1}`,
      label: `user${i + 1}@gmail.com`,
      profileFolder: `/tmp/p${i + 1}`,
      status: 'idle',
      createdAt: i,
      updatedAt: i,
    }));
    const projectsByAccount: Record<string, AccountProject[]> = {};
    const tasksByAccount: Record<string, Task[]> = {};
    for (let a = 0; a < 6; a++) {
      const accId = `acc-${a + 1}`;
      projectsByAccount[accId] = [0, 1].map((p) => ({
        id: `${accId}-p-${p}`,
        accountId: accId,
        folderPath: `/Desktop/${accId}-repo-${p}`,
        displayName: `${accId}-repo-${p}`,
        defaultMode: 'editable',
        createdAt: p,
        lastUsedAt: p,
      }));
      tasksByAccount[accId] = Array.from({ length: 85 }, (_, t) => ({
        id: `${accId}-t-${t}`,
        accountId: accId,
        title: `Task ${t}`,
        state: 'done',
        model: 'gemini-4-hydrogen',
        effort: 'medium',
        conversationId: null,
        projectFolder: `/Desktop/${accId}-repo-${t % 2}`,
        createdAt: t,
        finishedAt: t + 1,
      }));
    }

    const t0 = performance.now();
    const groups = groupAccountTasksByFolder(
      projectsByAccount['acc-1']!,
      tasksByAccount['acc-1']!
    );
    const html = renderToStaticMarkup(
      <AccountRail
        accounts={accounts}
        projectsByAccount={projectsByAccount}
        tasksByAccount={tasksByAccount}
        activeAccountId="acc-1"
        activeScreen="task"
        onSelectAccount={() => {}}
        onSelectTask={() => {}}
        onNavigate={() => {}}
      />
    );
    const elapsed = performance.now() - t0;

    expect(groups).toHaveLength(2);
    expect(html).toContain('user1@gmail.com');
    expect(elapsed).toBeLessThan(50);
  });
});
