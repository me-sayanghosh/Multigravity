import { randomUUID } from 'node:crypto';
import type { EngineEvent } from './adapter.js';
import { classifyAgyError } from './agy-adapter.js';

export function mapPermissionKind(
  rawKind: string | undefined,
  commandOrPath: string
): {
  kind: 'execute' | 'write' | 'delete' | 'outside_root' | 'other';
  riskLevel: 'medium' | 'high';
} {
  const lower = commandOrPath.toLowerCase();
  if (rawKind === 'delete' || /\b(rm\s+-rf|rm\s+|rmdir|unlink|del\s+)\b/.test(lower)) {
    return { kind: 'delete', riskLevel: 'high' };
  }
  if (rawKind === 'execute') {
    const highRisk = /\b(sudo|chmod|chown|mkfs|dd\s+|curl.*\|.*sh|git\s+push\s+--force)\b/.test(
      lower
    );
    return { kind: 'execute', riskLevel: highRisk ? 'high' : 'medium' };
  }
  if (rawKind === 'edit' || rawKind === 'write') {
    return { kind: 'write', riskLevel: 'medium' };
  }
  return { kind: 'other', riskLevel: 'medium' };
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
  const mapped = mapPermissionKind(rawKind, rawCommandOrPath);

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

export function parseStreamJsonLine(line: string): EngineEvent[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return [];
  }

  const eventType = obj['event'];
  if (eventType === 'init' && typeof obj['conversation_id'] === 'string') {
    return [{ type: 'session_ready', conversationId: obj['conversation_id'] }];
  }

  if (eventType === 'step_update') {
    const step = obj['step_update'] as Record<string, unknown> | undefined;
    if (!step) return [];
    const out: EngineEvent[] = [];
    if (typeof step['text_delta'] === 'string' && step['text_delta'].length > 0) {
      out.push({ type: 'text_delta', delta: step['text_delta'] });
    }
    if (step['step_type'] === 'tool') {
      const toolInfo = step['tool_info'] as
        { name?: string; output?: string; error?: unknown } | undefined;
      out.push({
        type: 'tool_call',
        toolCallId: `step-${String(step['step_index'] ?? randomUUID())}`,
        title:
          toolInfo?.name ?? (typeof step['tool_name'] === 'string' ? step['tool_name'] : 'tool'),
        status: toolInfo?.error ? 'failed' : step['state'] === 'DONE' ? 'done' : 'running',
        output: toolInfo?.output,
      });
    }
    return out;
  }

  if (eventType === 'result') {
    const res = obj['result'] as Record<string, unknown> | undefined;
    if (!res) return [];
    const status = String(res['status'] ?? 'SUCCESS');
    const errorMsg = typeof res['error'] === 'string' ? res['error'] : '';
    if (status === 'ERROR' && errorMsg) {
      const cls = classifyAgyError(undefined, errorMsg);
      if (cls === 'auth_required') return [{ type: 'auth_required', message: errorMsg }];
      if (cls === 'quota_hit') return [{ type: 'quota_hit', message: errorMsg }];
      return [{ type: 'error', code: 'STREAM_ERROR', message: errorMsg }];
    }
    const usageObj = res['usage'] as Record<string, unknown> | undefined;
    return [
      {
        type: 'turn_done',
        stopReason: status === 'SUCCESS' ? 'end_turn' : status.toLowerCase(),
        usage: usageObj
          ? {
              tokensIn: Number(usageObj['input_tokens'] ?? 0),
              tokensOut: Number(usageObj['output_tokens'] ?? 0),
              thinkingTokens: Number(usageObj['thinking_tokens'] ?? 0),
              cacheReadTokens: Number(usageObj['cache_read_tokens'] ?? 0),
              totalTokens: Number(usageObj['total_tokens'] ?? 0),
            }
          : undefined,
      },
    ];
  }

  return [];
}
