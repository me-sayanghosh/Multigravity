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

export function AntigravityIdeVisual() {
  return (
    <div className="ag-visual-card ag-visual-card--ide">
      <div className="ag-ide-window">
        <div className="ag-ide-tabs">
          <span className="ag-ide-tab">Implementation plan</span>
          <span className="ag-ide-tab ag-ide-tab--active">LoginButton.tsx</span>
        </div>
        <div className="ag-ide-split">
          <div className="ag-ide-plan-pane">
            <div className="ag-ide-plan-heading">Agent Plan</div>
            <div className="ag-ide-plan-step">1. Add passkey auth button state</div>
            <div className="ag-ide-plan-step">2. Wire ARIA status announcements</div>
            <div className="ag-ide-plan-step">3. Verify Playwright keyboard flow</div>
          </div>
          <div className="ag-ide-code-pane">
            <div className="ag-ide-code-line">
              <span className="ag-tok-kw">export function</span>{' '}
              <span className="ag-tok-fn">LoginButton</span>() {'{'}
            </div>
            <div className="ag-ide-code-line">
              {'  '}
              <span className="ag-tok-kw">return</span> &lt;<span className="ag-tok-tag">button</span>{' '}
              onClick={'{'}handleAuth
            </div>
            <div className="ag-ide-intellisense">
              <div className="ag-ide-suggest ag-ide-suggest--active">handleAuthPasskey</div>
              <div className="ag-ide-suggest">handleAuthRedirect</div>
              <div className="ag-ide-suggest">handleAuthRefresh</div>
            </div>
            <div className="ag-ide-code-line">{'}'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AntigravitySdkVisual() {
  return (
    <div className="ag-visual-card ag-visual-card--sdk">
      <div className="ag-sdk-orbit-ring" aria-hidden="true" />
      <div className="ag-sdk-center">
        <div className="ag-sdk-wordmark">Antigravity SDK</div>
        <pre className="ag-sdk-snippet">
          <code>
            from antigravity import Agent, Harness{'\n'}
            agent = Agent(model=&quot;gemini-4-neon&quot;, harness=Harness.local()){'\n'}
            agent.run(&quot;Audit and optimize test suite&quot;)
          </code>
        </pre>
      </div>
    </div>
  );
}

export function FeatureSurfaceVisual({ surface }: { surface: 'app' | 'cli' | 'ide' | 'sdk' }) {
  switch (surface) {
    case 'app':
      return <AntigravityAppVisual />;
    case 'cli':
      return <AntigravityCliVisual />;
    case 'ide':
      return <AntigravityIdeVisual />;
    case 'sdk':
      return <AntigravitySdkVisual />;
  }
}
