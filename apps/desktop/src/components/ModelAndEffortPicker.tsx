import { RefreshCw } from 'lucide-react';
import { getEffortLabel, type EffortLevel, type ModelDescriptor } from '@multigravity/shared';

interface ModelAndEffortPickerProps {
  models: ModelDescriptor[];
  selectedModelId: string;
  selectedEffort: EffortLevel;
  disabled?: boolean;
  refreshing?: boolean;
  onRefreshModels?: () => Promise<void> | void;
  onChange: (modelId: string, effort: EffortLevel) => void;
}

function formatFallbackModelName(modelId: string): string {
  return modelId
    .split('-')
    .map((part) => (part.length > 0 ? part[0]!.toUpperCase() + part.slice(1) : part))
    .join(' ');
}

export function ModelAndEffortPicker({
  models,
  selectedModelId,
  selectedEffort,
  disabled = false,
  refreshing = false,
  onRefreshModels,
  onChange,
}: ModelAndEffortPickerProps) {
  const effectiveModels: ModelDescriptor[] =
    models.length > 0
      ? models.some((m) => m.baseId === selectedModelId)
        ? models
        : [
            {
              baseId: selectedModelId,
              displayName: formatFallbackModelName(selectedModelId),
              adjustable: true,
              supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
              defaultNewTaskEffort: 'medium',
              available: true,
              variantIds: {},
            },
            ...models,
          ]
      : [
          {
            baseId: selectedModelId,
            displayName: formatFallbackModelName(selectedModelId),
            adjustable: true,
            supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
            defaultNewTaskEffort: 'medium',
            available: true,
            variantIds: {},
          },
        ];

  const currentModel =
    effectiveModels.find((m) => m.baseId === selectedModelId) ??
    effectiveModels.find((m) => m.available) ??
    effectiveModels[0]!;

  const handleModelChange = (nextModelId: string) => {
    const nextModel = effectiveModels.find((m) => m.baseId === nextModelId);
    if (!nextModel) return;
    const nextEffort = nextModel.adjustable
      ? nextModel.supportedEfforts.includes(selectedEffort)
        ? selectedEffort
        : nextModel.defaultNewTaskEffort
      : 'fixed';
    onChange(nextModel.baseId, nextEffort);
  };

  return (
    <div className="mg-picker-bar" aria-label="Model and effort selector">
      <div className="mg-model-select-wrap">
        <select
          aria-label="Model"
          className="mg-select mg-select--ghost"
          value={currentModel.baseId}
          disabled={disabled}
          onChange={(e) => handleModelChange(e.target.value)}
        >
          {effectiveModels.map((model) => (
            <option key={model.baseId} value={model.baseId} disabled={!model.available}>
              {model.available ? model.displayName : `${model.displayName} (Unavailable on plan)`}
            </option>
          ))}
        </select>
        {onRefreshModels && (
          <button
            type="button"
            className="mg-icon-btn mg-refresh-models-btn"
            aria-label="Refresh models"
            title="Refresh available models for this account"
            disabled={disabled || refreshing}
            onClick={() => void onRefreshModels()}
          >
            <RefreshCw
              size={12}
              className={refreshing ? 'mg-spin' : undefined}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      <div className="mg-picker-group">
        {!currentModel.adjustable ? (
          <div
            className="mg-effort-disabled"
            role="group"
            aria-label="Reasoning effort (fixed)"
            title={currentModel.disabledEffortReason}
          >
            <button type="button" className="mg-effort-btn" disabled>
              Fixed
            </button>
            <span className="mg-effort-reason">
              {currentModel.disabledEffortReason ?? 'Fixed configuration for this model.'}
            </span>
          </div>
        ) : (
          <div className="mg-effort-group" role="group" aria-label="Reasoning effort">
            {currentModel.supportedEfforts.map((tier) => (
              <button
                key={tier}
                type="button"
                className={`mg-effort-btn ${selectedEffort === tier ? 'mg-effort-btn--active' : ''}`}
                aria-pressed={selectedEffort === tier}
                disabled={disabled}
                onClick={() => onChange(currentModel.baseId, tier)}
              >
                {getEffortLabel(tier)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
