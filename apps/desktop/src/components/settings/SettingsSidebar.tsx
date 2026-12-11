import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { getFolderDisplayName, type Account, type AccountProject } from '@multigravity/shared';
import { deriveAccountInitials } from '../MessageStream';

export type SettingsTabId =
  | 'general'
  | 'application'
  | 'appearance'
  | 'shortcuts'
  | 'notifications'
  | 'models'
  | 'browser'
  | 'projects'
  | 'conversations'
  | 'feedback'
  | 'accounts';

export interface SettingsNavItem {
  id: SettingsTabId;
  label: string;
  keywords: string[];
}

export const SETTINGS_CORE_NAV_ITEMS: readonly SettingsNavItem[] = [
  {
    id: 'general',
    label: 'General',
    keywords: [
      'interface',
      'layout',
      'knowledge work',
      'software engineering',
      'permissions',
      'preset',
      'turbo',
      'tool',
      'network',
      'input box',
      'queued messages',
      'send message',
      'voice',
      'microphone',
      'volume',
    ],
  },
  {
    id: 'application',
    label: 'Application',
    keywords: [
      'prevent sleep',
      'keep awake',
      'menu bar',
      'tray',
      'remote control',
      'device name',
      'qr',
      'notification settings',
      'system preferences',
      'version',
      'advanced settings',
      'diagnostics',
      'update',
    ],
  },
  {
    id: 'appearance',
    label: 'Appearance',
    keywords: [
      'chat',
      'conversation steps',
      'verbose',
      'theme',
      'light',
      'dark',
      'system',
      'contrast',
      'strong',
      'font',
      'font size',
      'seasonal',
      'preset',
      'background',
      'foreground',
      'accent',
      'code preview',
    ],
  },
  {
    id: 'shortcuts',
    label: 'Shortcuts',
    keywords: ['keyboard', 'hotkey', 'keybinding', 'navigation', 'automations', 'tab', 'cmd'],
  },
  {
    id: 'notifications',
    label: 'Notifications',
    keywords: ['enable notifications', 'sound', 'volume', 'alert', 'chime'],
  },
  {
    id: 'models',
    label: 'Models',
    keywords: ['gemini', 'model', 'effort', 'reasoning', 'refresh'],
  },
  {
    id: 'browser',
    label: 'Browser',
    keywords: ['browser', 'external links', 'oauth', 'focus', 'redirect'],
  },
];

interface SettingsSidebarProps {
  activeTab: SettingsTabId;
  selectedProjectPath: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectTab: (tab: SettingsTabId, projectPath?: string | null) => void;
  projects: AccountProject[];
  activeAccount: Account | null;
}

export function SettingsSidebar({
  activeTab,
  selectedProjectPath,
  searchQuery,
  onSearchChange,
  onSelectTab,
  projects,
  activeAccount,
}: SettingsSidebarProps) {
  const [showAllProjects, setShowAllProjects] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleCoreItems = SETTINGS_CORE_NAV_ITEMS.filter((item) => {
    if (!normalizedQuery) return true;
    return (
      item.label.toLowerCase().includes(normalizedQuery) ||
      item.keywords.some((kw) => kw.includes(normalizedQuery))
    );
  });

  const deduplicatedProjects = Array.from(
    new Map(projects.map((p) => [p.folderPath, p])).values()
  ).filter((p) => {
    if (!normalizedQuery) return true;
    const name = (p.displayName || getFolderDisplayName(p.folderPath)).toLowerCase();
    return name.includes(normalizedQuery) || p.folderPath.toLowerCase().includes(normalizedQuery);
  });

  const displayedProjects = showAllProjects
    ? deduplicatedProjects
    : deduplicatedProjects.slice(0, 3);
  const hasMoreProjects = deduplicatedProjects.length > 3;

  const accountLabel = activeAccount?.label || 'Account';
  const accountSub =
    activeAccount?.authMethod === 'oauth-business' ? 'Business Account' : 'Google Account';
  const initials = deriveAccountInitials(accountLabel);

  return (
    <aside className="mgs-sidebar" aria-label="Settings navigation">
      <div className="mgs-search-box">
        <Search size={13} className="mgs-search-icon" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search settings"
          placeholder="Search settings"
          value={searchQuery}
          className="mgs-search-input"
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="mgs-search-clear"
            aria-label="Clear settings search"
            onClick={() => onSearchChange('')}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mgs-nav-scroll">
        <div className="mgs-nav-group" role="tablist" aria-label="Settings">
          <div className="mgs-nav-heading">Settings</div>
          {visibleCoreItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              className={`mgs-nav-item ${activeTab === item.id ? 'mgs-nav-item--active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {(deduplicatedProjects.length > 0 || !normalizedQuery) && (
          <div className="mgs-nav-group">
            <div className="mgs-nav-heading">Projects</div>
            {displayedProjects.length === 0 ? (
              <button
                type="button"
                className={`mgs-nav-item ${activeTab === 'projects' ? 'mgs-nav-item--active' : ''}`}
                onClick={() => onSelectTab('projects', null)}
              >
                <span>All Projects</span>
              </button>
            ) : (
              displayedProjects.map((proj) => {
                const label = proj.displayName || getFolderDisplayName(proj.folderPath);
                const isSelected =
                  activeTab === 'projects' && selectedProjectPath === proj.folderPath;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    className={`mgs-nav-item ${isSelected ? 'mgs-nav-item--active' : ''}`}
                    title={proj.folderPath}
                    onClick={() => onSelectTab('projects', proj.folderPath)}
                  >
                    <span>{label}</span>
                  </button>
                );
              })
            )}
            {hasMoreProjects && (
              <button
                type="button"
                className="mgs-nav-showall"
                onClick={() => setShowAllProjects((prev) => !prev)}
              >
                {showAllProjects ? 'Show Less' : 'Show All'}
              </button>
            )}
          </div>
        )}

        {(!normalizedQuery || 'conversations'.includes(normalizedQuery)) && (
          <div className="mgs-nav-group">
            <div className="mgs-nav-heading">Not in Project</div>
            <button
              type="button"
              className={`mgs-nav-item ${activeTab === 'conversations' ? 'mgs-nav-item--active' : ''}`}
              onClick={() => onSelectTab('conversations')}
            >
              <span>Conversations</span>
            </button>
          </div>
        )}
      </div>

      <div className="mgs-sidebar-footer">
        <button
          type="button"
          className={`mgs-nav-item ${activeTab === 'feedback' ? 'mgs-nav-item--active' : ''}`}
          onClick={() => onSelectTab('feedback')}
        >
          <span>Give Feedback</span>
        </button>
        <button
          type="button"
          className={`mgs-profile-btn ${activeTab === 'accounts' ? 'mgs-profile-btn--active' : ''}`}
          aria-label="Manage connected accounts"
          onClick={() => onSelectTab('accounts')}
        >
          <span className="mgs-profile-avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="mgs-profile-meta">
            <span className="mgs-profile-name">{accountLabel}</span>
            <span className="mgs-profile-sub">{accountSub}</span>
          </span>
        </button>
      </div>
    </aside>
  );
}
