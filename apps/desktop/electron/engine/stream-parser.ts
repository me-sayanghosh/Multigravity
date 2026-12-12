import { randomUUID } from 'node:crypto';
import type { ApprovalRequestPayload } from '@multigravity/shared';
import { assessApprovalRisk } from '../core/approval-manager.js';
import type { EngineEvent } from './adapter.js';

function normalizeRawPermissionKind(rawKind: string | undefined): ApprovalRequestPayload['kind'] {
  if (rawKind === 'delete') return 'delete';
  if (rawKind === 'execute') return 'execute';
  if (rawKind === 'edit' || rawKind === 'write') return 'write';
  return 'other';
}

export function parseAcpNotification(params: Record<string, unknown>): EngineEvent | null {
  const upd = params['update'] as Record<string, unknown> | undefined;
  if (!upd || typeof upd['sessionUpdate'] !== 'string') return null;

  const kind = upd['sessionUpdate'];
  if (kind === 'agent_message_chunk') {
    const content = upd['content'] as { text?: unknown } | undefined;
    if (typeof content?.text === 'string' && content.text.length > 0) {
      return { type: 'text_delta', delta: content.text };
    }
    return null;
  }

  if (kind === 'tool_call' || kind === 'tool_call_update') {
    const rawStatus = typeof upd['status'] === 'string' ? upd['status'] : 'running';
    const status =
      rawStatus === 'completed' || rawStatus === 'done'
        ? 'done'
        : rawStatus === 'failed' || rawStatus === 'error'
          ? 'failed'
          : 'running';

    const rawOutput = upd['rawOutput'] as { output?: unknown } | undefined;
    const contentArr = Array.isArray(upd['content'])
      ? (upd['content'] as Array<{ content?: { text?: unknown } }>)
      : [];
    const firstContentText =
      typeof contentArr[0]?.content?.text === 'string' ? contentArr[0].content.text : undefined;
    const output =
      typeof upd['output'] === 'string'
        ? upd['output']
        : typeof rawOutput?.output === 'string'
          ? rawOutput.output
          : firstContentText;

    return {
      type: 'tool_call',
      toolCallId: typeof upd['toolCallId'] === 'string' ? upd['toolCallId'] : randomUUID(),
      title: typeof upd['title'] === 'string' ? upd['title'] : 'Tool execution',
      status,
      output,
    };
  }

  if (kind === 'usage_update') {
    const usage = upd['usage'] as Record<string, unknown> | undefined;
    if (usage) {
      return {
        type: 'usage',
        usage: {
          tokensIn: Number(usage['inputTokens'] ?? 0),
          tokensOut: Number(usage['outputTokens'] ?? 0),
          thinkingTokens: Number(usage['thoughtTokens'] ?? 0),
          cacheReadTokens: Number(usage['cachedReadTokens'] ?? 0),
          totalTokens: Number(usage['totalTokens'] ?? 0),
        },
      };
    }
    if (typeof upd['used'] === 'number') {
      return {
        type: 'usage',
        usage: {
          tokensIn: upd['used'],
          tokensOut: 0,
          thinkingTokens: 0,
          cacheReadTokens: 0,
          totalTokens: upd['used'],
        },
      };
    }
    return null;
  }

  return null;
}

export function parseAcpPermissionParams(
  params: Record<string, unknown>,
  requestId: string = randomUUID()
): Extract<EngineEvent, { type: 'permission_request' }> {
  const toolCall = (params['toolCall'] ?? {}) as {
    title?: unknown;
    kind?: unknown;
    rawInput?: { CommandLine?: unknown; TargetFile?: unknown; Path?: unknown };
  };
  const title = typeof toolCall.title === 'string' ? toolCall.title : 'Tool permission requested';
  const rawCommandOrPath =
    typeof toolCall.rawInput?.CommandLine === 'string'
      ? toolCall.rawInput.CommandLine
      : typeof toolCall.rawInput?.TargetFile === 'string'
        ? toolCall.rawInput.TargetFile
        : typeof toolCall.rawInput?.Path === 'string'
          ? toolCall.rawInput.Path
          : title;
  const rawKind = typeof toolCall.kind === 'string' ? toolCall.kind : undefined;
  const mapped = assessApprovalRisk(normalizeRawPermissionKind(rawKind), rawCommandOrPath);

  return {
    type: 'permission_request',
    request: {
      id: requestId,
      title,
      kind: mapped.kind,
      riskLevel: mapped.riskLevel,
      commandOrPath: rawCommandOrPath,
      createdAt: Date.now(),
    },
  };
}
