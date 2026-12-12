import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AppShell,
  clampRailWidth,
  RAIL_DEFAULT_WIDTH,
  RAIL_MAX_WIDTH,
  RAIL_MIN_WIDTH,
} from './AppShell';

describe('AppShell sidebar width', () => {
  it('clamps to the allowed range and ignores garbage', () => {
    expect(clampRailWidth(100)).toBe(RAIL_MIN_WIDTH);
    expect(clampRailWidth(9999)).toBe(RAIL_MAX_WIDTH);
    expect(clampRailWidth(301.6)).toBe(302);
    expect(clampRailWidth(Number.NaN)).toBe(RAIL_DEFAULT_WIDTH);
  });

  it('renders an accessible resize handle', () => {
    const html = renderToStaticMarkup(<AppShell railContent={<div />}>x</AppShell>);
    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-label="Resize sidebar"');
    expect(html).toContain(`--rail-width:${RAIL_DEFAULT_WIDTH}px`);
  });
});
