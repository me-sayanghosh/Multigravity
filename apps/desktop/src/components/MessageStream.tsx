import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  FileDiff,
  FileText,
  Image as ImageIcon,
  Lightbulb,
  ListFilter,
  Terminal,
} from 'lucide-react';
import {
  getFolderDisplayName,
  type ChangeSet,
  type Message,
  type PromptAttachment,
} from '@multigravity/shared';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import { SubagentActivityCard, type SubagentActivityItem } from './SubagentActivityCard';

export function extractThoughtAndBody(
  content: string,
  metadata?: Record<string, unknown>
): { thought: string | null; body: string } {
  const metaThought =
    typeof metadata?.['thought'] === 'string'
      ? metadata['thought'].trim()
      : typeof metadata?.['thinking'] === 'string'
        ? metadata['thinking'].trim()
        : '';

  const tagMatch = content.match(
    /^\s*<(?:thought|thinking)>([\s\S]*?)<\/(?:thought|thinking)>\s*/i
  );
  if (tagMatch) {
    const extracted = (tagMatch[1] ?? '').trim();
    const body = content.slice(tagMatch[0].length);
    return {
      thought: extracted || metaThought || null,
      body,
    };
  }

  return {
    thought: metaThought || null,
    body: content,
  };
}

function ThoughtDisclosure({
  thought,
  defaultOpen = false,
}: {
  thought: string;
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="mg-chat-thought" data-testid="chat-thought-disclosure">
      <summary className="mg-chat-thought-summary">
        <Lightbulb size={14} aria-hidden="true" />
        <span>Thought</span>
        <ChevronRight size={13} className="mg-chat-thought-chevron" aria-hidden="true" />
      </summary>
      <div className="mg-chat-thought-body">{thought}</div>
    </details>
  );
}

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

