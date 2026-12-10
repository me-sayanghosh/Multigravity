import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Loader2 } from 'lucide-react';

export interface SubagentActivityItem {
  id: string;
  title: string;
  subtitle: string;
  status: 'running' | 'done';
}

interface SubagentActivityCardProps {
  summaryLabel: string;
  items: SubagentActivityItem[];
  defaultExpanded?: boolean;
}

export function SubagentActivityCard({
  summaryLabel,
  items,
  defaultExpanded = false,
}: SubagentActivityCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (items.length === 0) return null;

  return (
    <div className="mg-subagent-activity">
      <button
        type="button"
        className="mg-subagent-summary-btn"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span>{summaryLabel}</span>
        {expanded ? (
          <ChevronDown size={13} aria-hidden="true" />
        ) : (
          <ChevronRight size={13} aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="mg-subagent-cards">
          {items.map((item) => (
            <div key={item.id} className="mg-subagent-pill-card">
              <span className="mg-subagent-icon" aria-hidden="true">
                {item.status === 'running' ? (
                  <Loader2 size={14} className="mg-spin" />
                ) : (
                  <CheckCircle2 size={14} />
                )}
              </span>
              <div className="mg-subagent-text">
                <div className="mg-subagent-title">{item.title}</div>
                <div className="mg-subagent-sub">{item.subtitle}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
