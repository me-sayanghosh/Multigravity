import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Account, ModelDescriptor } from '@multigravity/shared';
import {
  SettingsActionButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionHeader,
  SettingsSelect,
} from './SettingsControls';

export interface ModelsSectionProps {
  accounts: Account[];
  activeAccount: Account | null;
  modelsByAccount: Record<string, ModelDescriptor[]>;
  onRefreshModels: (accountId: string) => Promise<void>;
}

export function ModelsSection({
  accounts,
  activeAccount,
  modelsByAccount,
  onRefreshModels,
}: ModelsSectionProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    activeAccount?.id ?? accounts[0]?.id ?? ''
  );
  const [refreshing, setRefreshing] = useState(false);

  const effectiveAccountId = accounts.some((a) => a.id === selectedAccountId)
    ? selectedAccountId
    : (activeAccount?.id ?? accounts[0]?.id ?? '');
  const models = effectiveAccountId ? (modelsByAccount[effectiveAccountId] ?? []) : [];

  const handleRefresh = async () => {
    if (!effectiveAccountId || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshModels(effectiveAccountId);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-models">
      <SettingsSectionHeader
        title="Models"
        subtitle="Inspect available Gemini models and reasoning capabilities per account."
      />

      <SettingsGroup title="Account Catalog">
        <SettingsRow
          title="Selected account"
          description="Each authenticated profile maintains its own model entitlements."
          htmlFor="mgs-models-account"
          control={
            accounts.length > 0 ? (
              <SettingsSelect
                id="mgs-models-account"
                ariaLabel="Account for model list"
                value={effectiveAccountId}
                options={accounts.map((a) => ({ value: a.id, label: a.label }))}
                onChange={setSelectedAccountId}
              />
            ) : (
              <span className="mgs-row-desc">No accounts connected</span>
            )
          }
        />
        <SettingsRow
          title="Refresh catalog"
          description="Query agy CLI to sync latest model availability and tiers."
          control={
            <button
              type="button"
              className="mgs-pill-btn"
              disabled={!effectiveAccountId || refreshing}
              onClick={() => void handleRefresh()}
            >
              <span className="mgs-shortcut-pair">
                <RefreshCw size={12} aria-hidden="true" />
                <span>{refreshing ? 'Refreshing...' : 'Refresh Models'}</span>
              </span>
            </button>
          }
        />
      </SettingsGroup>

      <SettingsGroup title={`Available Models (${models.length})`}>
        {models.length === 0 ? (
          <SettingsRow
            title="No models cached yet"
            description="Sign in to this account or click Refresh Models to populate capabilities."
            control={
              <SettingsActionButton
                label="Refresh"
                disabled={!effectiveAccountId || refreshing}
                onClick={() => void handleRefresh()}
              />
            }
          />
        ) : (
          models.map((model) => (
            <SettingsRow
              key={model.baseId}
              title={model.displayName}
              description={`${model.baseId} · Efforts: ${model.supportedEfforts.join(', ')}`}
              control={
                <span className="mgs-kbd-chip">
                  {model.available ? (model.planTier ?? 'ready') : 'unavailable'}
                </span>
              }
            />
          ))
        )}
      </SettingsGroup>
    </div>
  );
}
