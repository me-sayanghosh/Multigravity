import type { ModelDescriptor } from '@multigravity/shared';
import type { IAgentEngineAdapter } from './adapter.js';

export const KNOWN_CATALOG_MODELS: readonly ModelDescriptor[] = [
  {
    baseId: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
    defaultNewTaskEffort: 'medium',
    available: false,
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
  {
    baseId: 'gemini-4-carbon',
    displayName: 'Gemini 4 Carbon (Orchestrator)',
    adjustable: false,
    supportedEfforts: ['fixed'],
    defaultNewTaskEffort: 'fixed',
    disabledEffortReason: 'Fixed configuration — Orchestrator planner/executor model.',
    available: false,
    variantIds: {},
  },
  {
    baseId: 'gemini-4-argon',
    displayName: 'Gemini 4 Argon (Orchestrator)',
    adjustable: false,
    supportedEfforts: ['fixed'],
    defaultNewTaskEffort: 'fixed',
    disabledEffortReason: 'Fixed configuration — Orchestrator planner/executor model.',
    available: false,
    variantIds: {},
  },
  {
    baseId: 'gemini-3.8-flash',
    displayName: 'Gemini 3.8 Flash',
    adjustable: true,
    supportedEfforts: ['low', 'medium', 'high'],
    defaultNewTaskEffort: 'medium',
    available: false,
    variantIds: {},
  },
];

export function mergeAccountModelsWithCatalog(
  accountModels: readonly ModelDescriptor[],
  baselineCatalog: readonly ModelDescriptor[] = KNOWN_CATALOG_MODELS
): ModelDescriptor[] {
  const byId = new Map<string, ModelDescriptor>();
  for (const model of accountModels) {
    byId.set(model.baseId, { ...model, available: true });
  }
  for (const known of baselineCatalog) {
    if (!byId.has(known.baseId)) {
      byId.set(known.baseId, { ...known, available: false });
    }
  }
  return Array.from(byId.values());
}

export class ModelCatalogService {
  private readonly cache = new Map<string, ModelDescriptor[]>();

  constructor(private readonly adapter: IAgentEngineAdapter) {}

  async refresh(accountId: string, profileFolder: string): Promise<ModelDescriptor[]> {
    const live = await this.adapter.listModels(profileFolder);
    const merged = mergeAccountModelsWithCatalog(live);
    if (live.length > 0) {
      this.cache.set(accountId, merged);
    }
    return merged;
  }

  async getOrFetch(accountId: string, profileFolder: string): Promise<ModelDescriptor[]> {
    const cached = this.cache.get(accountId);
    if (cached) return cached;
    return this.refresh(accountId, profileFolder);
  }

  evict(accountId: string): void {
    this.cache.delete(accountId);
  }
}
