import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { QueuedTaskItem } from '@multigravity/shared';
import { TaskQueuePanel, moveQueuedItem } from './TaskQueuePanel';

const makeItem = (id: string, title: string, position: number): QueuedTaskItem => ({
  id,
  accountId: 'acc-1',
  title,
  prompt: title,
  model: 'gemini-4-hydrogen',
  effort: 'medium',
  folders: [],
  position,
  createdAt: position + 1,
});

describe('TaskQueuePanel (Step 086 / FR14)', () => {
  it('renders ordered queue items with move up/down, cancel, and enqueue controls', () => {
    const items = [makeItem('q1', 'First queued task', 0), makeItem('q2', 'Second queued task', 1)];
    const html = renderToStaticMarkup(
      <TaskQueuePanel
        accountLabel="Work"
        items={items}
        onEnqueue={() => {}}
        onReorder={() => {}}
        onRemove={() => {}}
      />
    );

    expect(html).toContain('Queued Tasks (2)');
    expect(html).toContain('1. First queued task');
    expect(html).toContain('2. Second queued task');
    expect(html).toContain('Move First queued task up');
    expect(html).toContain('Cancel queued task Second queued task');
    expect(html).toContain('Enqueue');
  });

  it('reorders queued items cleanly up and down without mutating input array', () => {
    const items = [makeItem('q1', 'A', 0), makeItem('q2', 'B', 1), makeItem('q3', 'C', 2)];
    expect(moveQueuedItem(items, 'q2', 'up')).toEqual(['q2', 'q1', 'q3']);
    expect(moveQueuedItem(items, 'q2', 'down')).toEqual(['q1', 'q3', 'q2']);
    expect(moveQueuedItem(items, 'q1', 'up')).toEqual(['q1', 'q2', 'q3']);
    expect(moveQueuedItem(items, 'q3', 'down')).toEqual(['q1', 'q2', 'q3']);
  });
});
