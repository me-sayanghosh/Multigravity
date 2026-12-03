import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { EffortLevel, UsageRecord } from '@multigravity/shared';
import { queryAll, queryOne } from './sqlite.js';

interface UsageRow {
  id: string;
  account_id: string;
  task_id: string;
  tokens_in: number;
  tokens_out: number;
  thinking_tokens: number;
  cache_read_tokens: number;
  effort: EffortLevel;
  folder_path: string | null;
  timestamp: number;
}

function mapUsageRow(row: UsageRow): UsageRecord {
  return {
    id: row.id,
    accountId: row.account_id,
    taskId: row.task_id,
    tokensIn: row.tokens_in,
    tokensOut: row.tokens_out,
    thinkingTokens: row.thinking_tokens,
    cacheReadTokens: row.cache_read_tokens,
    effort: row.effort,
    folderPath: row.folder_path,
    timestamp: row.timestamp,
  };
}

export interface UsageSummary {
  tokensIn: number;
  tokensOut: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface FolderUsageSummary extends UsageSummary {
  folderPath: string;
}

export class UsageRepository {
  constructor(private readonly db: DatabaseSync) {}

  record(input: {
    id?: string;
    accountId: string;
    taskId: string;
    tokensIn: number;
    tokensOut: number;
    thinkingTokens?: number;
    cacheReadTokens?: number;
    effort: EffortLevel;
    folderPath?: string | null;
    timestamp?: number;
  }): UsageRecord {
    const id = input.id ?? randomUUID();
    const ts = input.timestamp ?? Date.now();
    const thinking = input.thinkingTokens ?? 0;
    const cacheRead = input.cacheReadTokens ?? 0;
    const folderPath = input.folderPath ?? null;
    this.db
      .prepare(
        `INSERT INTO usage_records
         (id, account_id, task_id, tokens_in, tokens_out, thinking_tokens, cache_read_tokens, effort, folder_path, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.accountId,
        input.taskId,
        input.tokensIn,
        input.tokensOut,
        thinking,
        cacheRead,
        input.effort,
        folderPath,
        ts
      );

    return {
      id,
      accountId: input.accountId,
      taskId: input.taskId,
      tokensIn: input.tokensIn,
      tokensOut: input.tokensOut,
      thinkingTokens: thinking,
      cacheReadTokens: cacheRead,
      effort: input.effort,
      folderPath,
      timestamp: ts,
    };
  }

  listByTask(taskId: string): UsageRecord[] {
    return queryAll<UsageRow>(
      this.db,
      'SELECT * FROM usage_records WHERE task_id = ? ORDER BY timestamp ASC',
      taskId
    ).map(mapUsageRow);
  }

  listByAccount(accountId: string, sinceTimestamp = 0): UsageRecord[] {
    return queryAll<UsageRow>(
      this.db,
      'SELECT * FROM usage_records WHERE account_id = ? AND timestamp >= ? ORDER BY timestamp DESC',
      accountId,
      sinceTimestamp
    ).map(mapUsageRow);
  }

  private summarizeWhere(whereClause: string, ...params: SQLInputValue[]): UsageSummary {
    const row = queryOne<{
      tokens_in: number;
      tokens_out: number;
      thinking_tokens: number;
      cache_read_tokens: number;
    }>(
      this.db,
      `SELECT
         COALESCE(SUM(tokens_in), 0) AS tokens_in,
         COALESCE(SUM(tokens_out), 0) AS tokens_out,
         COALESCE(SUM(thinking_tokens), 0) AS thinking_tokens,
         COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens
       FROM usage_records WHERE ${whereClause}`,
      ...params
    )!;
    return {
      tokensIn: row.tokens_in,
      tokensOut: row.tokens_out,
      thinkingTokens: row.thinking_tokens,
      cacheReadTokens: row.cache_read_tokens,
      totalTokens: row.tokens_in + row.tokens_out + row.thinking_tokens,
    };
  }

  summarizeByTask(taskId: string): UsageSummary {
    return this.summarizeWhere('task_id = ?', taskId);
  }

  summarizeByAccount(accountId: string, sinceTimestamp = 0): UsageSummary {
    return this.summarizeWhere('account_id = ? AND timestamp >= ?', accountId, sinceTimestamp);
  }

  summarizeByFolderForTask(taskId: string): FolderUsageSummary[] {
    const rows = queryAll<{
      folder_path: string;
      tokens_in: number;
      tokens_out: number;
      thinking_tokens: number;
      cache_read_tokens: number;
    }>(
      this.db,
      `SELECT
         COALESCE(folder_path, '(general)') AS folder_path,
         COALESCE(SUM(tokens_in), 0) AS tokens_in,
         COALESCE(SUM(tokens_out), 0) AS tokens_out,
         COALESCE(SUM(thinking_tokens), 0) AS thinking_tokens,
         COALESCE(SUM(cache_read_tokens), 0) AS cache_read_tokens
       FROM usage_records
       WHERE task_id = ?
       GROUP BY COALESCE(folder_path, '(general)')
       ORDER BY (COALESCE(SUM(tokens_in), 0) + COALESCE(SUM(tokens_out), 0) + COALESCE(SUM(thinking_tokens), 0)) DESC`,
      taskId
    );

    return rows.map((r) => ({
      folderPath: r.folder_path,
      tokensIn: r.tokens_in,
      tokensOut: r.tokens_out,
      thinkingTokens: r.thinking_tokens,
      cacheReadTokens: r.cache_read_tokens,
      totalTokens: r.tokens_in + r.tokens_out + r.thinking_tokens,
    }));
  }
}
