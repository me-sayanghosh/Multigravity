import { performance } from 'node:perf_hooks';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AppEvent, Message } from '@multigravity/shared';
import { useAppStore } from '../store/appStore';
import { MessageStream, computeVisibleWindow } from './MessageStream';

describe('MessageStream virtualization and 6-stream throughput', () => {
  it('bounds rendered DOM window on large message histories', () => {
    const win = computeVisibleWindow(5000, 10000, 600, 80, 6);
    expect(win.endIndex - win.startIndex).toBeLessThan(30);
    expect(win.topSpacerPx).toBeGreaterThan(0);
    expect(win.bottomSpacerPx).toBeGreaterThan(0);
  });

  it('keeps batched 6-agent streaming + virtualized rendering well under 100ms', () => {
    const messages: Message[] = Array.from({ length: 2000 }, (_, i) => ({
      id: `m-${i}`,
      taskId: 't-1',
      role: i % 3 === 0 ? 'tool' : 'assistant',
      content: `Line ${i}: streaming agent log output`,
      timestamp: i,
    }));

    useAppStore.getState().reset();
    const events: AppEvent[] = [];
    for (let acc = 1; acc <= 6; acc++) {
      for (let i = 0; i < 100; i++) {
        events.push({
          type: 'message:delta',
          accountId: `acc-${acc}`,
          taskId: `t-${acc}`,
          messageId: `msg-${acc}`,
          delta: `token-${i} `,
          timestamp: i,
        });
      }
    }

    const t0 = performance.now();
    useAppStore.getState().applyEventBatch(events);
    const html = renderToStaticMarkup(<MessageStream accountLabel="Work" messages={messages} />);
    const elapsedMs = performance.now() - t0;

    expect(html).toContain('Line 1999');
    expect(html).not.toContain('Line 0:');
    expect(elapsedMs).toBeLessThan(100);
  });
});