function getFileExtensionBadge(label: string, target: string): string {
  const source = label.includes('.') ? label : target;
  const clean = source.split(/[?#]/)[0] ?? '';
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx === -1 || dotIdx === clean.length - 1) return 'FILE';
  return clean.slice(dotIdx + 1, dotIdx + 5).toUpperCase();
}

function consumeMarkdownList(
  lines: readonly string[],
  startIndex: number,
  topRe: RegExp,
  subRe: RegExp
): { items: Array<{ text: string; subItems: string[] }>; nextIndex: number } {
  const items: Array<{ text: string; subItems: string[] }> = [];
  let i = startIndex;
  while (i < lines.length) {
    const curLine = lines[i] ?? '';
    const curTrim = curLine.trim();
    const indent = curLine.search(/\S/);
    if (indent >= 2 && subRe.test(curTrim) && items.length > 0) {
      items[items.length - 1]!.subItems.push(curTrim.replace(subRe, ''));
      i += 1;
    } else if (indent < 2 && topRe.test(curTrim)) {
      items.push({ text: curTrim.replace(topRe, ''), subItems: [] });
      i += 1;
    } else {
      break;
    }
  }
  return { items, nextIndex: i };
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  return (
    /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed) || /^\|(\s*:?-+:?\s*\|)+$/.test(trimmed)
  );
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe = /(\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let key = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];

    if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1] ?? '';
        const href = linkMatch[2] ?? '';
        if (href.startsWith('file://')) {
          const ext = getFileExtensionBadge(label, href);
          const displayPath = decodeURIComponent(href.replace(/^file:\/\//, ''));
          nodes.push(
            <span key={key++} className="mg-file-pill" title={displayPath}>
              <span className="mg-file-ext" data-ext={ext} aria-hidden="true">
                {ext}
              </span>
              <span>{label}</span>
            </span>
          );
        } else if (/^https?:\/\//i.test(href)) {
          nodes.push(
            <a key={key++} className="mg-md-link" href={href} target="_blank" rel="noreferrer">
              {label}
            </a>
          );
        } else if (label.startsWith('#') || /^\d+$/.test(label)) {
          nodes.push(
            <span key={key++} className="mg-file-pill">
              <span>{label}</span>
            </span>
          );
        } else {
          nodes.push(label);
        }
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={key++} className="mg-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }

    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

function renderMarkdownBlocks(body: string): ReactNode[] {
  const lines = body.split('\n');
  const blocks: ReactNode[] = [];
  let key = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^([-*_]){3,}$/.test(trimmed)) {
      blocks.push(<hr key={key++} className="mg-md-hr" />);
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const content = renderInlineMarkdown(headingMatch[2]!);
      const cls = `mg-md-h mg-md-h${Math.min(level, 3)}`;
      if (level === 1) {
        blocks.push(
          <h2 key={key++} className={cls}>
            {content}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3 key={key++} className={cls}>
            {content}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={key++} className={cls}>
            {content}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1] ?? '')) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const cur = (lines[i] ?? '').trim();
        if (!cur || !cur.includes('|')) break;
        rows.push(parseTableRow(cur));
        i += 1;
      }
      blocks.push(
        <div key={key++} className="mg-md-table-wrap">
          <table className="mg-md-table">
            <thead>
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} scope="col">
                    {renderInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>{renderInlineMarkdown(row[cIdx] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test((lines[i] ?? '').trim())) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote key={key++} className="mg-md-quote">
          {renderInlineMarkdown(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    const isUnordered = /^[-*]\s+/.test(trimmed);
    const isOrdered = !isUnordered && /^\d+\.\s+/.test(trimmed);
    if (isUnordered || isOrdered) {
      const ListTag = isOrdered ? 'ol' : 'ul';
      const { items, nextIndex } = consumeMarkdownList(
        lines,
        i,
        isOrdered ? /^\d+\.\s+/ : /^[-*]\s+/,
        isOrdered ? /^([-*]|\d+\.)\s+/ : /^[-*]\s+/
      );
      i = nextIndex;
      blocks.push(
        <ListTag key={key++} className="mg-md-list">
          {items.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item.text)}
              {item.subItems.length > 0 && (
                <ul className="mg-md-list mg-md-sublist">
                  {item.subItems.map((sub, sIdx) => (
                    <li key={sIdx}>{renderInlineMarkdown(sub)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? '').trim();
      if (
        !cur ||
        /^([-*_]){3,}$/.test(cur) ||
        /^(#{1,4}\s+|>\s?|[-*]\s+|\d+\.\s+)/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1] ?? ''))
      ) {
        break;
      }
      paraLines.push(lines[i]!);
      i += 1;
    }
    blocks.push(
      <p key={key++} className="mg-md-p">
        {paraLines.map((pl, idx) => (
          <span key={idx}>
            {idx > 0 && <br />}
            {renderInlineMarkdown(pl)}
          </span>
        ))}
      </p>
    );
  }

  return blocks;
}

function CodeBlock({ lang, body }: { lang?: string; body: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(body).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div className="mg-code-block-wrap">
      <div className="mg-code-header">
        <span className="mg-code-lang">{lang || 'text'}</span>
        <button type="button" className="mg-copy-btn" onClick={handleCopy} aria-label="Copy code">
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="mg-code">
        <code>{body}</code>
      </pre>
    </div>
  );
}

function TurnCopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <button
      type="button"
      className="mg-turn-copy-btn"
      aria-label="Copy response markdown"
      onClick={handleCopy}
    >
      {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
    </button>
  );
}

function InlineChangeSetCard({
  changeSet,
  onReviewDiff,
}: {
  changeSet: ChangeSet;
  onReviewDiff?: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const totalAdd = changeSet.files.reduce((sum, f) => sum + f.additions, 0);
  const totalDel = changeSet.files.reduce((sum, f) => sum + f.deletions, 0);

  return (
    <section className="mg-chat-results" aria-label="Changed files summary">
      <div className="mg-chat-results-header">
        <button
          type="button"
          className="mg-chat-results-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span>
            {changeSet.files.length} {changeSet.files.length === 1 ? 'file' : 'files'} changed
          </span>
          <span className="mg-diff-add">+{totalAdd}</span>
          <span className="mg-diff-del">-{totalDel}</span>
          <ChevronDown
            size={13}
            aria-hidden="true"
            style={{
              transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)',
              transition: 'transform 120ms ease',
            }}
          />
        </button>
        {onReviewDiff && (
          <button type="button" className="mg-btn mg-btn--compact" onClick={onReviewDiff}>
            <FileDiff size={13} aria-hidden="true" />
            <span>Review</span>
          </button>
        )}
      </div>

      {expanded && (
        <ul className="mg-chat-results-list">
          {changeSet.files.map((file) => {
            const parts = file.path.split('/');
            const fileName = parts.pop() ?? file.path;
            const dirPath = parts.join('/');
            const ext = getFileExtensionBadge(fileName, file.path);
            return (
              <li key={file.path} className="mg-chat-result-row">
                <span className="mg-chat-result-left">
                  <span className="mg-chat-result-icon" aria-hidden="true">
                    <span className="mg-file-ext" data-ext={ext}>
                      {ext}
                    </span>
                  </span>
                  <span className="mg-chat-result-title">{fileName}</span>
                  {dirPath && <span className="mg-chat-result-dir">{dirPath}</span>}
                </span>
                <span className="mg-inline-diff-counts">
                  <span className="mg-diff-add">+{file.additions}</span>
                  <span className="mg-diff-del">-{file.deletions}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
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

export function deriveAccountInitials(label: string): string {
  const cleaned = label.replace(/@.*/, '').trim();
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

interface MessageStreamProps {
  accountLabel: string;
  messages: Message[];
  isRunning?: boolean;
  verbose?: boolean;
  projectFolder?: string | null;
  changeSet?: ChangeSet | null;
  defaultPinnedBottom?: boolean;
  onReviewDiff?: () => void;
}

export function MessageStream({
  accountLabel,
  messages,
  isRunning = false,
  verbose = false,
  projectFolder = null,
  changeSet = null,
  defaultPinnedBottom = true,
  onReviewDiff,
}: MessageStreamProps) {
  const [scrollTop, setScrollTop] = useState(() =>
    Math.max(0, (messages.length - 12) * ESTIMATED_ROW_PX)
  );
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_VIEWPORT_PX);
  const [pinnedBottom, setPinnedBottom] = useState(defaultPinnedBottom);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const scrollToLatest = () => {
    setPinnedBottom(true);
    const el = scrollerRef.current;
    if (el) {
      el.scrollTo?.({ top: el.scrollHeight, behavior: 'smooth' });
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    if (!pinnedBottom) return;
    const el = scrollerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      setScrollTop(Math.max(0, messages.length * ESTIMATED_ROW_PX - el.clientHeight));
    } else {
      setScrollTop(Math.max(0, (messages.length - 12) * ESTIMATED_ROW_PX));
    }
  }, [messages.length, pinnedBottom]);

  const win = useMemo(
    () => computeVisibleWindow(messages.length, scrollTop, viewportHeight),
    [messages.length, scrollTop, viewportHeight]
  );

  const visibleItems = messages.slice(win.startIndex, win.endIndex);
  const userTurnCount = useMemo(
    () => (messages.length <= 40 ? messages.filter((m) => m.role === 'user').length : 0),
    [messages]
  );
  const lastAssistantId = useMemo(() => {
    for (let idx = visibleItems.length - 1; idx >= 0; idx--) {
      if (visibleItems[idx]?.role === 'assistant') return visibleItems[idx]!.id;
    }
    return null;
  }, [visibleItems]);

  const subagentItems = useMemo<SubagentActivityItem[]>(() => {
    if (messages.length > 200) return [];
    const toolMsgs = messages.filter((m) => m.role === 'tool');
    if (toolMsgs.length < 2) return [];
    return toolMsgs.slice(-4).map((m, idx) => {
      const firstLine = m.content.split('\n')[0] ?? 'Tool step';
      return {
        id: m.id,
        title: firstLine.slice(0, 64),
        subtitle: `Step ${idx + 1} · ${formatRelativeTime(m.timestamp, true)}`,
        status: 'done',
      };
    });
  }, [messages]);

  const showScrollToBottom = messages.length > 0 && !pinnedBottom;

  return (
    <div className="mg-stream-container">
      <div
        ref={scrollerRef}
        className={`mg-stream ${showScrollToBottom ? 'mg-stream--scrolled-up' : ''}`}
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
        {messages.length === 0 ? (
          <div className="mg-stream-empty">
            <div className="mg-stream-empty-title">Ready on {accountLabel}</div>
            <div>
              Attach a workspace folder or ask anything below to start a parallel agent task.
            </div>
          </div>
        ) : (
          <div className="mg-stream-stage">
            {userTurnCount > 1 && (
              <div className="mg-minimap" aria-hidden="true">
                {Array.from({ length: Math.min(userTurnCount, 12) }, (_, idx) => (
                  <span key={idx} className="mg-minimap-dot" />
                ))}
              </div>
            )}
            <div className="mg-stream-inner">
              {subagentItems.length > 0 && (
                <SubagentActivityCard
                  summaryLabel={`Explored ${subagentItems.length} steps`}
                  items={subagentItems}
                />
              )}
              {win.topSpacerPx > 0 && (
                <div style={{ height: win.topSpacerPx, flexShrink: 0 }} aria-hidden="true" />
              )}
              {visibleItems.map((msg, visibleIdx) => {
                if (msg.role === 'tool') {
                  const lines = msg.content.split('\n');
                  const firstLine = lines[0] ?? 'Tool execution';
                  const restOutput = lines.slice(1).join('\n').trim();
                  const isFileRead = /^(?:File|Read|Viewed?)\s+/i.test(firstLine);
                  const pillLabel = firstLine.replace(/^(?:File|Read|Viewed?)\s+/i, '');
                  return (
                    <details
                      key={msg.id}
                      open={verbose}
                      className="mg-msg mg-msg--tool mg-chat-tool-row"
                    >
                      <summary className="mg-chat-tool-summary">
                        <span className="mg-chat-tool-verb">
                          {isFileRead ? (
                            <Eye size={14} aria-hidden="true" />
                          ) : (
                            <Terminal size={13} aria-hidden="true" />
                          )}
                          <span>{isFileRead ? 'Viewed' : 'Ran'}</span>
                        </span>
                        <span className="mg-chat-tool-pill">
                          <span
                            className={`mg-chat-tool-badge ${isFileRead ? '' : 'mg-chat-tool-badge--run'}`}
                            aria-hidden="true"
                          >
                            {isFileRead ? <FileText size={11} /> : <Terminal size={11} />}
                          </span>
                          <span>{pillLabel}</span>
                        </span>
                      </summary>
                      <pre className="mg-tool-output">{restOutput || msg.content}</pre>
                    </details>
                  );
                }

                if (msg.role === 'user') {
                  const attached = Array.isArray(msg.metadata?.['attachments'])
                    ? (msg.metadata['attachments'] as PromptAttachment[])
                    : [];
                  const contextTag =
                    visibleIdx === 0 && projectFolder
                      ? getFolderDisplayName(projectFolder)
                      : (attached[0]?.name ?? null);
                  const initials = deriveAccountInitials(accountLabel);

                  return (
                    <article key={msg.id} className="mg-msg mg-msg--user">
                      {contextTag && (
                        <span className="mg-chat-context-pill" title={projectFolder ?? contextTag}>
                          <ListFilter size={11} aria-hidden="true" />
                          <span>{contextTag}</span>
                        </span>
                      )}
                      <div className="mg-chat-user-row">
                        <div className="mg-chat-user-bubble">
                          {attached.length > 0 && (
                            <div className="mg-msg-attachments" aria-label="Message attachments">
                              {attached.map((att) =>
                                att.kind === 'image' && att.dataBase64 ? (
                                  <div
                                    key={att.id}
                                    className="mg-msg-image-thumb-wrap"
                                    title={att.filePath ?? att.name}
                                  >
                                    <img
                                      className="mg-msg-image-thumb"
                                      src={`data:${att.mimeType || 'image/png'};base64,${att.dataBase64}`}
                                      alt={att.name}
                                    />
                                  </div>
                                ) : (
                                  <span
                                    key={att.id}
                                    className="mg-msg-attachment-pill"
                                    title={att.filePath ?? att.name}
                                  >
                                    {att.kind === 'image' ? (
                                      <ImageIcon size={11} aria-hidden="true" />
                                    ) : (
                                      <FileText size={11} aria-hidden="true" />
                                    )}
                                    <span>{att.name}</span>
                                  </span>
                                )
                              )}
                            </div>
                          )}
                          <div className="mg-msg-content">{msg.content}</div>
                        </div>
                        <span className="mg-chat-avatar" aria-hidden="true" title={accountLabel}>
                          {initials}
                        </span>
                      </div>
                    </article>
                  );
                }

                if (msg.role === 'system' || msg.role === 'approval') {
                  return (
                    <article key={msg.id} className={`mg-msg mg-msg--${msg.role}`}>
                      <div className="mg-msg-content">{msg.content}</div>
                    </article>
                  );
                }

                const { thought, body } = extractThoughtAndBody(msg.content, msg.metadata);
                const segments = splitCodeBlocks(body);
                const attachInlineDiff =
                  msg.id === lastAssistantId && changeSet && changeSet.files.length > 0;
                return (
                  <article key={msg.id} className="mg-msg mg-msg--assistant">
                    {thought && <ThoughtDisclosure thought={thought} defaultOpen={verbose} />}
                    <div className="mg-md-prose">
                      {segments.map((seg, i) =>
                        seg.kind === 'code' ? (
                          <CodeBlock key={i} lang={seg.lang} body={seg.body} />
                        ) : (
                          <div key={i} className="mg-md-prose">
                            {renderMarkdownBlocks(seg.body)}
                          </div>
                        )
                      )}
                    </div>
                    {attachInlineDiff && (
                      <InlineChangeSetCard changeSet={changeSet} onReviewDiff={onReviewDiff} />
                    )}
                    <footer className="mg-turn-footer">
                      <TurnCopyButton content={body || msg.content} />
                      <span>{formatRelativeTime(msg.timestamp)}</span>
                    </footer>
                  </article>
                );
              })}
              {win.bottomSpacerPx > 0 && (
                <div style={{ height: win.bottomSpacerPx, flexShrink: 0 }} aria-hidden="true" />
              )}
              {!lastAssistantId && changeSet && changeSet.files.length > 0 && (
                <InlineChangeSetCard changeSet={changeSet} onReviewDiff={onReviewDiff} />
              )}
              {isRunning && (
                <div
                  className="mg-chat-generating"
                  data-testid="chat-generating-indicator"
                  role="status"
                  aria-live="polite"
                >
                  <span className="mg-chat-dotted-spinner" aria-hidden="true" />
                  <span>{lastAssistantId ? 'Generating...' : 'Generating response...'}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {showScrollToBottom && (
        <button
          type="button"
          className="mg-chat-scroll-bottom-btn"
          data-testid="chat-scroll-bottom"
          aria-label="Scroll to latest message"
          onClick={scrollToLatest}
        >
          <ArrowDown size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
