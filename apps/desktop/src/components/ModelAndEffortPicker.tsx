import { getEffortLabel, type EffortLevel, type ModelDescriptor } from '@multigravity/shared';

interface ModelAndEffortPickerProps {
  models: ModelDescriptor[];
  selectedModelId: string;
  selectedEffort: EffortLevel;
  disabled?: boolean;
  onChange: (modelId: string, effort: EffortLevel) => void;
}

export function ModelAndEffortPicker({
  models,
  selectedModelId,
  selectedEffort,
  disabled = false,
  onChange,
}: ModelAndEffortPickerProps) {
  const currentModel =
    models.find((m) => m.baseId === selectedModelId) ?? models.find((m) => m.available) ?? null;

  const handleModelChange = (nextModelId: string) => {
    const nextModel = models.find((m) => m.baseId === nextModelId);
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
      <label className="mg-picker-group">
        <span className="mg-picker-label">Model</span>
        <select
          aria-label="Model"
          className="mg-select"
          value={currentModel?.baseId ?? selectedModelId}
          disabled={disabled || models.length === 0}
          onChange={(e) => handleModelChange(e.target.value)}
        >
          {models.length === 0 ? (
            <option value={selectedModelId}>{selectedModelId}</option>
          ) : (
            models.map((model) => (
              <option key={model.baseId} value={model.baseId} disabled={!model.available}>
                {model.available ? model.displayName : `${model.displayName} (Unavailable on plan)`}
              </option>
            ))
          )}
        </select>
      </label>

      <div className="mg-picker-group">
        <span className="mg-picker-label">Effort</span>
        {currentModel && !currentModel.adjustable ? (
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
            {(currentModel?.supportedEfforts ?? ['low', 'medium', 'high', 'xhigh']).map((tier) => (
              <button
                key={tier}
                type="button"
                className={`mg-effort-btn ${selectedEffort === tier ? 'mg-effort-btn--active' : ''}`}
                aria-pressed={selectedEffort === tier}
                disabled={disabled}
                onClick={() => onChange(currentModel?.baseId ?? selectedModelId, tier)}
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
