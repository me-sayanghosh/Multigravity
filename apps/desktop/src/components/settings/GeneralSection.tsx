import { Briefcase, Wrench } from 'lucide-react';
import { APP_NAME, type AppSettings, type InterfaceLayout } from '@multigravity/shared';
import { SettingsSectionHeader } from './SettingsControls';

export interface GeneralSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onOpenShortcuts?: () => void;
}

export function GeneralSection({ settings, onUpdateSettings }: GeneralSectionProps) {
  const layout: InterfaceLayout = settings.interfaceLayout ?? 'engineering';

  return (
    <div className="mgs-section-stack" data-testid="settings-section-general">
      <SettingsSectionHeader
        title="General"
        subtitle="Configure agent execution, queued message delivery, and permissions."
      />

      <section className="mgs-group" aria-label="Interface Layout">
        <div className="mgs-group-header">
          <h3 className="mgs-group-title">Interface Layout</h3>
        </div>
        <div className="mgs-layout-grid" role="radiogroup" aria-label="Interface Layout">
          <button
            type="button"
            role="radio"
            aria-checked={layout === 'knowledge'}
            className={`mgs-layout-card ${layout === 'knowledge' ? 'mgs-layout-card--active' : ''}`}
            onClick={() => void onUpdateSettings({ interfaceLayout: 'knowledge' })}
          >
            <span className="mgs-layout-card-icon" aria-hidden="true">
              <Briefcase size={16} />
            </span>
            <span className="mgs-layout-card-title">Knowledge Work</span>
            <span className="mgs-layout-card-desc">
              Simplified interface for research, writing, and everyday tasks in {APP_NAME}.
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={layout === 'engineering'}
            className={`mgs-layout-card ${layout === 'engineering' ? 'mgs-layout-card--active' : ''}`}
            onClick={() => void onUpdateSettings({ interfaceLayout: 'engineering' })}
          >
            <span className="mgs-layout-card-icon" aria-hidden="true">
              <Wrench size={16} />
            </span>
            <span className="mgs-layout-card-title">Software Engineering</span>
            <span className="mgs-layout-card-desc">
              Full interface for coding, developer tools, and managing agents.
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
