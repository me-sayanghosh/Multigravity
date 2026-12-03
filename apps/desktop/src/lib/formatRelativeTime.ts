/**
 * Formats a past timestamp as a concise relative age string.
 */
export function formatRelativeTime(ts: number, compact = false): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return compact ? 'now' : 'just now';
  const suffix = compact ? '' : ' ago';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m${suffix}`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h${suffix}`;
  return `${Math.floor(diffHr / 24)}d${suffix}`;
}
