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
    variantIds: {},
  },
];

describe('ModelAndEffortPicker (FR4)', () => {
  it('shows Low, Medium, High, and Extra for Gemini 4 Hydrogen and disables unavailable models', () => {
    const html = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={TEST_MODELS}
        selectedModelId="gemini-4-hydrogen"
        selectedEffort="medium"
        onChange={() => {}}
      />
    );
    expect(html).toContain('Low');
    expect(html).toContain('Medium');
    expect(html).toContain('High');
    expect(html).toContain('Extra');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Gemini 4 Neon (Unavailable on plan)');
  });

  it('shows 3 effort tiers for Gemini 3.8 Flash and disables effort with reason for Carbon', () => {
    const flashHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={TEST_MODELS}
        selectedModelId="gemini-3.8-flash"
        selectedEffort="medium"
        onChange={() => {}}
      />
    );
    expect(flashHtml).toContain('Low');
    expect(flashHtml).toContain('Medium');
    expect(flashHtml).toContain('High');
    expect(flashHtml).not.toContain('>Extra<');

    const carbonHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={TEST_MODELS}
        selectedModelId="gemini-4-carbon"
        selectedEffort="fixed"
        onChange={() => {}}
      />
    );
    expect(carbonHtml).toContain('Fixed configuration');
    expect(carbonHtml).toContain('disabled=""');
  });

  it('keeps model selector and Low/Medium/High/Extra active before live models load and renders refresh button', () => {
    const emptyHtml = renderToStaticMarkup(
      <ModelAndEffortPicker
        models={[]}
        selectedModelId="gemini-4-hydrogen"
        selectedEffort="xhigh"
        onRefreshModels={() => {}}
        onChange={() => {}}
      />
    );
    expect(emptyHtml).toContain('Gemini 4 Hydrogen');
    expect(emptyHtml).toContain('aria-label="Refresh models"');
    expect(emptyHtml).toContain('Extra');
    expect(emptyHtml).not.toContain(
      '<select aria-label="Model" class="mg-select mg-select--ghost" disabled=""'
    );
  });
});
