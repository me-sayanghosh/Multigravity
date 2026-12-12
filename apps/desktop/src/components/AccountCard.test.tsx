import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Account, Task } from '@multigravity/shared';
import { AccountCard, groupAccountChats } from './AccountCard';

const task = (id: string, title: string, createdAt: number, projectFolder?: string): Task =>
  ({
    id,
    accountId: 'a1',
    title,
    state: 'done',
    model: 'm',
    effort: 'medium',
    conversationId: null,
    projectFolder: projectFolder ?? null,
    createdAt,
    updatedAt: createdAt,
  }) as unknown as Task;

const account: Account = {
  id: 'a1',
  label: 'Work Pro',
  profileFolder: '/tmp/work',
  status: 'idle',
  createdAt: 1,
  updatedAt: 1,
};

describe('account history', () => {
  it('groups chats by folder with newest first and General last', () => {
    const groups = groupAccountChats([
      task('1', 'Loose chat', 50),
      task('2', 'Old api', 10, '/dev/api'),
      task('3', 'New api', 20, '/dev/api'),
      task('4', 'Web', 30, '/dev/web'),
    ]);
    expect(groups.map((g) => g.folderLabel)).toEqual(['web', 'api', 'General']);
    expect(groups[1]?.tasks.map((t) => t.title)).toEqual(['New api', 'Old api']);
  });

  const props = {
    account,
    busy: false,
    cliMissing: false,
    editing: false,
    editingLabel: '',
    onToggle: () => {},
    onOpenTask: () => {},
    onStartRename: () => {},
    onChangeRename: () => {},
    onSaveRename: () => {},
    onCancelRename: () => {},
    onReauth: () => {},
    onRemove: () => {},
  };

  it('shows chat names only when expanded, keeping actions always reachable', () => {
    const tasks = [task('1', 'Fix login bug', 5, '/dev/api')];
    const closed = renderToStaticMarkup(<AccountCard {...props} tasks={tasks} expanded={false} />);
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).toContain('Rename');
    expect(closed).not.toContain('Fix login bug');

    const open = renderToStaticMarkup(<AccountCard {...props} tasks={tasks} expanded />);
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('Fix login bug');
    expect(open).toContain('api');
    expect(renderToStaticMarkup(<AccountCard {...props} tasks={[]} expanded />)).toContain(
      'No conversations yet'
    );
  });
});
