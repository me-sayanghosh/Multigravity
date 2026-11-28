import type { Message } from '@multigravity/shared';
import type { MessageRepository } from '../db/repositories.js';
import { redactSecrets } from '../engine/profile-manager.js';
import type { AppEventBus } from './event-bus.js';
import { estimateTokens } from './token-meter.js';

export interface CompactionPolicy {
  maxMessages: number;
  maxEstimatedTokens: number;
  keepRecentCount: number;
}

export const DEFAULT_COMPACTION_POLICY: CompactionPolicy = {
  maxMessages: 40,
  maxEstimatedTokens: 12_000,
  keepRecentCount: 10,
};

export function estimateHistoryTokens(messages: readonly Message[]): number {
  return messages.reduce((sum, msg) => sum + estimateTokens(msg.content), 0);
}

export function buildLocalCompactionSummary(olderMessages: readonly Message[]): string {
  const userGoals = olderMessages
    .filter((m) => m.role === 'user')
    .slice(-5)
    .map((m) => `- User: ${redactSecrets(m.content).replace(/\s+/g, ' ').slice(0, 140)}`);
  const assistantNotes = olderMessages
    .filter((m) => m.role === 'assistant')
    .slice(-4)
    .map((m) => `- Outcome: ${redactSecrets(m.content).replace(/\s+/g, ' ').slice(0, 160)}`);
  const approvalsCount = olderMessages.filter((m) => m.role === 'approval').length;

  const lines = [
    `[Compacted summary of ${olderMessages.length} earlier messages]`,
    ...userGoals,
    ...assistantNotes,
  ];
  if (approvalsCount > 0) {
    lines.push(`- Approval checkpoints recorded: ${approvalsCount}`);
  }
  return lines.join('\n');
}

export interface CompactionResult {
  compacted: boolean;
  beforeTokens: number;
  afterTokens: number;
  removedCount: number;
  keptCount: number;
}

/**
 * Automatically compacts older conversation turns when turn/token thresholds
 * are exceeded while preserving recent turns verbatim.
 */
export class ChatCompactionService {
  constructor(
    private readonly messages: MessageRepository,
    private readonly bus: AppEventBus,
    private readonly policy: CompactionPolicy = DEFAULT_COMPACTION_POLICY
  ) {}

  async compactIfNeeded(
    accountId: string,
    taskId: string,
    engineSummarizer?: (transcript: string) => Promise<string>
  ): Promise<CompactionResult> {
    const all = this.messages.listByTask(taskId);
    const beforeTokens = estimateHistoryTokens(all);

    if (all.length <= this.policy.maxMessages && beforeTokens <= this.policy.maxEstimatedTokens) {
      return {
        compacted: false,
        beforeTokens,
        afterTokens: beforeTokens,
        removedCount: 0,
        keptCount: all.length,
      };
    }

    const keepCount = Math.min(this.policy.keepRecentCount, Math.max(1, all.length - 1));
    const splitIndex = all.length - keepCount;
    if (splitIndex <= 1) {
      return {
        compacted: false,
        beforeTokens,
        afterTokens: beforeTokens,
        removedCount: 0,
        keptCount: all.length,
      };
    }

    const older = all.slice(0, splitIndex);
    const recent = all.slice(splitIndex);

    let summaryText: string;
    if (engineSummarizer) {
      try {
        const transcript = older.map((m) => `[${m.role}] ${redactSecrets(m.content)}`).join('\n');
        const generated = await engineSummarizer(transcript);
        summaryText = `[Compacted summary of ${older.length} earlier messages]\n${redactSecrets(generated.trim())}`;
      } catch {
        summaryText = buildLocalCompactionSummary(older);
      }
    } else {
      summaryText = buildLocalCompactionSummary(older);
    }

    const oldestKeptTs = recent[0]?.timestamp ?? Date.now();
    const summaryTs = Math.max(0, oldestKeptTs - 1);

    const summaryMsg = this.messages.replaceWithCompactedSummary(
      taskId,
      older.map((m) => m.id),
      {
        content: summaryText,
        metadata: { compactedCount: older.length },
        timestamp: summaryTs,
      }
    );

    const remaining = this.messages.listByTask(taskId);
    const afterTokens = estimateHistoryTokens(remaining);
    this.bus.publish({ type: 'message:added', accountId, message: summaryMsg });

    return {
      compacted: true,
      beforeTokens,
      afterTokens,
      removedCount: older.length,
      keptCount: recent.length,
    };
  }
}
