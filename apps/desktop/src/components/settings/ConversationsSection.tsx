import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Account, Task } from '@multigravity/shared';
import { formatRelativeTime } from '../../lib/formatRelativeTime';
import {
  SettingsActionButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSegmented,
} from './SettingsControls';

export interface ConversationsSectionProps {
  tasks: Task[];
  accounts: Account[];
  onSelectConversation: (accountId: string, taskId: string) => void;
}

export function ConversationsSection({
  tasks,
  accounts,
  onSelectConversation,
}: ConversationsSectionProps) {
  const [scope, setScope] = useState<'unassigned' | 'all'>('unassigned');
  const [query, setQuery] = useState('');

  const accountLabelById = new Map(accounts.map((a) => [a.id, a.label]));
  const normalized = query.trim().toLowerCase();

  const filtered = tasks
    .filter((t) => (scope === 'unassigned' ? !t.projectFolder : true))
    .filter((t) => {
      if (!normalized) return true;
      const acc = (accountLabelById.get(t.accountId) ?? '').toLowerCase();
      return t.title.toLowerCase().includes(normalized) || acc.includes(normalized);
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="mgs-section-stack" data-testid="settings-section-conversations">
      <div className="mgs-group-header">
        <SettingsSectionHeader
          title="Conversations"
          subtitle="Browse conversations outside connected projects or across all workspaces."
        />
        <SettingsSegmented
          value={scope}
          ariaLabel="Conversation scope"
          options={[
            { value: 'unassigned', label: 'Not in Project' },
            { value: 'all', label: 'All' },
          ]}
          onChange={(val) => setScope(val as 'unassigned' | 'all')}
        />
      </div>

      <div className="mgs-shortcuts-search-wrap">
        <Search size={14} className="mgs-search-icon" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search conversations"
          placeholder="Search conversations..."
          className="mgs-shortcuts-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <SettingsGroup title={`Conversations (${filtered.length})`}>
        {filtered.length === 0 ? (
          <SettingsRow
            title="No matching conversations"
            description="Start a new conversation or switch filter scope to view project-scoped threads."
            control={null}
          />
        ) : (
          filtered
            .slice(0, 40)
            .map((task) => (
              <SettingsRow
                key={task.id}
                title={task.title}
                description={`${accountLabelById.get(task.accountId) ?? task.accountId} · ${formatRelativeTime(task.createdAt)} · ${task.model}`}
                control={
                  <SettingsActionButton
                    label="Open"
                    onClick={() => onSelectConversation(task.accountId, task.id)}
                  />
                }
              />
            ))
        )}
      </SettingsGroup>
    </div>
  );
}
