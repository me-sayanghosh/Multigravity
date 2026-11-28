import { useState, type FormEvent } from 'react';
import { BookmarkPlus, Layers, Play, Trash2 } from 'lucide-react';
import type { WorkspacePreset } from '@multigravity/shared';

interface WorkspacePresetsPanelProps {
  presets: WorkspacePreset[];
  canSaveCurrent: boolean;
  onSavePreset: (name: string) => Promise<void> | void;
  onLaunchPreset: (presetId: string) => Promise<void> | void;
  onDeletePreset: (presetId: string) => Promise<void> | void;
}

export function WorkspacePresetsPanel({
  presets,
  canSaveCurrent,
  onSavePreset,
  onLaunchPreset,
  onDeletePreset,
}: WorkspacePresetsPanelProps) {
  const [name, setName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !canSaveCurrent || busyId) return;
    setBusyId('__save__');
    try {
      await onSavePreset(trimmed);
      setName('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mg-card" aria-label="Saved workspace presets">
      <div className="mg-card-row">
        <div>
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Layers size={15} aria-hidden="true" />
            <span>Saved Workspace Presets ({presets.length})</span>
          </strong>
          <div className="mg-muted" style={{ fontSize: 12 }}>
            Save active multi-account workspace folders, models, and effort settings to launch
            parallel workspaces in one click.
          </div>
        </div>
      </div>

      <form className="mg-inline-edit" onSubmit={(e) => void handleSave(e)}>
        <input
          type="text"
          aria-label="Workspace preset name"
          className="mg-input"
          placeholder="Preset name (e.g. Open my 4 workspaces)"
          value={name}
          disabled={!canSaveCurrent || busyId !== null}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          className="mg-btn mg-btn--primary"
          disabled={!name.trim() || !canSaveCurrent || busyId !== null}
        >
          <BookmarkPlus size={14} aria-hidden="true" />
          <span>Save Layout</span>
        </button>
      </form>

      {presets.length === 0 ? (
        <div className="mg-rail-empty">No workspace presets saved yet.</div>
      ) : (
        <div className="mg-account-list">
          {presets.map((preset) => (
            <div key={preset.id} className="mg-card">
              <div className="mg-card-row">
                <div>
                  <div className="mg-card-title">{preset.name}</div>
                  <div className="mg-muted" style={{ fontSize: 12 }}>
                    {preset.slots.length} workspace slot{preset.slots.length === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="mg-card-actions">
                  <button
                    type="button"
                    className="mg-btn mg-btn--primary"
                    disabled={busyId !== null}
                    onClick={async () => {
                      setBusyId(preset.id);
                      try {
                        await onLaunchPreset(preset.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Play size={13} aria-hidden="true" />
                    <span>Launch Preset</span>
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn--danger"
                    aria-label={`Delete preset ${preset.name}`}
                    disabled={busyId !== null}
                    onClick={async () => {
                      setBusyId(preset.id);
                      try {
                        await onDeletePreset(preset.id);
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
