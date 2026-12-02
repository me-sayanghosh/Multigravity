import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ModelDescriptor } from '@multigravity/shared';
import { ModelAndEffortPicker } from './ModelAndEffortPicker';

const TEST_MODELS: ModelDescriptor[] = [
  {
    baseId: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
    defaultNewTaskEffort: 'medium',
    available: true,
    isNew: true,
    variantIds: {},
  },
  {
    baseId: 'gemini-3.8-flash',
    displayName: 'Gemini 3.8 Flash',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high'],
    defaultNewTaskEffort: 'medium',
    available: true,
    variantIds: {},
  },
  {
    baseId: 'gemini-4-carbon',
    displayName: 'Gemini 4 Carbon (Orchestrator)',
    adjustable: false,
    supportedEfforts: ['fixed'],
    defaultNewTaskEffort: 'fixed',
    disabledEffortReason: 'Fixed configuration — Orchestrator planner/executor model.',
    available: true,
    variantIds: {},
  },
  {
    baseId: 'gemini-4-neon',
    displayName: 'Gemini 4 Neon',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
    defaultNewTaskEffort: 'medium',
    available: false,
    planTier: 'paid_pro',
    variantIds: {},
  },
];

describe('ModelAndEffortPicker (FR4)', () => {
  it('renders compact trigger pill and cascading Model + Thinking effort menus when open', () => {
    const html = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={TEST_MODELS}
        selectedModelId="gemini-4-hydrogen"
        selectedEffort="high"
        defaultOpen
        onRefreshModels={() => {}}
        onViewUsage={() => {}}
        onChange={() => {}}
      />
    );
    expect(html).toContain('Gemini 4 Hydrogen');
    expect(html).toContain('High');
    expect(html).toContain('Thinking effort');
    expect(html).toContain('Low');
    expect(html).toContain('Medium');
    expect(html).toContain('Extra High');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Paid Pro');
    expect(html).toContain('Gemini 4 Neon');
    expect(html).toContain('View Usage');
    expect(html).toContain('Upgrade to AI Ultra');
    expect(html).toContain('aria-label="Refresh models"');
  });

  it('shows 3 effort tiers for Gemini 3.8 Flash and fixed configuration reason for Carbon', () => {
    const flashHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={TEST_MODELS}
        selectedModelId="gemini-3.8-flash"
        selectedEffort="medium"
        defaultOpen
        onChange={() => {}}
      />
    );
    expect(flashHtml).toContain('Low');
    expect(flashHtml).toContain('Medium');
    expect(flashHtml).toContain('High');
    expect(flashHtml).not.toContain('Extra High');

    const carbonHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={TEST_MODELS}
        selectedModelId="gemini-4-carbon"
        selectedEffort="fixed"
        defaultOpen
        onChange={() => {}}
      />
    );
    expect(carbonHtml).toContain('Fixed configuration');
    expect(carbonHtml).toContain('disabled=""');
  });

  it('keeps model selector active with fallback catalog before live models load', () => {
    const emptyHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={[]}
        selectedModelId="gemini-4-hydrogen"
        selectedEffort="xhigh"
        defaultOpen
        onRefreshModels={() => {}}
        onChange={() => {}}
      />
    );
    expect(emptyHtml).toContain('Gemini 4 Hydrogen');
    expect(emptyHtml).toContain('Extra High');
    expect(emptyHtml).toContain('aria-label="Refresh models"');
  });
});
