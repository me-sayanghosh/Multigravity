import { performance } from 'node:perf_hooks';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AppEvent, Message } from '@multigravity/shared';
import { MessageStream } from './components/MessageStream';
import { useAppStore } from './store/appStore';

describe('UI NFR Benchmark (Step 069)', () => {
  it('keeps UI store batching + virtualized MessageStream render under 100ms across 6 rapid agent streams', () => {
    useAppStore.getState().reset();
    const events: AppEvent[] = [];
    for (let acc = 1; acc <= 6; acc++) {
      for (let i = 0; i < 1000; i++) {
        events.push({
          type: 'message:delta',
          accountId: `acc-${acc}`,
          taskId: `t-${acc}`,
          messageId: `msg-${acc}`,
          delta: `chunk-${i} `,
          timestamp: i,
        });
      }
    }

    const messages: Message[] = Array.from({ length: 6000 }, (_, i) => ({
      id: `m-${i}`,
      taskId: 't-1',
      role: i % 4 === 0 ? 'tool' : 'assistant',
      content: `Line ${i}: rapid parallel streaming line`,
      timestamp: i,
    }));

    const t0 = performance.now();
    useAppStore.getState().applyEventBatch(events);
    const html = renderToStaticMarkup(<MessageStream accountLabel="Bench" messages={messages} />);
    const renderMs = performance.now() - t0;

    expect(html).toContain('Line 5999');
    expect(renderMs).toBeLessThan(100);
  });
});
