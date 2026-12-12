import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCHEDULED_TASKS,
  ScheduledTasksScreen,
  createScheduledTaskItem,
  filterScheduledTasks,
} from './ScheduledTasksScreen';

describe('ScheduledTasksScreen', () => {
  it('renders Scheduled Tasks heading, search bar, and default Antigravity schedules', () => {
    const html = renderToStaticMarkup(<ScheduledTasksScreen onRunTaskNow={() => {}} />);

    expect(html).toContain('Scheduled Tasks');
    expect(html).toContain('Search tasks, prompts, or cadence...');
    expect(html).toContain('Check CI status for open PRs, fix, merge');
    expect(html).toContain('Hourly');
    expect(html).toContain('Daily around 8:00 AM');
    expect(html).toContain('role="switch"');
  });

  it('filters schedules by title or cadence and creates new items cleanly', () => {
    expect(filterScheduledTasks(DEFAULT_SCHEDULED_TASKS, 'hourly')).toHaveLength(1);
    expect(filterScheduledTasks(DEFAULT_SCHEDULED_TASKS, 'frontend')).toHaveLength(1);
    expect(filterScheduledTasks(DEFAULT_SCHEDULED_TASKS, '')).toHaveLength(5);

    const created = createScheduledTaskItem(
      'Audit dependencies',
      '',
      'Weekly on Monday around 9:00 AM'
    );
    expect(created.title).toBe('Audit dependencies');
    expect(created.prompt).toBe('Audit dependencies');
    expect(created.enabled).toBe(true);
  });
});
