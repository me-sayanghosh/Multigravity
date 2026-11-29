import { describe, expect, it } from 'vitest';
import {
  parseAcpNotification,
  parseAcpPermissionParams,
  parseStreamJsonLine,
} from './stream-parser.js';

describe('ACP and stream-json parsers', () => {
  it('translates ACP session/update notifications into typed EngineEvents', () => {
    expect(
      parseAcpNotification({
        update: { sessionUpdate: 'agent_message_chunk', content: { text: 'Hello ' } },
      })
    ).toEqual({ type: 'text_delta', delta: 'Hello ' });

    const toolEv = parseAcpNotification({
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'tc-1',
        title: 'npm test',
        status: 'completed',
      },
    });
    expect(toolEv).toMatchObject({ type: 'tool_call', toolCallId: 'tc-1', status: 'done' });

    const usageEv = parseAcpNotification({
      update: {
        sessionUpdate: 'usage_update',
        usage: {
          inputTokens: 100,
          outputTokens: 20,
          thoughtTokens: 5,
          cachedReadTokens: 40,
          totalTokens: 120,
        },
      },
    });
    expect(usageEv).toEqual({
      type: 'usage',
      usage: {
        tokensIn: 100,
        tokensOut: 20,
        thinkingTokens: 5,
        cacheReadTokens: 40,
        totalTokens: 120,
      },
    });
  });

  it('classifies dangerous delete/sudo permission requests as high risk', () => {
    const req = parseAcpPermissionParams(
      { toolCall: { title: 'rm -rf ./dist', kind: 'execute' } },
      'req-1'
    );
    expect(req.request.kind).toBe('delete');
    expect(req.request.riskLevel).toBe('high');
  });

  it('parses stream-json init, step_update, result, and quota_hit errors cleanly', () => {
    expect(
      parseStreamJsonLine(JSON.stringify({ event: 'init', conversation_id: 'conv-1' }))
    ).toEqual([{ type: 'session_ready', conversationId: 'conv-1' }]);

    expect(
      parseStreamJsonLine(
        JSON.stringify({
          event: 'step_update',
          step_update: {
            step_index: 2,
            state: 'ACTIVE',
            step_type: 'agent_response',
            text_delta: 'hi',
          },
        })
      )
    ).toEqual([{ type: 'text_delta', delta: 'hi' }]);

    expect(
      parseStreamJsonLine(
        JSON.stringify({
          event: 'result',
          result: { status: 'ERROR', error: 'Quota limit reached for account' },
        })
      )
    ).toEqual([{ type: 'quota_hit', message: 'Quota limit reached for account' }]);

    expect(parseStreamJsonLine('not-valid-json')).toEqual([]);
  });

  it('parses real agy acp rawOutput, content fallback, used/size usage_update, and rawInput.CommandLine permissions', () => {
    const toolEv = parseAcpNotification({
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call_123',
        title: 'ls -la',
        status: 'completed',
        rawOutput: { output: 'package.json\nsrc', exit_code: 0 },
      },
    });
    expect(toolEv).toEqual({
      type: 'tool_call',
      toolCallId: 'call_123',
      title: 'ls -la',
      status: 'done',
      output: 'package.json\nsrc',
    });

    const contentFallbackEv = parseAcpNotification({
      update: {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call_456',
        title: 'cat file',
        status: 'completed',
        content: [{ type: 'content', content: { type: 'text', text: 'fallback text' } }],
      },
    });
    expect(contentFallbackEv).toMatchObject({ type: 'tool_call', output: 'fallback text' });

    expect(
      parseAcpNotification({
        update: { sessionUpdate: 'usage_update', used: 11610, size: 1048576 },
      })
    ).toEqual({
      type: 'usage',
      usage: {
        tokensIn: 11610,
        tokensOut: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        totalTokens: 11610,
      },
    });

    const permEv = parseAcpPermissionParams(
      {
        toolCall: {
          title: 'ls -la',
          kind: 'execute',
          rawInput: { CommandLine: 'sudo rm -rf /tmp/x' },
        },
      },
      'perm-1'
    );
    expect(permEv.request.kind).toBe('delete');
    expect(permEv.request.riskLevel).toBe('high');
    expect(permEv.request.commandOrPath).toBe('sudo rm -rf /tmp/x');
  });
});
