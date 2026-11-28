import { useMemo, useState } from 'react';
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

interface MessageStreamProps {
  accountLabel: string;
  messages: Message[];
}

export function MessageStream({ accountLabel, messages }: MessageStreamProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | MessageRole>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (q && !m.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [messages, roleFilter, searchQuery]);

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

      <div className="mg-stream" role="log" aria-live="polite" aria-label="Agent output">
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
          filtered.map((msg) => {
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
          })
        )}
      </div>
    </div>
  );
}
