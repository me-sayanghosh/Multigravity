import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL_ID,
  getEffortLabel,
  getEffortMenuLabel,
  parseAgyModelsList,
  resolveDefaultNewTaskEffort,
  resolveModelVariantId,
} from './models.js';

const SAMPLE_AGY_MODELS = [
  'gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)',
  'gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)',
  'gemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)',
  'gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)',
  'gemini-3.8-flash-high\tGemini 3.8 Flash (High)',
  'gemini-3.8-flash-medium\tGemini 3.8 Flash (Medium)',
  'gemini-3.8-flash-low\tGemini 3.8 Flash (Low)',
  'gemini-4-carbon\tGemini 4 Carbon (Orchestrator)',
  'claude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)',
  'gpt-oss-120b-medium\tGPT-OSS 120B (Medium)',
].join('\n');

describe('model and effort catalog', () => {
  it('maps xhigh to Extra UI label and Extra High menu label', () => {
    expect(getEffortLabel('xhigh')).toBe('Extra');
    expect(getEffortMenuLabel('xhigh')).toBe('Extra High');
    expect(getEffortLabel('medium')).toBe('Medium');
    expect(getEffortMenuLabel('medium')).toBe('Medium');
  });

  it('parses Hydrogen with 4 tiers defaulting new tasks to medium', () => {
    const models = parseAgyModelsList(SAMPLE_AGY_MODELS);
    const hydrogen = models.find((m) => m.baseId === 'gemini-4-hydrogen');
    expect(hydrogen).toBeDefined();
    expect(hydrogen?.adjustable).toBe(true);
    expect(hydrogen?.supportedEfforts).toEqual(['low', 'medium', 'high', 'xhigh']);
    expect(hydrogen?.defaultNewTaskEffort).toBe('medium');
    expect(resolveModelVariantId(hydrogen!, 'xhigh')).toBe('gemini-4-hydrogen-xhigh');
  });

  it('marks Carbon orchestrator and single-variant models as fixed with disabled reason', () => {
    const models = parseAgyModelsList(SAMPLE_AGY_MODELS);
    const carbon = models.find((m) => m.baseId === 'gemini-4-carbon');
    const gpt = models.find((m) => m.baseId === 'gpt-oss-120b');

    expect(carbon?.adjustable).toBe(false);
    expect(carbon?.supportedEfforts).toEqual(['fixed']);
    expect(carbon?.disabledEffortReason).toBeTruthy();

    expect(gpt?.adjustable).toBe(false);
    expect(gpt?.supportedEfforts).toEqual(['fixed']);
    expect(resolveModelVariantId(gpt!, 'fixed')).toBe('gpt-oss-120b-medium');
  });

  it('prefers medium for new tasks when available', () => {
    expect(DEFAULT_MODEL_ID).toBe('gemini-4-hydrogen');
    expect(resolveDefaultNewTaskEffort(['low', 'medium', 'high'])).toBe('medium');
    expect(resolveDefaultNewTaskEffort(['high'])).toBe('high');
    expect(resolveDefaultNewTaskEffort(['fixed'])).toBe('fixed');
  });
});
