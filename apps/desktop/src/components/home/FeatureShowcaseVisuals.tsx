import { ArrowUp, ChevronDown, GitBranch, Laptop, Plus, Sparkles } from 'lucide-react';
import { AntigravityArchMark } from './AntigravityMarks';

export function AntigravityAppVisual() {
  return (
    <div className="ag-visual-card ag-visual-card--app">
      <div className="ag-visual-rainbow-halo" aria-hidden="true" />
      <div className="ag-app-mockup">
        <div className="ag-app-mockup-top">
          <span className="ag-app-pill-folder">new-project</span>
          <span className="ag-app-pill-model">
            <Sparkles size={11} aria-hidden="true" />
            <span>Gemini 3.5 Flash</span>
            <ChevronDown size={11} aria-hidden="true" />
          </span>
        </div>
        <div className="ag-app-mockup-prompt">
          Build a zero-downtime billing webhook handler with automated integration tests...
        </div>
        <div className="ag-app-mockup-bottom">
          <div className="ag-app-mode-chip">
            <Laptop size={12} aria-hidden="true" />
            <span>Local</span>
            <ChevronDown size={11} aria-hidden="true" />
          </div>
          <div className="ag-app-mockup-actions">
            <span className="ag-app-plus-dot">
              <Plus size={12} aria-hidden="true" />
            </span>
            <span className="ag-app-send-dot">
              <ArrowUp size={12} aria-hidden="true" />
            </span>
          </div>
        </div>
        <div className="ag-app-worktree-popover">
          <div className="ag-app-worktree-row ag-app-worktree-row--active">
            <Laptop size={13} aria-hidden="true" />
            <span>Local</span>
          </div>
          <div className="ag-app-worktree-row">
            <GitBranch size={13} aria-hidden="true" />
            <span>New Worktree</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AntigravityCliVisual() {
  return (
    <div className="ag-visual-card ag-visual-card--cli">
      <div className="ag-cli-stars" aria-hidden="true" />
      <div className="ag-cli-terminal">
        <div className="ag-cli-header">
          <span className="ag-cli-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="ag-cli-title">agy — ~/workspace/core</span>
        </div>
        <div className="ag-cli-body">
          <div className="ag-cli-banner">
            <AntigravityArchMark size={26} />
            <div>
              <div className="ag-cli-welcome">Welcome to Antigravity CLI!</div>
              <div className="ag-cli-theme-row">
                <span>Theme:</span>
                <span className="ag-cli-theme-active">&gt; dark</span>
                <span>light</span>
              </div>
            </div>
          </div>
          <pre className="ag-cli-diff">
            <code>
              <span className="ag-cli-diff-ctx">func greet(name string) string {'{'}</span>
              {'\n'}
              <span className="ag-cli-diff-del">- return &quot;Hello &quot; + name</span>
              {'\n'}
              <span className="ag-cli-diff-add">
                + return fmt.Sprintf(&quot;Liftoff, %s!&quot;, name)
              </span>
              {'\n'}
              <span className="ag-cli-diff-ctx">{'}'}</span>
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}
