import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Plus, X } from 'lucide-react';
import type { QueuedTaskItem } from '@multigravity/shared';

export function moveQueuedItem(
  items: readonly QueuedTaskItem[],
  itemId: string,
  direction: 'up' | 'down'
): string[] {
  const ids = items.map((i) => i.id);
  const idx = ids.indexOf(itemId);
  if (idx < 0) return ids;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ids.length) return ids;
  const copy = [...ids];
  const a = copy[idx]!;
  copy[idx] = copy[swapIdx]!;
  copy[swapIdx] = a;
  return copy;
}

interface TaskQueuePanelProps {
  accountLabel: string;
  items: QueuedTaskItem[];
  compact?: boolean;
  onEnqueue?: (prompt: string) => Promise<void> | void;
  onReorder: (orderedIds: string[]) => Promise<void> | void;
  onRemove: (itemId: string) => Promise<void> | void;
}

export function TaskQueuePanel({
  accountLabel,
  items,
  compact = false,
  onEnqueue,
  onReorder,
  onRemove,
}: TaskQueuePanelProps) {
  const [promptDraft, setPromptDraft] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptDraft.trim();
    if (!trimmed || !onEnqueue) return;
    setPromptDraft('');
    void onEnqueue(trimmed);
  };

  return (
    <section
      className={compact ? 'mg-queue-compact' : 'mg-card mg-queue-panel'}
      aria-label={`Task queue for ${accountLabel}`}
    >
      <div className="mg-card-row">
        <div className="mg-callout-title">
          <ListOrdered size={14} aria-hidden="true" />
          <strong style={{ fontSize: 13 }}>Queued Tasks ({items.length})</strong>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="mg-muted" style={{ fontSize: 12, marginTop: 4 }}>
          No queued tasks. Queued prompts auto-dispatch FIFO when idle.
        </div>
      ) : (
        <ol className="mg-queue-list">
          {items.map((item, idx) => (
            <li key={item.id} className="mg-queue-item">
              <div className="mg-queue-item-info">
                <span className="mg-queue-title">
                  {idx + 1}. {item.title}
                </span>
                <span className="mg-muted" style={{ fontSize: 11 }}>
                  {item.model} · {item.effort}
                </span>
              </div>
              <div className="mg-card-actions">
                <button
                  type="button"
                  className="mg-btn"
                  aria-label={`Move ${item.title} up`}
                  disabled={idx === 0}
                  onClick={() => void onReorder(moveQueuedItem(items, item.id, 'up'))}
                >
                  <ArrowUp size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mg-btn"
                  aria-label={`Move ${item.title} down`}
                  disabled={idx === items.length - 1}
                  onClick={() => void onReorder(moveQueuedItem(items, item.id, 'down'))}
                >
                  <ArrowDown size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mg-btn mg-btn--danger"
                  aria-label={`Cancel queued task ${item.title}`}
                  onClick={() => void onRemove(item.id)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {onEnqueue && !compact && (
        <form className="mg-inline-edit" style={{ marginTop: 8 }} onSubmit={handleSubmit}>
          <input
            type="text"
            className="mg-input"
            aria-label={`Queue prompt for ${accountLabel}`}
            placeholder="Enqueue next task prompt..."
            value={promptDraft}
            onChange={(e) => setPromptDraft(e.target.value)}
          />
          <button type="submit" className="mg-btn" disabled={!promptDraft.trim()}>
            <Plus size={13} aria-hidden="true" />
            <span>Enqueue</span>
          </button>
        </form>
      )}
    </section>
  );
}
