import type { EffortLevel } from './entities.js';

export const DEFAULT_MODEL_ID = 'gemini-4-hydrogen';

export type AdjustableEffortLevel = Exclude<EffortLevel, 'fixed'>;

export interface EffortOptionMeta {
  level: EffortLevel;
  label: string;
  menuLabel: string;
  cliFlagValue: string | null;
}

export const EFFORT_META: Record<EffortLevel, EffortOptionMeta> = {
  low: { level: 'low', label: 'Low', menuLabel: 'Low', cliFlagValue: 'low' },
  medium: { level: 'medium', label: 'Medium', menuLabel: 'Medium', cliFlagValue: 'medium' },
  high: { level: 'high', label: 'High', menuLabel: 'High', cliFlagValue: 'high' },
  xhigh: { level: 'xhigh', label: 'Extra', menuLabel: 'Extra High', cliFlagValue: 'xhigh' },
  fixed: { level: 'fixed', label: 'Fixed', menuLabel: 'Fixed', cliFlagValue: null },
};

export type ModelPlanTier = 'standard' | 'paid_pro' | 'paid_ultra';

export interface ModelDescriptor {
  baseId: string;
  displayName: string;
  adjustable: boolean;
  supportedEfforts: EffortLevel[];
  defaultNewTaskEffort: EffortLevel;
  disabledEffortReason?: string;
  available: boolean;
  isNew?: boolean;
  planTier?: ModelPlanTier;
  variantIds: Partial<Record<EffortLevel, string>>;
}

const EFFORT_ORDER: readonly EffortLevel[] = ['low', 'medium', 'high', 'xhigh'];
const SUFFIX_RE = /-(low|medium|high|xhigh)$/i;

export function getEffortLabel(effort: EffortLevel): string {
  return EFFORT_META[effort].label;
}

export function getEffortMenuLabel(effort: EffortLevel): string {
  return EFFORT_META[effort].menuLabel;
}

export function isFixedOrchestratorModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return (
    lower.includes('orchestrator') ||
    lower.includes('carbon') ||
    lower.includes('argon') ||
    lower.includes('claude-')
  );
}

/**
 * Selects the default effort for a newly created task:
 * Medium where available to limit token usage (PRD p. 8), otherwise highest/fixed.
 */
export function resolveDefaultNewTaskEffort(supportedEfforts: readonly EffortLevel[]): EffortLevel {
  if (supportedEfforts.includes('medium')) return 'medium';
  if (supportedEfforts.includes('high')) return 'high';
  return supportedEfforts[0] ?? 'fixed';
}

/**
 * Resolves the concrete CLI/ACP variant model ID for a base model + effort pair.
 */
export function resolveModelVariantId(model: ModelDescriptor, effort: EffortLevel): string {
  if (!model.adjustable) {
    return model.variantIds.fixed ?? model.baseId;
  }
  return model.variantIds[effort] ?? model.variantIds[model.defaultNewTaskEffort] ?? model.baseId;
}

const ANSI_CSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');

/**
 * Parses raw `agy models` stdout (tab- or space-delimited) into grouped ModelDescriptors.
 */
export function parseAgyModelsList(rawOutput: string): ModelDescriptor[] {
  const cleaned = rawOutput
    .replace(ANSI_CSI_RE, '')
    .replace(/\r[^\n]*\r/g, '\n')
    .replace(/[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s*Fetching available models\.\.\./g, '')
    .replace(/\r/g, '\n');

  const entries: Array<{ id: string; label: string }> = [];
  for (const line of cleaned.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([a-z0-9._-]+)(?:\t+|\s{2,})(.+)$/i);
    if (!match || !match[1] || !match[2]) continue;
    entries.push({ id: match[1], label: match[2].trim() });
  }

  const grouped = new Map<string, ModelDescriptor>();

  for (const entry of entries) {
    const suffixMatch = entry.id.match(SUFFIX_RE);
    const rawSuffix = suffixMatch?.[1]?.toLowerCase() as AdjustableEffortLevel | undefined;
    const isFixed = !rawSuffix || isFixedOrchestratorModel(entry.id);
    const baseId = rawSuffix && !isFixed ? entry.id.replace(SUFFIX_RE, '') : entry.id;
    const baseLabel = isFixed
      ? entry.label
      : entry.label.replace(/\s*\((Low|Medium|High|XHigh|Extra)\)\s*$/i, '').trim();

    let desc = grouped.get(baseId);
    if (!desc) {
      desc = {
        baseId,
        displayName: baseLabel,
        adjustable: !isFixed,
        supportedEfforts: isFixed ? ['fixed'] : [],
        defaultNewTaskEffort: 'fixed',
        disabledEffortReason: isFixed
          ? 'Fixed configuration — effort level is managed automatically by this model.'
          : undefined,
        available: true,
        variantIds: {},
      };
      grouped.set(baseId, desc);
    }

    if (isFixed) {
      desc.variantIds.fixed = entry.id;
    } else if (rawSuffix) {
      if (!desc.supportedEfforts.includes(rawSuffix)) {
        desc.supportedEfforts.push(rawSuffix);
      }
      desc.variantIds[rawSuffix] = entry.id;
    }
  }

  for (const desc of grouped.values()) {
    if (desc.adjustable) {
      desc.supportedEfforts.sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));
      if (desc.supportedEfforts.length <= 1) {
        const only = desc.supportedEfforts[0];
        const variantId = only ? desc.variantIds[only] : undefined;
        desc.adjustable = false;
        desc.supportedEfforts = ['fixed'];
        desc.variantIds = { fixed: variantId ?? desc.baseId };
        desc.disabledEffortReason = 'Only one preset configuration is offered for this model.';
      }
    }
    desc.defaultNewTaskEffort = resolveDefaultNewTaskEffort(desc.supportedEfforts);
  }

  return Array.from(grouped.values());
}
