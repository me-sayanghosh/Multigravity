import { describe, expect, it } from 'vitest';
import { MockEngineAdapter } from './mock-adapter.js';
import { ModelCatalogService, mergeAccountModelsWithCatalog } from './model-catalog.js';

describe('ModelCatalogService', () => {
  it('marks plan-available models active and grey-outs unavailable known models', () => {
    const merged = mergeAccountModelsWithCatalog([
      {
        baseId: 'gemini-4-hydrogen',
        displayName: 'Gemini 4 Hydrogen',
        adjustable: true,
        supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
        defaultNewTaskEffort: 'medium',
        available: true,
        variantIds: {
          low: 'gemini-4-hydrogen-low',
          medium: 'gemini-4-hydrogen-medium',
          high: 'gemini-4-hydrogen-high',
          xhigh: 'gemini-4-hydrogen-xhigh',
        },
      },
    ]);

    const hydrogen = merged.find((m) => m.baseId === 'gemini-4-hydrogen');
    const neon = merged.find((m) => m.baseId === 'gemini-4-neon');
    const carbon = merged.find((m) => m.baseId === 'gemini-4-carbon');

    expect(hydrogen?.available).toBe(true);
    expect(hydrogen?.isNew).toBe(true);
    expect(neon?.available).toBe(false);
    expect(neon?.planTier).toBe('paid_pro');
    expect(carbon?.available).toBe(false);
    expect(carbon?.adjustable).toBe(false);
    expect(carbon?.planTier).toBe('paid_pro');
  });

  it('caches fetched per-account models and evicts on demand', async () => {
    const svc = new ModelCatalogService(new MockEngineAdapter());
    const first = await svc.getOrFetch('acc-1', '/tmp/p1');
    const second = await svc.getOrFetch('acc-1', '/tmp/p1');
    expect(first).toBe(second);
    svc.evict('acc-1');
    const third = await svc.getOrFetch('acc-1', '/tmp/p1');
    expect(third).not.toBe(first);
  });

  it('does not cache empty model list permanently when CLI returns nothing', async () => {
    const adapter = new MockEngineAdapter();
    let calls = 0;
    adapter.listModels = async () => {
      calls += 1;
      return calls === 1
        ? []
        : [
            {
              baseId: 'gemini-4-hydrogen',
              displayName: 'Gemini 4 Hydrogen',
              adjustable: true,
              supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
              defaultNewTaskEffort: 'medium',
              available: true,
              variantIds: {},
            },
          ];
    };
    const svc = new ModelCatalogService(adapter);
    const first = await svc.getOrFetch('acc-empty', '/tmp/p-empty');
    expect(first.every((m) => !m.available)).toBe(true);
    const second = await svc.getOrFetch('acc-empty', '/tmp/p-empty');
    expect(second.some((m) => m.available)).toBe(true);
  });
});
