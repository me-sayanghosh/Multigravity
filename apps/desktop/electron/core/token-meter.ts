import type { EffortLevel, TokenMeterSnapshot, WorkspaceRoot } from '@multigravity/shared';
import type {
  TaskRepository,
  UsageRepository,
  WorkspaceRootRepository,
} from '../db/repositories.js';
import type { EngineUsageSnapshot } from '../engine/adapter.js';
import type { AppEventBus } from './event-bus.js';

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function computeVariancePercent(estimated: number, reported: number): number {
  if (reported <= 0) return estimated <= 0 ? 0 : 100;
  return (Math.abs(estimated - reported) / reported) * 100;
}

interface TurnMeterState {
  folderWeights: Map<string, number>;
  interimUsage: EngineUsageSnapshot | null;
  recordedForTurn: boolean;
}

/**
 * Tracks live per-turn, per-folder-read, and per-account token usage (FR11)
 * and reconciles against engine-reported usage metrics.
 */
export class TokenMeterService {
  private readonly turns = new Map<string, TurnMeterState>();

  constructor(
    private readonly usageRepo: UsageRepository,
    private readonly tasks: TaskRepository,
    private readonly roots: WorkspaceRootRepository,
    private readonly bus: AppEventBus
  ) {}

  beginTurn(taskId: string): void {
    this.turns.set(taskId, {
      folderWeights: new Map(),
      interimUsage: null,
      recordedForTurn: false,
    });
  }

  recordToolRead(taskId: string, titleOrPath: string, outputText = ''): void {
    const state = this.ensureTurn(taskId);
    const attachedRoots = this.roots.listByTask(taskId);
    const matched = matchFolderRoot(titleOrPath, outputText, attachedRoots);
    if (!matched) return;
    const weight = Math.max(1, estimateTokens(outputText) || 25);
    state.folderWeights.set(matched, (state.folderWeights.get(matched) ?? 0) + weight);
  }

  recordInterimUsage(taskId: string, usage: EngineUsageSnapshot): void {
    const state = this.ensureTurn(taskId);
    state.interimUsage = usage;
  }

  commitTurnUsage(
    accountId: string,
    taskId: string,
    effort: EffortLevel,
    reported?: EngineUsageSnapshot
  ): void {
    const state = this.ensureTurn(taskId);
    if (state.recordedForTurn) return;
    const finalUsage = reported ?? state.interimUsage;
    if (!finalUsage) return;

    state.recordedForTurn = true;
    const attachedRoots = this.roots.listByTask(taskId);
    const allocations = allocateAcrossFolders(finalUsage, state.folderWeights, attachedRoots);

    for (const alloc of allocations) {
      const rec = this.usageRepo.record({
        accountId,
        taskId,
        tokensIn: alloc.tokensIn,
        tokensOut: alloc.tokensOut,
        thinkingTokens: alloc.thinkingTokens,
        cacheReadTokens: alloc.cacheReadTokens,
        effort,
        folderPath: alloc.folderPath,
      });
      this.bus.publish({ type: 'usage:recorded', usage: rec });
    }
  }

  getTaskSnapshot(taskId: string): TokenMeterSnapshot {
    const task = this.tasks.getById(taskId);
    const accountId = task?.accountId ?? '';
    const effort: EffortLevel = task?.effort ?? 'medium';

    const taskSum = this.usageRepo.summarizeByTask(taskId);
    const interim = this.turns.get(taskId);
    const extra = interim && !interim.recordedForTurn ? interim.interimUsage : null;

    const tokensIn = taskSum.tokensIn + (extra?.tokensIn ?? 0);
    const tokensOut = taskSum.tokensOut + (extra?.tokensOut ?? 0);
    const thinkingTokens = taskSum.thinkingTokens + (extra?.thinkingTokens ?? 0);
    const cacheReadTokens = taskSum.cacheReadTokens + (extra?.cacheReadTokens ?? 0);
    const taskTotalTokens = tokensIn + tokensOut + thinkingTokens;

    const accSum = accountId
      ? this.usageRepo.summarizeByAccount(accountId)
      : { tokensIn: 0, tokensOut: 0, thinkingTokens: 0, cacheReadTokens: 0, totalTokens: 0 };

    const folderBreakdown = this.usageRepo.summarizeByFolderForTask(taskId);

    return {
      accountId,
      taskId,
      effort,
      tokensIn,
      tokensOut,
      thinkingTokens,
      cacheReadTokens,
      taskTotalTokens,
      accountTotalTokens:
        accSum.totalTokens + (extra ? extra.tokensIn + extra.tokensOut + extra.thinkingTokens : 0),
      folderBreakdown,
    };
  }

  getAccountSummary(accountId: string) {
    return {
      accountId,
      ...this.usageRepo.summarizeByAccount(accountId),
    };
  }

  private ensureTurn(taskId: string): TurnMeterState {
    let state = this.turns.get(taskId);
    if (!state) {
      state = { folderWeights: new Map(), interimUsage: null, recordedForTurn: false };
      this.turns.set(taskId, state);
    }
    return state;
  }
}

function matchFolderRoot(
  titleOrPath: string,
  outputText: string,
  roots: readonly WorkspaceRoot[]
): string | null {
  if (roots.length === 0) return null;
  const hay = `${titleOrPath}\n${outputText}`.toLowerCase();
  for (const r of roots) {
    if (hay.includes(r.folderPath.toLowerCase())) {
      return r.folderPath;
    }
    const base = r.folderPath.split(/[\\/]/).filter(Boolean).pop()?.toLowerCase();
    if (base && hay.includes(base)) {
      return r.folderPath;
    }
  }
  return roots[0]?.folderPath ?? null;
}

function allocateAcrossFolders(
  usage: EngineUsageSnapshot,
  weights: ReadonlyMap<string, number>,
  roots: readonly WorkspaceRoot[]
): Array<{
  folderPath: string | null;
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
}> {
  const entries = Array.from(weights.entries());
  if (entries.length === 0) {
    return [
      {
        folderPath: roots[0]?.folderPath ?? null,
        tokensIn: usage.tokensIn,
        tokensOut: usage.tokensOut,
        thinkingTokens: usage.thinkingTokens,
        cacheReadTokens: usage.cacheReadTokens,
      },
    ];
  }

  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  let remIn = usage.tokensIn;
  let remOut = usage.tokensOut;
  let remThink = usage.thinkingTokens;
  let remCache = usage.cacheReadTokens;

  return entries.map(([folderPath, weight], idx) => {
    const isLast = idx === entries.length - 1;
    const share = weight / totalWeight;
    const tIn = isLast ? remIn : Math.round(usage.tokensIn * share);
    const tOut = isLast ? remOut : Math.round(usage.tokensOut * share);
    const tThink = isLast ? remThink : Math.round(usage.thinkingTokens * share);
    const tCache = isLast ? remCache : Math.round(usage.cacheReadTokens * share);
    remIn -= tIn;
    remOut -= tOut;
    remThink -= tThink;
    remCache -= tCache;
    return {
      folderPath,
      tokensIn: Math.max(0, tIn),
      tokensOut: Math.max(0, tOut),
      thinkingTokens: Math.max(0, tThink),
      cacheReadTokens: Math.max(0, tCache),
    };
  });
}
