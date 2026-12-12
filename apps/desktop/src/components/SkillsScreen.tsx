import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ExternalLink, Github, Loader2, Sparkles, Trash2 } from 'lucide-react';
import type { InstalledSkill } from '@multigravity/shared';
import { cleanIpcError } from '../lib/cleanIpcError';
import { formatRelativeTime } from '../lib/formatRelativeTime';
import { matchesSearch, ScreenSearchBar } from './ScreenSearchBar';

export interface SkillsScreenProps {
  accountCount: number;
  loadSkills: () => Promise<InstalledSkill[]>;
  onInstall: (link: string) => Promise<InstalledSkill[]>;
  onRemove: (name: string) => Promise<void>;
  onOpenExternal?: (url: string) => void;
}

export function SkillsScreen({
  accountCount,
  loadSkills,
  onInstall,
  onRemove,
  onOpenExternal,
}: SkillsScreenProps) {
  const [skills, setSkills] = useState<InstalledSkill[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [link, setLink] = useState('');
  const [installing, setInstalling] = useState(false);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSkills(await loadSkills());
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
    } finally {
      setLoaded(true);
    }
  }, [loadSkills]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const visible = useMemo(
    () => skills.filter((s) => matchesSearch(query, s.name, s.description, s.sourceUrl)),
    [skills, query]
  );

  const handleInstall = async (e: FormEvent) => {
    e.preventDefault();
    const value = link.trim();
    if (!value || installing) return;
    setInstalling(true);
    setMessage(null);
    try {
      const added = await onInstall(value);
      setLink('');
      setMessage({
        kind: 'ok',
        text: `Installed ${added.map((s) => s.name).join(', ')}. Now available to ${
          accountCount === 1 ? 'your account' : `all ${accountCount} accounts`
        }.`,
      });
      await refresh();
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
    } finally {
      setInstalling(false);
    }
  };

  const handleRemove = async (name: string) => {
    setMessage(null);
    try {
      await onRemove(name);
      await refresh();
    } catch (err) {
      setMessage({ kind: 'error', text: cleanIpcError(err) });
    }
  };

  return (
    <section className="mg-panel mg-skills-panel" aria-label="Skills">
      <div className="mg-ag-section-header">
        <div>
          <h1 className="mg-task-title">Skills</h1>
          <p className="mg-muted">
            Install a skill once from GitHub and every account you sign in with can use it.
          </p>
        </div>
      </div>

      <form className="mg-card mg-skill-install" onSubmit={(e) => void handleInstall(e)}>
        <label className="mg-skill-install-label" htmlFor="mg-skill-link">
          <Github size={14} aria-hidden="true" />
          <span>Install from GitHub</span>
        </label>
        <div className="mg-skill-install-row">
          <input
            id="mg-skill-link"
            type="url"
            className="mg-input"
            aria-label="GitHub link to a skill"
            placeholder="https://github.com/owner/repo  or  …/tree/main/skills/my-skill"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            disabled={installing}
          />
          <button
            type="submit"
            className="mg-btn mg-btn--primary"
            disabled={!link.trim() || installing}
          >
            {installing ? <Loader2 size={14} className="mg-spin" aria-hidden="true" /> : null}
            <span>{installing ? 'Installing…' : 'Install'}</span>
          </button>
        </div>
        <p className="mg-muted mg-skill-hint">
          Paste a repository or a folder link. Every folder containing a SKILL.md is installed.
        </p>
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
        label="Search skills"
        placeholder="Search installed skills..."
        resultCount={visible.length}
      />

      {!loaded ? (
        <div className="mg-muted">Loading skills…</div>
      ) : skills.length === 0 ? (
        <div className="mg-ag-empty-card">
          <Sparkles size={22} aria-hidden="true" />
          <strong>No skills installed yet</strong>
          <p className="mg-muted">Paste a GitHub link above to add your first skill.</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="mg-rail-empty">No skills match “{query.trim()}”.</div>
      ) : (
        <ul className="mg-skill-list">
          {visible.map((skill) => (
            <li key={skill.name} className="mg-card mg-skill-row">
              <div className="mg-skill-main">
                <strong>{skill.name}</strong>
                <p className="mg-muted mg-skill-desc">
                  {skill.description || 'No description provided.'}
                </p>
                <div className="mg-skill-meta">
                  <span>{formatRelativeTime(skill.installedAt, true)}</span>
                  <span>·</span>
                  <span>
                    Shared with {accountCount} {accountCount === 1 ? 'account' : 'accounts'}
                  </span>
                  {skill.sourceUrl && (
                    <>
                      <span>·</span>
                      <button
                        type="button"
                        className="mg-link-btn"
                        onClick={() => onOpenExternal?.(skill.sourceUrl!)}
                      >
                        <ExternalLink size={11} aria-hidden="true" />
                        <span>Source</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="mg-btn mg-btn--ghost mg-btn--compact"
                aria-label={`Remove skill ${skill.name}`}
                onClick={() => void handleRemove(skill.name)}
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Remove</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
