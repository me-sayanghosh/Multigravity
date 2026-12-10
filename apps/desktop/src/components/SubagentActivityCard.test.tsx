import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SubagentActivityCard } from './SubagentActivityCard';

describe('SubagentActivityCard', () => {
  it('renders summary button and expanded subagent cards', () => {
    const html = renderToStaticMarkup(
      <SubagentActivityCard
        summaryLabel="Explored 2 folders"
        defaultExpanded
        items={[
          {
            id: 's1',
            title: 'Database and Config Researcher',
            subtitle: 'Invoked research subagent',
            status: 'running',
          },
          {
            id: 's2',
            title: 'API and Middleware Researcher',
            subtitle: 'Invoked research subagent',
            status: 'done',
          },
        ]}
      />
    );

    expect(html).toContain('Explored 2 folders');
    expect(html).toContain('Database and Config Researcher');
    expect(html).toContain('API and Middleware Researcher');
    expect(html).toContain('mg-spin');
  });

  it('returns empty markup when items array is empty', () => {
    const html = renderToStaticMarkup(
      <SubagentActivityCard summaryLabel="Explored 0 folders" items={[]} />
    );
    expect(html).toBe('');
  });
});
