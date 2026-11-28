import { useState } from 'react';
import { ChevronDown, Cpu } from 'lucide-react';
import { EFFORT_META, type EffortLevel, type TokenMeterSnapshot } from '@multigravity/shared';

export function formatTokenCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return String(Math.max(0, Math.round(count)));
}

interface TokenMeterProps {
  effort: EffortLevel;
  usage: TokenMeterSnapshot | null;
  accountTotalFallback?: number;
  defaultExpanded?: boolean;
}

export function TokenMeter({
  effort,
  usage,
  accountTotalFallback = 0,
  defaultExpanded = false,
}: TokenMeterProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const taskTokens = usage?.taskTotalTokens ?? 0;
  const accountTokens = usage?.accountTotalTokens ?? accountTotalFallback;
  const effortLabel = EFFORT_META[effort]?.label ?? effort;

  return (
    <div className="mg-token-meter" role="region" aria-label="Token usage meter">
      <button
        type="button"
        className="mg-btn mg-token-meter-trigger"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <Cpu size={13} aria-hidden="true" />
        <span>
          <strong>{effortLabel}</strong> · Task {formatTokenCount(taskTokens)} · Acct{' '}
          {formatTokenCount(accountTokens)}
        </span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="mg-token-popover" role="group" aria-label="Token breakdown">
          <div className="mg-token-grid">
            <span>Input</span>
            <span>{formatTokenCount(usage?.tokensIn ?? 0)}</span>
            <span>Output</span>
            <span>{formatTokenCount(usage?.tokensOut ?? 0)}</span>
            <span>Thinking</span>
            <span>{formatTokenCount(usage?.thinkingTokens ?? 0)}</span>
            <span>Cache Read</span>
            <span>{formatTokenCount(usage?.cacheReadTokens ?? 0)}</span>
          </div>

          <div className="mg-token-folders">
            <strong>Folder-read breakdown</strong>
            {!usage || usage.folderBreakdown.length === 0 ? (
              <div className="mg-muted" style={{ fontSize: 12 }}>
                No folder reads recorded yet.
              </div>
            ) : (
              <ul style={{ margin: '4px 0 0 16px', padding: 0, fontSize: 12 }}>
                {usage.folderBreakdown.map((entry) => (
                  <li key={entry.folderPath}>
                    <code>{entry.folderPath}</code>: {formatTokenCount(entry.totalTokens)} tokens
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
