import type { CSSProperties } from 'react';
import {
  AppWindow,
  ArrowRightToLine,
  Bot,
  Box,
  Braces,
  CornerDownLeft,
  Cpu,
  Database,
  FileCode2,
  Folder,
  GitBranch,
  GitMerge,
  LayoutGrid,
  Network,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Workflow,
  Zap,
} from 'lucide-react';
import { HERO_COPY } from './antigravityHomeData';
import { TypedHeadline } from './TypedHeadline';

const BOUNCER_ICONS = [
  Box,
  GitBranch,
  Terminal,
  CornerDownLeft,
  Sparkles,
  FileCode2,
  LayoutGrid,
  ArrowRightToLine,
  Folder,
  RefreshCw,
  AppWindow,
  SlidersHorizontal,
  Network,
  Cpu,
  Workflow,
  Braces,
  GitMerge,
  Search,
  Database,
  Bot,
  ShieldCheck,
  Zap,
] as const;

export function AgentFirstSection() {
  return (
    <section className="ag-agent-first-section" aria-label="Agent-first platform">
      <ul className="ag-bouncer-list" aria-hidden="true">
        {BOUNCER_ICONS.map((Icon, index) => {
          const arcOffset = Math.sin((index / (BOUNCER_ICONS.length - 1)) * Math.PI) * -28;
          return (
            <li
              key={index}
              className="ag-bouncer-item"
              style={
                {
                  '--bouncer-delay': `${(index * 0.14).toFixed(2)}s`,
                  '--bouncer-arc': `${arcOffset.toFixed(1)}px`,
                } as CSSProperties
              }
            >
              <div className="ag-bouncer-circle">
                <Icon size={28} strokeWidth={1.6} />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="ag-container ag-agent-first-copy">
        <h2 className="ag-agent-first-headline">
          <TypedHeadline
            text={HERO_COPY.agentFirstHeadline}
            initialDelayMs={120}
            charIntervalMs={14}
            cursorPersists={false}
          />
        </h2>
      </div>
    </section>
  );
}
