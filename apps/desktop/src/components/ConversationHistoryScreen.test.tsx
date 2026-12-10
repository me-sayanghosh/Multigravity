import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Account, Task } from '@multigravity/shared';
import { ConversationHistoryScreen, filterHistoryRows } from './ConversationHistoryScreen';

const accounts: Account[] = [
  {
    id: 'acc-1',
    label: 'Work Pro',
    profileFolder: '/tmp/p1',
    status: 'idle',
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'acc-2',
    label: 'Personal',
    profileFolder: '/tmp/p2',
    status: 'done',
    createdAt: 2,
    updatedAt: 2,
  },
];

const tasksByAccount: Record<string, Task[]> = {
  'acc-1': [
    {
      id: 't1',
      accountId: 'acc-1',
      title: 'Plan Out Background Tasks Architecture',
      state: 'done',
      model: 'gemini-4-hydrogen',
      effort: 'high',
      projectFolder: '/Users/dev/antigravity',
      conversationId: null,
      createdAt: 100,
      finishedAt: 200,
    },
  ],
  'acc-2': [
    {
      id: 't2',
      accountId: 'acc-2',
      title: 'Implement Subagents Feature',
      state: 'running',
      model: 'gemini-4-neon',
      effort: 'medium',
      projectFolder: '/Users/dev/antigravity-cli',
      conversationId: null,
      createdAt: 300,
      finishedAt: null,
    },
  ],
};

describe('ConversationHistoryScreen', () => {
  it('renders conversations sorted newest-first across accounts and projects', () => {
    const html = renderToStaticMarkup(
      <ConversationHistoryScreen
        accounts={accounts}
        tasksByAccount={tasksByAccount}
        onOpenTask={() => {}}
        onNewConversation={() => {}}
      />
    );

    expect(html).toContain('Conversation History');
    expect(html).toContain('Plan Out Background Tasks Architecture');
    expect(html).toContain('Implement Subagents Feature');
    expect(html).toContain('antigravity-cli');

    const rows = filterHistoryRows(accounts, tasksByAccount, '', 'all');
    expect(rows.map((r) => r.task.id)).toEqual(['t2', 't1']);
  });

  it('filters conversations by search query and account id', () => {
    expect(filterHistoryRows(accounts, tasksByAccount, 'subagents', 'all')).toHaveLength(1);
    expect(filterHistoryRows(accounts, tasksByAccount, '', 'acc-1')).toHaveLength(1);

    const emptyHtml = renderToStaticMarkup(
      <ConversationHistoryScreen
        accounts={[]}
        tasksByAccount={{}}
        onOpenTask={() => {}}
        onNewConversation={() => {}}
      />
    );
    expect(emptyHtml).toContain('No conversations yet');
  });
});
