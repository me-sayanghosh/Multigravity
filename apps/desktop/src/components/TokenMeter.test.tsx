import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TokenMeter, formatTokenCount } from './TokenMeter';

describe('TokenMeter UI Widget (Step 081 / FR11)', () => {
  it('formats token counts cleanly and renders collapsed summary beside effort', () => {
    expect(formatTokenCount(420)).toBe('420');
    expect(formatTokenCount(1460)).toBe('1.5k');
    expect(formatTokenCount(1_250_000)).toBe('1.3M');

    const html = renderToStaticMarkup(
      <TokenMeter
        effort="xhigh"
        usage={{
          accountId: 'acc-1',
          taskId: 't-1',
          effort: 'xhigh',
          tokensIn: 1200,
          tokensOut: 300,
          thinkingTokens: 500,
          cacheReadTokens: 100,
          taskTotalTokens: 2000,
          accountTotalTokens: 5400,
          folderBreakdown: [],
        }}
      />
    );
    expect(html).toContain('Extra');
    expect(html).toContain('Task 2.0k');
    expect(html).toContain('Acct 5.4k');
  });

  it('renders expanded popover with token breakdown and per-folder usage', () => {
    const html = renderToStaticMarkup(
      <TokenMeter
        effort="high"
        defaultExpanded
        usage={{
          accountId: 'acc-1',
          taskId: 't-1',
          effort: 'high',
          tokensIn: 1500,
          tokensOut: 500,
          thinkingTokens: 200,
          cacheReadTokens: 400,
          taskTotalTokens: 2200,
          accountTotalTokens: 4400,
          folderBreakdown: [
            {
              folderPath: '/repo/api',
              tokensIn: 1200,
              tokensOut: 400,
              thinkingTokens: 150,
              cacheReadTokens: 300,
              totalTokens: 1750,
            },
            {
              folderPath: '/repo/ui',
              tokensIn: 300,
              tokensOut: 100,
              thinkingTokens: 50,
              cacheReadTokens: 100,
              totalTokens: 450,
            },
          ],
        }}
      />
    );
    expect(html).toContain('Folder-read breakdown');
    expect(html).toContain('/repo/api');
    expect(html).toContain('1.8k tokens');
    expect(html).toContain('/repo/ui');
    expect(html).toContain('450 tokens');
    expect(html).toContain('Cache Read');
  });

  it('supports controlled expanded mode with hidden trigger for View Usage menu integration', () => {
    const html = renderToStaticMarkup(
      <TokenMeter effort="high" expanded hideTrigger usage={null} />
    );
    expect(html).toContain('Token breakdown');
    expect(html).not.toContain('mg-token-meter-trigger');
  });
});
