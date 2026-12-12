import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Puzzle, Trash2 } from 'lucide-react';
import type { InstalledPlugin, PluginActionResult } from '@multigravity/shared';
import { cleanIpcError } from '../lib/cleanIpcError';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';

export interface PluginsScreenProps {
  accountLabels: string[];
  loadPlugins: () => Promise<InstalledPlugin[]>;
  onInstall: (target: string) => Promise<PluginActionResult>;
  onSetEnabled: (name: string, enabled: boolean) => Promise<PluginActionResult>;
  onUninstall: (name: string) => Promise<PluginActionResult>;
}

export function describePluginResult(
  verb: string,
  result: PluginActionResult
): {
  kind: 'ok' | 'error';
  text: string;
} {
  if (result.failures.length === 0) {
    return {
      kind: 'ok',
      text: `${verb} on ${result.succeeded} account${result.succeeded === 1 ? '' : 's'}.`,
    };
  }
  const detail = result.failures
    .map((f) => `${f.accountLabel}: ${f.error.split('\n')[0]}`)
    .join(' · ');
  return {
    kind: 'error',
    text:
      result.succeeded > 0
        ? `${verb} on ${result.succeeded}, failed on ${result.failures.length} — ${detail}`
        : `Failed on every account — ${detail}`,
  };
}

export function PluginsScreen({
  accountLabels,
  loadPlugins,
  onInstall,
  onSetEnabled,
  onUninstall,
}: PluginsScreenProps) {
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setPlugins(await loadPlugins());
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
    } finally {
      setLoaded(true);
    }
  }, [loadPlugins]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const visible = useMemo(
    () => plugins.filter((p) => matchesSearch(query, p.name, p.source, ...p.skills)),
    [plugins, query]
  );

  const run = async (
    key: string,
    verb: string,
    action: () => Promise<PluginActionResult>
  ): Promise<boolean> => {
    setBusy(key);
    setMessage(null);
    try {
      const result = await action();
      setMessage(describePluginResult(verb, result));
      await refresh();
      return result.failures.length === 0;
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleInstall = async (e: FormEvent) => {
    e.preventDefault();
    const value = target.trim();
    if (!value || busy) return;
    if (await run('install', 'Installed', () => onInstall(value))) setTarget('');
  };

  return (
    <section className="mg-panel mg-skills-panel" aria-label="Plugins">
      <div className="mg-ag-section-header">
        <div>
          <h1 className="mg-task-title">Plugins</h1>
          <p className="mg-muted">
            Plugins bundle skills, rules and tools. Installs and changes apply to all{' '}
            {accountLabels.length} {accountLabels.length === 1 ? 'account' : 'accounts'}.
          </p>
        </div>
      </div>

      <form className="mg-card mg-skill-install" onSubmit={(e) => void handleInstall(e)}>
        <label className="mg-skill-install-label" htmlFor="mg-plugin-target">
          <Puzzle size={14} aria-hidden="true" />
          <span>Install a plugin</span>
        </label>
        <div className="mg-skill-install-row">
          <input
            id="mg-plugin-target"
            type="text"
            className="mg-input"
            aria-label="Plugin name or folder"
            placeholder="plugin-name@marketplace  or  /path/to/plugin-folder"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={busy !== null || accountLabels.length === 0}
          />
          <button
            type="submit"
            className="mg-btn mg-btn--primary"
            disabled={!target.trim() || busy !== null || accountLabels.length === 0}
          >
            {busy === 'install' ? (
              <Loader2 size={14} className="mg-spin" aria-hidden="true" />
            ) : null}
            <span>{busy === 'install' ? 'Installing…' : 'Install'}</span>
          </button>
        </div>
        {accountLabels.length === 0 && (
          <p className="mg-muted mg-skill-hint">Add an account first to install plugins.</p>
        )}
        {message && (
          <div
            className={`mg-callout ${message.kind === 'error' ? 'mg-callout--danger' : ''}`}
            role={message.kind === 'error' ? 'alert' : 'status'}
          >
            {message.text}
          </div>
        )}
      </form>

      <ScreenSearchBar
        value={query}
        onChange={setQuery}
        label="Search plugins"
        placeholder="Search installed plugins..."
        resultCount={visible.length}
      />

      {!loaded ? (
        <div className="mg-muted">Loading plugins…</div>
      ) : plugins.length === 0 ? (
        <div className="mg-ag-empty-card">
          <Puzzle size={22} aria-hidden="true" />
          <strong>No plugins installed</strong>
          <p className="mg-muted">Install one above to extend every account.</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="mg-rail-empty">No plugins match “{query.trim()}”.</div>
      ) : (
        <ul className="mg-skill-list">
          {visible.map((plugin) => {
            const missing = accountLabels.filter((l) => !plugin.installedOn.includes(l));
            return (
              <li key={plugin.name} className="mg-card mg-skill-row">
                <div className="mg-skill-main">
                  <strong>{plugin.name}</strong>
                  {plugin.version && <span className="mg-muted"> v{plugin.version}</span>}
                  {plugin.skills.length > 0 && (
                    <p className="mg-muted mg-skill-desc">Skills: {plugin.skills.join(', ')}</p>
                  )}
                  <div className="mg-skill-meta">
                    {plugin.source && <span>{plugin.source} ·</span>}
                    <span>
                      On {plugin.installedOn.length} of {accountLabels.length}{' '}
                      {accountLabels.length === 1 ? 'account' : 'accounts'}
                    </span>
                    {missing.length > 0 && <span>Missing on: {missing.join(', ')}</span>}
                  </div>
                </div>
                <div className="mg-card-actions">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={plugin.enabled}
                    aria-label={`Toggle ${plugin.name}`}
                    disabled={busy !== null}
                    className={`mg-switch ${plugin.enabled ? 'mg-switch--on' : ''}`}
                    onClick={() =>
                      void run(plugin.name, plugin.enabled ? 'Disabled' : 'Enabled', () =>
                        onSetEnabled(plugin.name, !plugin.enabled)
                      )
                    }
                  >
                    <span className="mg-switch-thumb" />
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn--ghost mg-btn--compact"
                    aria-label={`Uninstall ${plugin.name}`}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(plugin.name, 'Uninstalled', () => onUninstall(plugin.name))
                    }
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    <span>Uninstall</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
