import { useEffect, useMemo, useRef, useState } from 'react';
import { Filter } from 'lucide-react';
import type { Message, MessageRole } from '@multigravity/shared';

interface TextSegment {
  kind: 'text' | 'code';
  lang?: string;
  body: string;
}

export function splitCodeBlocks(content: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const fenceRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRe.exec(content)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ kind: 'text', body: content.slice(lastIdx, match.index) });
    }
    segments.push({
      kind: 'code',
      lang: match[1] || 'text',
      body: match[2] ?? '',
    });
    lastIdx = fenceRe.lastIndex;
  }

  if (lastIdx < content.length) {
    segments.push({ kind: 'text', body: content.slice(lastIdx) });
  }
  return segments.length > 0 ? segments : [{ kind: 'text', body: content }];
}

export interface VirtualWindow {
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
}

const ESTIMATED_ROW_PX = 84;
const DEFAULT_VIEWPORT_PX = 560;
const OVERSCAN_ROWS = 8;

export function computeVisibleWindow(
  totalCount: number,
  scrollTop: number,
  viewportHeight = DEFAULT_VIEWPORT_PX,
  estimatedRowHeight = ESTIMATED_ROW_PX,
  overscan = OVERSCAN_ROWS
): VirtualWindow {
  if (totalCount <= 40) {
    return { startIndex: 0, endIndex: totalCount, topSpacerPx: 0, bottomSpacerPx: 0 };
  }

  const visibleCount = Math.max(1, Math.ceil(viewportHeight / estimatedRowHeight));
  const rawStart = Math.floor(scrollTop / estimatedRowHeight) - overscan;
  const startIndex = Math.max(0, Math.min(rawStart, totalCount - 1));
  const endIndex = Math.min(totalCount, startIndex + visibleCount + overscan * 2);

  return {
    startIndex,
    endIndex,
    topSpacerPx: startIndex * estimatedRowHeight,
    bottomSpacerPx: Math.max(0, (totalCount - endIndex) * estimatedRowHeight),
  };
}

interface MessageStreamProps {
  accountLabel: string;
  messages: Message[];
}

export function MessageStream({ accountLabel, messages }: MessageStreamProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | MessageRole>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [scrollTop, setScrollTop] = useState(() =>
    Math.max(0, (messages.length - 12) * ESTIMATED_ROW_PX)
  );
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_VIEWPORT_PX);
  const [pinnedBottom, setPinnedBottom] = useState(true);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (q && !m.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [messages, roleFilter, searchQuery]);

  useEffect(() => {
    if (!pinnedBottom) return;
    const el = scrollerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      setScrollTop(Math.max(0, filtered.length * ESTIMATED_ROW_PX - el.clientHeight));
    } else {
      setScrollTop(Math.max(0, (filtered.length - 12) * ESTIMATED_ROW_PX));
    }
  }, [filtered.length, pinnedBottom]);

  const win = useMemo(
    () => computeVisibleWindow(filtered.length, scrollTop, viewportHeight),
    [filtered.length, scrollTop, viewportHeight]
  );

  const visibleItems = filtered.slice(win.startIndex, win.endIndex);

  return (
    <div className="mg-stream-container">
      <div className="mg-stream-toolbar" role="search" aria-label="Filter stream output">
        <div className="mg-filter-pills">
          <Filter size={13} aria-hidden="true" />
          {(['all', 'assistant', 'tool', 'system'] as const).map((role) => (
            <button
              key={role}
              type="button"
              className={`mg-effort-btn ${roleFilter === role ? 'mg-effort-btn--active' : ''}`}
              aria-pressed={roleFilter === role}
              onClick={() => setRoleFilter(role)}
            >
              {role === 'all' ? 'All' : role[0]!.toUpperCase() + role.slice(1)}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search logs"
          className="mg-input mg-search-input"
          placeholder="Filter logs..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      <div
        ref={scrollerRef}
        className="mg-stream"
        role="log"
        aria-live="polite"
        aria-label="Agent output"
        onScroll={(e) => {
          const el = e.currentTarget;
          setScrollTop(el.scrollTop);
          setViewportHeight(el.clientHeight || DEFAULT_VIEWPORT_PX);
          const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          setPinnedBottom(nearBottom);
        }}
      >
        {filtered.length === 0 ? (
          <div className="mg-stream-empty">
            {messages.length === 0 ? (
              <>
                Send a prompt below to start an agent task on <strong>{accountLabel}</strong>.
              </>
            ) : (
              'No messages match the current filter.'
            )}
          </div>
        ) : (
          <>
            {win.topSpacerPx > 0 && (
              <div style={{ height: win.topSpacerPx, flexShrink: 0 }} aria-hidden="true" />
            )}
            {visibleItems.map((msg) => {
              if (msg.role === 'tool') {
                const firstLine = msg.content.split('\n')[0] ?? 'Tool call';
                return (
                  <details key={msg.id} className="mg-msg mg-msg--tool">
                    <summary className="mg-tool-summary">
                      <span>TOOL</span> · <span>{firstLine}</span>
                    </summary>
                    <pre className="mg-msg-content">{msg.content}</pre>
                  </details>
                );
              }

              const segments = splitCodeBlocks(msg.content);
              return (
                <article key={msg.id} className={`mg-msg mg-msg--${msg.role}`}>
                  <header className="mg-msg-role">{msg.role.toUpperCase()}</header>
                  <div className="mg-msg-body">
                    {segments.map((seg, i) =>
                      seg.kind === 'code' ? (
                        <div key={i} className="mg-code-block-wrap">
                          <div className="mg-code-lang">{seg.lang}</div>
                          <pre className="mg-code">
                            <code>{seg.body}</code>
                          </pre>
                        </div>
                      ) : (
                        <pre key={i} className="mg-msg-content">
                          {seg.body}
                        </pre>
                      )
                    )}
                  </div>
                </article>
              );
            })}
            {win.bottomSpacerPx > 0 && (
              <div style={{ height: win.bottomSpacerPx, flexShrink: 0 }} aria-hidden="true" />
            )}
          </>
        )}
      </div>
    </div>
  );
}
