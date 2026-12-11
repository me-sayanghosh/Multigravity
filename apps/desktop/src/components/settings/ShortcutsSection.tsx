import { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { AppSettings, ShortcutOverridesMap } from '@multigravity/shared';
import {
  DEFAULT_SHORTCUT_DEFINITIONS,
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
  const overrides: ShortcutOverridesMap = settings.shortcuts ?? {};
  const normalizedQuery = query.trim().toLowerCase();

  const updateBindings = (id: string, nextBindings: string[]) => {
    void onUpdateSettings({
      shortcuts: {
        ...overrides,
        [id]: nextBindings,
      },
    });
  };

  return (
    <div className="mgs-section-stack" data-testid="settings-section-shortcuts">
      <SettingsSectionHeader
        title="Shortcuts"
        subtitle="Keyboard shortcuts for quick navigation and control."
      />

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
                return (
                  <div key={item.id} className="mgs-shortcut-row">
                    <span className="mgs-row-title">{item.label}</span>
                    <div className="mgs-shortcut-bindings">
                      {bindings.length === 0 ? (
                        <button
                          type="button"
                          className="mgs-shortcut-trash"
                          aria-label={`Add shortcut for ${item.label}`}
                          onClick={() => updateBindings(item.id, ['⇧ + ⌘ + A'])}
                        >
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      ) : (
                        bindings.map((binding, idx) => (
                          <div key={`${item.id}-${binding}-${idx}`} className="mgs-shortcut-pair">
                            <span className="mgs-kbd-chip">{binding}</span>
                            <button
                              type="button"
                              className="mgs-shortcut-trash"
                              aria-label={`Remove ${binding} from ${item.label}`}
                              onClick={() =>
                                updateBindings(
                                  item.id,
                                  bindings.filter((_, bIdx) => bIdx !== idx)
                                )
                              }
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        ))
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
