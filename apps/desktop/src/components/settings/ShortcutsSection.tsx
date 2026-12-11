import { useState, type KeyboardEvent } from 'react';
import { Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { AppSettings, ShortcutOverridesMap } from '@multigravity/shared';
import {
  DEFAULT_SHORTCUT_DEFINITIONS,
  formatShortcutFromEvent,
  resolveBindingsForShortcut,
  SHORTCUT_CATEGORIES,
} from '../../lib/shortcuts';
import { SettingsSectionHeader } from './SettingsControls';

export interface ShortcutsSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export function ShortcutsSection({ settings, onUpdateSettings }: ShortcutsSectionProps) {
  const [query, setQuery] = useState('');
  const [recordingTarget, setRecordingTarget] = useState<{
    id: string;
    index: number;
  } | null>(null);

  const overrides: ShortcutOverridesMap = settings.shortcuts ?? {};
  const normalizedQuery = query.trim().toLowerCase();
  const hasOverrides = Object.keys(overrides).length > 0;

  const updateBindings = (id: string, nextBindings: string[]) => {
    void onUpdateSettings({
      shortcuts: {
        ...overrides,
        [id]: nextBindings,
      },
    });
  };

  const handleChipKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    id: string,
    index: number,
    currentBindings: string[]
  ) => {
    if (!recordingTarget || recordingTarget.id !== id || recordingTarget.index !== index) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      setRecordingTarget(null);
      return;
    }

    const formatted = formatShortcutFromEvent(event);
    if (!formatted) return;

    const next = [...currentBindings];
    if (index >= next.length) {
      next.push(formatted);
    } else {
      next[index] = formatted;
    }
    updateBindings(id, Array.from(new Set(next)));
    setRecordingTarget(null);
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-shortcuts">
      <div className="mgs-group-header">
        <SettingsSectionHeader
          title="Shortcuts"
          subtitle="Keyboard shortcuts for quick navigation and control."
        />
        {hasOverrides && (
          <button
            type="button"
            className="mgs-pill-btn"
            aria-label="Reset shortcuts to defaults"
            onClick={() => {
              setRecordingTarget(null);
              void onUpdateSettings({ shortcuts: {} });
            }}
          >
            <span className="mgs-shortcut-pair">
              <RotateCcw size={12} aria-hidden="true" />
              <span>Reset Defaults</span>
            </span>
          </button>
        )}
      </div>

      <div className="mgs-shortcuts-search-wrap">
        <Search size={14} className="mgs-search-icon" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search shortcuts"
          placeholder="Search shortcuts..."
          className="mgs-shortcuts-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {SHORTCUT_CATEGORIES.map((category) => {
        const items = DEFAULT_SHORTCUT_DEFINITIONS.filter((def) => {
          if (def.category !== category.id) return false;
          if (!normalizedQuery) return true;
          const bindings = resolveBindingsForShortcut(def.id, overrides);
          return (
            def.label.toLowerCase().includes(normalizedQuery) ||
            bindings.some((b) => b.toLowerCase().includes(normalizedQuery))
          );
        });
        if (items.length === 0) return null;

        return (
          <section className="mgs-group" key={category.id}>
            <div className="mgs-group-header">
              <h3 className="mgs-group-title">{category.title}</h3>
            </div>
            <div className="mgs-card-list">
              {items.map((item) => {
                const bindings = resolveBindingsForShortcut(item.id, overrides);
                const isAddingNew =
                  recordingTarget?.id === item.id && recordingTarget.index === bindings.length;

                return (
                  <div key={item.id} className="mgs-shortcut-row">
                    <span className="mgs-row-title">{item.label}</span>
                    <div className="mgs-shortcut-bindings">
                      {bindings.map((binding, idx) => {
                        const isRecording =
                          recordingTarget?.id === item.id && recordingTarget.index === idx;
                        return (
                          <div key={`${item.id}-${binding}-${idx}`} className="mgs-shortcut-pair">
                            <button
                              type="button"
                              className={`mgs-kbd-chip ${isRecording ? 'mgs-kbd-chip--recording' : ''}`}
                              aria-label={
                                isRecording
                                  ? `Recording shortcut for ${item.label}. Press keys now.`
                                  : `Edit shortcut ${binding} for ${item.label}`
                              }
                              onClick={() => setRecordingTarget({ id: item.id, index: idx })}
                              onKeyDown={(e) => handleChipKeyDown(e, item.id, idx, bindings)}
                            >
                              {isRecording ? 'Press keys...' : binding}
                            </button>
                            <button
                              type="button"
                              className="mgs-shortcut-trash"
                              aria-label={`Remove ${binding} from ${item.label}`}
                              onClick={() => {
                                setRecordingTarget(null);
                                updateBindings(
                                  item.id,
                                  bindings.filter((_, bIdx) => bIdx !== idx)
                                );
                              }}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}

                      {isAddingNew ? (
                        <button
                          type="button"
                          autoFocus
                          className="mgs-kbd-chip mgs-kbd-chip--recording"
                          aria-label={`Recording new shortcut for ${item.label}`}
                          onKeyDown={(e) =>
                            handleChipKeyDown(e, item.id, bindings.length, bindings)
                          }
                        >
                          Press keys...
                        </button>
                      ) : (
                        bindings.length === 0 && (
                          <button
                            type="button"
                            className="mgs-shortcut-trash"
                            aria-label={`Add shortcut for ${item.label}`}
                            onClick={() =>
                              setRecordingTarget({ id: item.id, index: bindings.length })
                            }
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
