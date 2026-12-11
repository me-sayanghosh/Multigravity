import { useState } from 'react';
import {
  APP_NAME,
  type Account,
  type AccountAuthMethod,
  type AppSettings,
  type EngineHealthStatus,
} from '@multigravity/shared';
import { AccountsSettings } from '../AccountsSettings';
import {
  SettingsActionButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSelect,
} from './SettingsControls';

export interface FeedbackSectionProps {
  appVersion: string;
  onExportDiagnostics: () => Promise<string | null> | void;
  onOpenExternalUrl?: (url: string) => Promise<void> | void;
}

export function FeedbackSection({
  appVersion,
  onExportDiagnostics,
  onOpenExternalUrl,
}: FeedbackSectionProps) {
  const [category, setCategory] = useState<'bug' | 'feature' | 'performance'>('bug');
  const [details, setDetails] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    const trimmed = details.trim();
    if (!trimmed) return;
    if (onOpenExternalUrl) {
      const title = encodeURIComponent(`[${category.toUpperCase()}] ${trimmed.slice(0, 60)}`);
      const body = encodeURIComponent(
        `App: ${APP_NAME} v${appVersion}\nCategory: ${category}\n\n${trimmed}`
      );
      await Promise.resolve(
        onOpenExternalUrl(
          `https://github.com/sayanghosh/multigravity/issues/new?title=${title}&body=${body}`
        )
      ).catch(() => {});
    }
    setStatusMessage('Thank you! Feedback prepared cleanly without credentials or tokens.');
    setDetails('');
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-feedback">
      <SettingsSectionHeader
        title="Give Feedback"
        subtitle={`Help improve ${APP_NAME}. Sensitive credentials and OAuth tokens are never included.`}
      />

      <SettingsGroup title="Feedback Details">
        <SettingsRow
          title="Category"
          htmlFor="mgs-feedback-category"
          control={
            <SettingsSelect
              id="mgs-feedback-category"
              ariaLabel="Feedback category"
              value={category}
              options={[
                { value: 'bug', label: 'Bug Report' },
                { value: 'feature', label: 'Feature Request' },
                { value: 'performance', label: 'Performance / UI' },
              ]}
              onChange={(val) => setCategory(val as 'bug' | 'feature' | 'performance')}
            />
          }
        />

        <SettingsRow
          title="Description"
          description="Describe what happened or what you would like improved."
          vertical
          control={
            <textarea
              aria-label="Feedback details"
              rows={4}
              placeholder="Write your feedback here..."
              className="mgs-device-pill-input"
              style={{ borderRadius: 10, padding: '10px 12px', resize: 'vertical' }}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          }
        />

        <SettingsRow
          title="Diagnostics & Submit"
          description={statusMessage ?? `App version ${appVersion}`}
          control={
            <div className="mgs-shortcut-pair">
              <SettingsActionButton
                label="Export Logs"
                onClick={() => {
                  void Promise.resolve(onExportDiagnostics()).then((saved) => {
                    setStatusMessage(saved ? `Diagnostics saved to ${saved}` : 'Export cancelled.');
                  });
                }}
              />
              <button
                type="button"
                className="mgs-pill-btn"
                style={{
                  background: '#2f75c3',
                  borderColor: '#2f75c3',
                  color: '#ffffff',
                }}
                disabled={!details.trim()}
                onClick={() => void handleSubmit()}
              >
                Send Feedback
              </button>
            </div>
          }
        />
      </SettingsGroup>
    </div>
  );
}

export interface SettingsAccountsSectionProps {
  accounts: Account[];
  engineHealth: EngineHealthStatus | null;
  settings: AppSettings;
  onAddAccount: (label?: string, authMethod?: AccountAuthMethod) => Promise<void>;
  onRenameAccount: (accountId: string, label: string) => Promise<void>;
  onReauthAccount: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
}

export function SettingsAccountsSection({
  accounts,
  engineHealth,
  settings,
  onAddAccount,
  onRenameAccount,
  onReauthAccount,
  onRemoveAccount,
}: SettingsAccountsSectionProps) {
  return (
    <div className="mgs-section-stack" data-testid="settings-section-accounts">
      <AccountsSettings
        accounts={accounts}
        engineHealth={engineHealth}
        settings={settings}
        onAddAccount={(label, method) => onAddAccount(label, method)}
        onRenameAccount={onRenameAccount}
        onReauthAccount={onReauthAccount}
        onRemoveAccount={onRemoveAccount}
      />
    </div>
  );
}
