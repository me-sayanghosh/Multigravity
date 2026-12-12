import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Plus, Puzzle, Trash2, X } from 'lucide-react';
import type { InstalledPlugin, MarketplacePlugin, PluginActionResult } from '@multigravity/shared';
import { cleanIpcError } from '../lib/cleanIpcError';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';

export interface PluginsScreenProps {
  accountLabels: string[];
  loadPlugins: () => Promise<InstalledPlugin[]>;
  loadCatalog: () => Promise<MarketplacePlugin[]>;
  onInstallCatalog: (id: string) => Promise<PluginActionResult>;
  onInstall: (target: string) => Promise<PluginActionResult>;
  onSetEnabled: (name: string, enabled: boolean) => Promise<PluginActionResult>;
  onUninstall: (name: string) => Promise<PluginActionResult>;
}

type Tab = 'marketplace' | 'installed';
const SECTION_ORDER = [
  'Google Workspace',
  'Build with Google',
  'Science & Research',
  'Partners',
  'More plugins',
];
const COLLAPSED_ROWS = 6;

export function describePluginResult(
  verb: string,
  result: PluginActionResult
): { kind: 'ok' | 'error'; text: string } {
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

/** Groups catalog plugins into ordered marketplace sections. */
export function groupCatalog(
  plugins: readonly MarketplacePlugin[]
): Array<[string, MarketplacePlugin[]]> {
  const map = new Map<string, MarketplacePlugin[]>();
  for (const p of plugins) map.set(p.category, [...(map.get(p.category) ?? []), p]);
  return [...map.entries()].sort(
    (a, b) => (SECTION_ORDER.indexOf(a[0]) + 1 || 99) - (SECTION_ORDER.indexOf(b[0]) + 1 || 99)
  );
}

function PluginLogo({ plugin, size = 40 }: { plugin: MarketplacePlugin; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (plugin.logo && !failed) {
    return (
      <img
        className="mg-mkt-logo"
        src={plugin.logo}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className="mg-mkt-logo mg-mkt-logo--fallback"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {plugin.displayName.charAt(0).toUpperCase()}
    </span>
  );
}

export function PluginsScreen({
  accountLabels,
  loadPlugins,
  loadCatalog,
  onInstallCatalog,
  onInstall,
  onSetEnabled,
  onUninstall,
}: PluginsScreenProps) {
  const [tab, setTab] = useState<Tab>('marketplace');
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const [catalog, setCatalog] = useState<MarketplacePlugin[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [manual, setManual] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<MarketplacePlugin | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [installed, cat] = await Promise.all([loadPlugins(), loadCatalog()]);
      setPlugins(installed);
      setCatalog(cat);
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
    } finally {
      setLoaded(true);
    }
  }, [loadPlugins, loadCatalog]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const installedNames = useMemo(() => new Set(plugins.map((p) => p.name)), [plugins]);

  const run = async (key: string, verb: string, action: () => Promise<PluginActionResult>) => {
    setBusy(key);
    setMessage(null);
    try {
      setMessage(describePluginResult(verb, await action()));
      await refresh();
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
    } finally {
      setBusy(null);
    }
  };

  const noAccounts = accountLabels.length === 0;
  const visibleCatalog = useMemo(
    () =>
      catalog.filter((p) =>
        matchesSearch(query, p.displayName, p.name, p.description, p.category, ...p.keywords)
      ),
    [catalog, query]
  );
  const visibleInstalled = useMemo(
    () => plugins.filter((p) => matchesSearch(query, p.name, p.source, ...p.skills)),
    [plugins, query]
  );
  const featured = useMemo(
    () =>
      catalog.find(
        (p) => p.logo && !installedNames.has(p.name) && p.category === 'Build with Google'
      ) ?? catalog.find((p) => !installedNames.has(p.name)),
    [catalog, installedNames]
  );
  const showFeatured = tab === 'marketplace' && !query.trim() && featured;

  const addButton = (p: MarketplacePlugin) =>
    installedNames.has(p.name) ? (
      <span className="mg-mkt-added" title="Installed on your accounts">
        <Check size={15} aria-hidden="true" />
      </span>
    ) : (
      <button
        type="button"
        className="mg-mkt-add"
        aria-label={`Add ${p.displayName}`}
        disabled={busy !== null || noAccounts}
        onClick={(e) => {
          e.stopPropagation();
          void run(p.id, 'Installed', () => onInstallCatalog(p.id));
        }}
      >
        {busy === p.id ? (
          <Loader2 size={15} className="mg-spin" aria-hidden="true" />
        ) : (
          <Plus size={16} aria-hidden="true" />
        )}
      </button>
    );

  return (
    <section className="mg-panel mg-mkt" aria-label="Plugins">
      <div className="mg-mkt-header">
        <h1 className="mg-task-title">Customizations</h1>
        <div className="mg-segmented" role="tablist" aria-label="Plugins view">
          {(['marketplace', 'installed'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`mg-segmented-btn ${tab === t ? 'mg-segmented-btn--active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'marketplace'
                ? 'Marketplace'
                : `Installed${plugins.length ? ` (${plugins.length})` : ''}`}
            </button>
          ))}
        </div>
      </div>

      <ScreenSearchBar
        value={query}
        onChange={setQuery}
        label="Search plugins"
        placeholder="Search customizations..."
        resultCount={tab === 'marketplace' ? visibleCatalog.length : visibleInstalled.length}
      />

      {message && (
        <div
          className={`mg-callout ${message.kind === 'error' ? 'mg-callout--danger' : ''}`}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </div>
      )}
      {noAccounts && (
        <p className="mg-muted">Add an account first — plugins install on every account.</p>
      )}

      {!loaded ? (
        <div className="mg-muted">Loading plugins…</div>
      ) : tab === 'marketplace' ? (
        <>
          {showFeatured && (
            <div className="mg-mkt-featured">
              <div className="mg-mkt-featured-art" aria-hidden="true">
                <PluginLogo plugin={featured} size={72} />
              </div>
              <div className="mg-mkt-featured-body">
                <span className="mg-muted mg-mkt-eyebrow">Featured</span>
                <h2>{featured.displayName}</h2>
                <p className="mg-muted">{featured.description}</p>
                <div className="mg-mkt-featured-actions">
                  <button
                    type="button"
                    className="mg-btn mg-btn--primary"
                    disabled={busy !== null || noAccounts}
                    onClick={() =>
                      void run(featured.id, 'Installed', () => onInstallCatalog(featured.id))
                    }
                  >
                    {busy === featured.id ? (
                      <Loader2 size={14} className="mg-spin" aria-hidden="true" />
                    ) : (
                      <Plus size={14} aria-hidden="true" />
                    )}
                    <span>Add</span>
                  </button>
                  <button
                    type="button"
                    className="mg-btn mg-btn--ghost"
                    onClick={() => setDetails(featured)}
                  >
                    Details
                  </button>
                </div>
              </div>
            </div>
          )}

          {catalog.length === 0 ? (
            <div className="mg-ag-empty-card">
              <Puzzle size={22} aria-hidden="true" />
              <strong>Marketplace catalog not found</strong>
              <p className="mg-muted">
                Open Antigravity once so it downloads the plugin catalog, then reopen this screen.
                You can still install from a folder under Installed.
              </p>
            </div>
          ) : visibleCatalog.length === 0 ? (
            <div className="mg-rail-empty">No plugins match “{query.trim()}”.</div>
          ) : (
            groupCatalog(visibleCatalog).map(([section, items]) => {
              const open = expanded.has(section) || query.trim().length > 0;
              const shown = open ? items : items.slice(0, COLLAPSED_ROWS);
              return (
                <div key={section} className="mg-mkt-section">
                  <h2 className="mg-mkt-section-title">{section}</h2>
                  <div className="mg-mkt-grid">
                    {shown.map((p) => (
                      <div
                        key={p.id}
                        role="button"
                        tabIndex={0}
                        className="mg-mkt-row"
                        onClick={() => setDetails(p)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDetails(p);
                          }
                        }}
                      >
                        <PluginLogo plugin={p} />
                        <span className="mg-mkt-row-text">
                          <strong>{p.displayName}</strong>
                          <span className="mg-muted">{p.description}</span>
                        </span>
                        {addButton(p)}
                      </div>
                    ))}
                  </div>
                  {items.length > COLLAPSED_ROWS && !query.trim() && (
                    <button
                      type="button"
                      className="mg-link-btn mg-mkt-more"
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(section)) next.delete(section);
                          else next.add(section);
                          return next;
                        })
                      }
                    >
                      {open ? 'Show fewer' : `See ${items.length - COLLAPSED_ROWS} more`}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </>
      ) : (
        <>
          <form
            className="mg-card mg-skill-install"
            onSubmit={(e) => {
              e.preventDefault();
              const value = manual.trim();
              if (!value || busy) return;
              void run('install', 'Installed', () => onInstall(value)).then(() => setManual(''));
            }}
          >
            <label className="mg-skill-install-label" htmlFor="mg-plugin-target">
              <Puzzle size={14} aria-hidden="true" />
              <span>Install from a folder or name</span>
            </label>
            <div className="mg-skill-install-row">
              <input
                id="mg-plugin-target"
                type="text"
                className="mg-input"
                aria-label="Plugin name or folder"
                placeholder="plugin-name@marketplace  or  /path/to/plugin-folder"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                disabled={busy !== null || noAccounts}
              />
              <button
                type="submit"
                className="mg-btn mg-btn--primary"
                disabled={!manual.trim() || busy !== null || noAccounts}
              >
                {busy === 'install' ? (
                  <Loader2 size={14} className="mg-spin" aria-hidden="true" />
                ) : null}
                <span>{busy === 'install' ? 'Installing…' : 'Install'}</span>
              </button>
            </div>
          </form>

          {plugins.length === 0 ? (
            <div className="mg-ag-empty-card">
              <Puzzle size={22} aria-hidden="true" />
              <strong>No plugins installed</strong>
              <p className="mg-muted">Browse the Marketplace to extend every account.</p>
            </div>
          ) : visibleInstalled.length === 0 ? (
            <div className="mg-rail-empty">No plugins match “{query.trim()}”.</div>
          ) : (
            <ul className="mg-skill-list">
              {visibleInstalled.map((plugin) => {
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
                        {missing.length > 0 && (
                          <button
                            type="button"
                            className="mg-link-btn"
                            disabled={busy !== null}
                            onClick={() => {
                              const entry = catalog.find((c) => c.name === plugin.name);
                              void run(plugin.name, 'Installed', () =>
                                entry ? onInstallCatalog(entry.id) : onInstall(plugin.name)
                              );
                            }}
                          >
                            Add to {missing.length} more
                          </button>
                        )}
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
        </>
      )}

      {details && (
        <div className="mg-modal-backdrop" role="presentation" onClick={() => setDetails(null)}>
          <div
            className="mg-modal mg-mkt-details"
            role="dialog"
            aria-modal="true"
            aria-label={`${details.displayName} details`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mg-mkt-details-head">
              <PluginLogo plugin={details} size={48} />
              <div>
                <h2>{details.displayName}</h2>
                <span className="mg-muted">
                  {[details.author, details.version && `v${details.version}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <button
                type="button"
                className="mg-btn mg-btn--ghost mg-btn--compact"
                aria-label="Close details"
                onClick={() => setDetails(null)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <p>{details.description}</p>
            {details.suggestedPrompts.length > 0 && (
              <>
                <h3 className="mg-mkt-section-title">Try asking</h3>
                <ul className="mg-mkt-prompts">
                  {details.suggestedPrompts.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </>
            )}
            <div className="mg-mkt-featured-actions">
              {installedNames.has(details.name) ? (
                <span className="mg-muted">Installed</span>
              ) : (
                <button
                  type="button"
                  className="mg-btn mg-btn--primary"
                  disabled={busy !== null || noAccounts}
                  onClick={() => {
                    const id = details.id;
                    setDetails(null);
                    void run(id, 'Installed', () => onInstallCatalog(id));
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Add to all accounts</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
