import { Search, X } from 'lucide-react';

export interface ScreenSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  /** Shown as "N results" while a query is active. */
  resultCount?: number;
  children?: React.ReactNode;
}

/** Shared search strip used under the header of Overview, Scheduled Tasks and Conversation History. */
export function ScreenSearchBar({
  value,
  onChange,
  label,
  placeholder,
  resultCount,
  children,
}: ScreenSearchBarProps) {
  const active = value.trim().length > 0;
  return (
    <div className="mg-screen-search" role="search">
      <div className="mg-history-search-wrap mg-screen-search-field">
        <Search size={14} className="mg-history-search-icon" aria-hidden="true" />
        <input
          type="search"
          aria-label={label}
          className="mg-input mg-history-search"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {active && (
          <button
            type="button"
            className="mg-screen-search-clear"
            aria-label="Clear search"
            onClick={() => onChange('')}
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}
      </div>
      {children}
      {active && resultCount !== undefined && (
        <span className="mg-muted mg-screen-search-count" aria-live="polite">
          {resultCount} {resultCount === 1 ? 'result' : 'results'}
        </span>
      )}
    </div>
  );
}

/** Case-insensitive "all words must match somewhere in the haystack" test. */
export function matchesSearch(
  query: string,
  ...haystack: Array<string | undefined | null>
): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = haystack.join(' \n ').toLowerCase();
  return words.every((w) => text.includes(w));
}
