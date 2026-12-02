import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Gauge,
  Info,
  RefreshCw,
} from 'lucide-react';
import {
  getEffortLabel,
  getEffortMenuLabel,
  type EffortLevel,
  type ModelDescriptor,
} from '@multigravity/shared';

const UPGRADE_URL = 'https://one.google.com/about/google-ai-plans/';

interface ModelAndEffortPickerProps {
  models: ModelDescriptor[];
  selectedModelId: string;
  selectedEffort: EffortLevel;
  disabled?: boolean;
  refreshing?: boolean;
  defaultOpen?: boolean;
  onRefreshModels?: () => Promise<void> | void;
  onViewUsage?: () => void;
  onOpenExternalUrl?: (url: string) => Promise<void> | void;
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
  defaultOpen = false,
  onRefreshModels,
  onViewUsage,
  onOpenExternalUrl,
  onChange,
}: ModelAndEffortPickerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [hoveredModelId, setHoveredModelId] = useState<string | null>(selectedModelId);
  const rootRef = useRef<HTMLDivElement | null>(null);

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
              isNew: selectedModelId === 'gemini-4-hydrogen',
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
            isNew: selectedModelId === 'gemini-4-hydrogen',
            variantIds: {},
          },
        ];

  const availableModels = effectiveModels.filter((m) => m.available);
  const unavailableModels = effectiveModels.filter((m) => !m.available);

  const currentModel =
    effectiveModels.find((m) => m.baseId === selectedModelId) ??
    availableModels[0] ??
    effectiveModels[0]!;

  const submenuModel =
    availableModels.find((m) => m.baseId === hoveredModelId) ??
    (currentModel.available ? currentModel : availableModels[0]) ??
    currentModel;

  useEffect(() => {
    if (!open) return;
    setHoveredModelId(currentModel.baseId);
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, currentModel.baseId]);

  const handleSelectEffort = (model: ModelDescriptor, effort: EffortLevel) => {
    onChange(model.baseId, effort);
    setOpen(false);
  };

  const handleSelectModel = (model: ModelDescriptor) => {
    if (!model.available) return;
    if (!model.adjustable) {
      onChange(model.baseId, 'fixed');
      setOpen(false);
      return;
    }
    setHoveredModelId(model.baseId);
    const nextEffort = model.supportedEfforts.includes(selectedEffort)
      ? selectedEffort
      : model.defaultNewTaskEffort;
    onChange(model.baseId, nextEffort);
  };

  const triggerEffortText =
    currentModel.adjustable && selectedEffort !== 'fixed'
      ? getEffortLabel(selectedEffort)
      : 'Fixed';

  const handleUpgradeClick = () => {
    setOpen(false);
    if (onOpenExternalUrl) {
      void onOpenExternalUrl(UPGRADE_URL);
    }
  };

  return (
    <div ref={rootRef} className="mg-popover-anchor" aria-label="Model and effort selector">
      <button
        type="button"
        className={`mg-composer-pill-btn ${open ? 'mg-composer-pill-btn--active' : ''}`}
        aria-label="Model and thinking effort"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="mg-pill-model-name">{currentModel.displayName}</span>
        <span className="mg-pill-effort-name">{triggerEffortText}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {open && (
        <div className="mg-model-cascading-wrap">
          <div
            className="mg-antigravity-menu mg-model-menu"
            role="menu"
            aria-label="Model selection"
          >
            <div className="mg-menu-header-row">
              <span className="mg-menu-header-title">Model</span>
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

            <div className="mg-menu-section">
              {availableModels.map((model) => {
                const isSelected = model.baseId === currentModel.baseId;
                const isFocusedSub = model.baseId === submenuModel.baseId;
                const rowEffortLabel = isSelected
                  ? model.adjustable && selectedEffort !== 'fixed'
                    ? getEffortLabel(selectedEffort)
                    : 'Fixed'
                  : model.adjustable
                    ? getEffortLabel(model.defaultNewTaskEffort)
                    : 'Fixed';

                return (
                  <button
                    key={model.baseId}
                    type="button"
                    role="menuitem"
                    aria-current={isSelected ? 'true' : undefined}
                    className={`mg-menu-row mg-model-row ${isFocusedSub ? 'mg-menu-row--active' : ''}`}
                    onMouseEnter={() => setHoveredModelId(model.baseId)}
                    onFocus={() => setHoveredModelId(model.baseId)}
                    onClick={() => handleSelectModel(model)}
                  >
                    <span className="mg-menu-row-main">
                      <span className="mg-model-row-title">{model.displayName}</span>
                      <span className="mg-model-row-effort">{rowEffortLabel}</span>
                      {model.isNew && (
                        <span className="mg-menu-tag" title="Latest frontier Gemini 4 model">
                          <span>New</span>
                          <Info size={10} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                    <ChevronRight size={13} className="mg-menu-chevron" aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {unavailableModels.length > 0 && (
              <div className="mg-menu-section mg-menu-section--locked">
                <p className="mg-menu-plan-note">
                  Available on paid Google AI Pro and Ultra plans. Not included with your current
                  plan.
                </p>
                {unavailableModels.map((model) => (
                  <button
                    key={model.baseId}
                    type="button"
                    role="menuitem"
                    disabled
                    className="mg-menu-row mg-menu-row--disabled"
                    title={`${model.displayName} is unavailable on this account plan`}
                  >
                    <span className="mg-menu-row-main">
                      <span>{model.displayName}</span>
                      <span className="mg-menu-tag mg-menu-tag--paid">Paid Pro</span>
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  className="mg-menu-row mg-menu-upgrade-link"
                  onClick={handleUpgradeClick}
                >
                  <span className="mg-menu-row-main">
                    <span>Upgrade to AI Ultra</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </span>
                </button>
              </div>
            )}

            <div className="mg-menu-divider" />

            {onViewUsage && (
              <button
                type="button"
                role="menuitem"
                className="mg-menu-row"
                onClick={() => {
                  setOpen(false);
                  onViewUsage();
                }}
              >
                <span className="mg-menu-row-main">
                  <Gauge size={14} aria-hidden="true" />
                  <span>View Usage</span>
                </span>
                <ChevronRight size={13} className="mg-menu-chevron" aria-hidden="true" />
              </button>
            )}

            <div className="mg-menu-footer">
              <span className="mg-menu-footer-plan">Google AI Pro</span>
              <button type="button" className="mg-menu-upgrade-btn" onClick={handleUpgradeClick}>
                Upgrade to AI Ultra
              </button>
            </div>
          </div>

          <div
            className="mg-antigravity-menu mg-effort-submenu"
            role="menu"
            aria-label="Thinking effort"
          >
            <div className="mg-menu-header-row">
              <span className="mg-menu-header-title">Thinking effort</span>
              <span
                className="mg-menu-info-icon"
                title={
                  submenuModel.adjustable
                    ? 'Higher thinking effort spends more reasoning tokens for complex problems.'
                    : (submenuModel.disabledEffortReason ?? 'Fixed configuration for this model.')
                }
              >
                <Info size={12} aria-hidden="true" />
              </span>
            </div>

            {!submenuModel.adjustable ? (
              <div className="mg-effort-fixed-box">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked="true"
                  disabled
                  className="mg-menu-row"
                >
                  <span>Fixed</span>
                  <Check size={13} aria-hidden="true" />
                </button>
                <p className="mg-menu-plan-note" style={{ marginTop: 4 }}>
                  {submenuModel.disabledEffortReason ??
                    'Fixed configuration — effort level is managed automatically by this model.'}
                </p>
              </div>
            ) : (
              <div className="mg-menu-section" role="group" aria-label="Reasoning effort">
                {submenuModel.supportedEfforts.map((tier) => {
                  const isCurrentTier =
                    submenuModel.baseId === currentModel.baseId && selectedEffort === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isCurrentTier}
                      aria-pressed={isCurrentTier}
                      className={`mg-menu-row ${isCurrentTier ? 'mg-menu-row--selected' : ''}`}
                      onClick={() => handleSelectEffort(submenuModel, tier)}
                    >
                      <span>{getEffortMenuLabel(tier)}</span>
                      {isCurrentTier && <Check size={14} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
