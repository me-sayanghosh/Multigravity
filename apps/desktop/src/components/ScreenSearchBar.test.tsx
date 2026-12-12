import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';

describe('ScreenSearchBar', () => {
  it('matches case-insensitively on every word across fields', () => {
    expect(matchesSearch('', 'anything')).toBe(true);
    expect(matchesSearch('work pro', 'Work Pro', 'idle')).toBe(true);
    expect(matchesSearch('pro idle', 'Work Pro', 'idle')).toBe(true);
    expect(matchesSearch('pro done', 'Work Pro', 'idle')).toBe(false);
    expect(matchesSearch('x', undefined, null)).toBe(false);
  });

  it('shows result count and clear button only while a query is active', () => {
    const idle = renderToStaticMarkup(
      <ScreenSearchBar value="" onChange={() => {}} label="Search it" placeholder="Find" />
    );
    expect(idle).toContain('aria-label="Search it"');
    expect(idle).not.toContain('Clear search');

    const active = renderToStaticMarkup(
      <ScreenSearchBar
        value="abc"
        onChange={() => {}}
        label="Search it"
        placeholder="Find"
        resultCount={1}
      />
    );
    expect(active).toContain('Clear search');
    expect(active).toContain('1 result');
  });
});
