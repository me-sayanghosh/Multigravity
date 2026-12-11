import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import {
  APP_NAME,
  getErrorMessage,
  type AccountAuthMethod,
  type EngineHealthStatus,
} from '@multigravity/shared';

export interface WelcomeSignInScreenProps {
  engineHealth: EngineHealthStatus | null;
  customAgyPath?: string | null;
  defaultTroubleOpen?: boolean;
  defaultPendingMethod?: AccountAuthMethod | null;
  onSignIn: (authMethod: AccountAuthMethod) => Promise<void> | void;
  onCancelSignIn?: () => Promise<void> | void;
  onRecheckEngine?: () => Promise<void> | void;
  onSaveCustomAgyPath?: (customPath: string | null) => Promise<void> | void;
  onOpenExternalUrl?: (url: string) => Promise<void> | void;
}

function MultigravityArchMark() {
  return (
    <svg
      width="42"
      height="42"
      viewBox="0 0 42 42"
      fill="none"
      aria-hidden="true"
      className="mg-welcome-mark-svg"
    >
      <path
        d="M21 5.2C23.1 5.2 24.4 6.6 25.5 9.1L34.7 31.6C35.5 33.6 34.4 35.4 32.3 35.4C30.4 35.4 29.1 34.1 27.6 31.8C25.3 28.1 23.4 25.9 21 25.9C18.6 25.9 16.7 28.1 14.4 31.8C12.9 34.1 11.6 35.4 9.7 35.4C7.6 35.4 6.5 33.6 7.3 31.6L16.5 9.1C17.6 6.6 18.9 5.2 21 5.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

function GoogleGIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M16.92 9.2c0-.58-.05-1.14-.15-1.68H9v3.18h4.44a3.8 3.8 0 0 1-1.65 2.49v2.07h2.67c1.56-1.44 2.46-3.56 2.46-6.06Z"
        fill="currentColor"
      />
      <path
        d="M9 17.25c2.23 0 4.1-.74 5.46-2l-2.67-2.07c-.74.5-1.68.8-2.79.8-2.15 0-3.97-1.45-4.62-3.4H1.62v2.13A8.24 8.24 0 0 0 9 17.25Z"
        fill="currentColor"
      />
      <path
        d="M4.38 10.58A4.96 4.96 0 0 1 4.12 9c0-.55.1-1.08.26-1.58V5.29H1.62A8.24 8.24 0 0 0 .75 9c0 1.33.32 2.59.87 3.71l2.76-2.13Z"
        fill="currentColor"
      />
      <path
        d="M9 4.02c1.21 0 2.3.42 3.16 1.24l2.37-2.37C13.09 1.54 11.22.75 9 .75a8.24 8.24 0 0 0-7.38 4.54l2.76 2.13C5.03 5.47 6.85 4.02 9 4.02Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function WelcomeSignInScreen({
  engineHealth,
  customAgyPath = null,
  defaultTroubleOpen = false,
  defaultPendingMethod = null,
  onSignIn,
  onCancelSignIn,
  onRecheckEngine,
  onSaveCustomAgyPath,
  onOpenExternalUrl,
}: WelcomeSignInScreenProps) {
  const [troubleOpen, setTroubleOpen] = useState(defaultTroubleOpen);
  const [pendingMethod, setPendingMethod] = useState<AccountAuthMethod | null>(
    defaultPendingMethod
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [customPathDraft, setCustomPathDraft] = useState(customAgyPath ?? '');
  const [checkingCli, setCheckingCli] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const cliMissing = engineHealth !== null && !engineHealth.installed;
  const installCmd = 'curl -fsSL https://antigravity.google/cli/install.sh | bash';

  const handleStartSignIn = async (method: AccountAuthMethod) => {
    if (pendingMethod !== null) return;
    setErrorMessage(null);
    if (cliMissing) {
      setTroubleOpen(true);
      setErrorMessage(
        'Antigravity CLI (agy) is not installed on this machine. Install it below and click Re-check.'
      );
      return;
    }
    setPendingMethod(method);
    try {
      await onSignIn(method);
    } catch (err) {
      setErrorMessage(getErrorMessage(err));
    } finally {
      setPendingMethod(null);
    }
  };

  const handleCancel = async () => {
    if (!pendingMethod) return;
    try {
      await onCancelSignIn?.();
    } finally {
      setPendingMethod(null);
    }
  };

  const handleRecheck = async () => {
    if (checkingCli) return;
    setCheckingCli(true);
    try {
      await onRecheckEngine?.();
    } finally {
      setCheckingCli(false);
    }
  };

  const handleSavePath = async () => {
    if (checkingCli) return;
    setCheckingCli(true);
    setErrorMessage(null);
    try {
      await onSaveCustomAgyPath?.(customPathDraft.trim() || null);
      await onRecheckEngine?.();
    } catch (err) {
      setErrorMessage(getErrorMessage(err));
    } finally {
      setCheckingCli(false);
    }
  };

  const handleCopyInstallCmd = async () => {
    try {
      await navigator.clipboard?.writeText(installCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard API may be unavailable in headless environments
    }
  };

  return (
    <main
      className="mg-welcome-screen"
      data-testid="welcome-signin-screen"
      aria-label={`Welcome to ${APP_NAME}`}
    >
      <div className="mg-welcome-aurora" aria-hidden="true" />
      <div className="mg-welcome-halftone" aria-hidden="true" />

      <div className="mg-welcome-stage">
        <div className="mg-welcome-logo">
          <MultigravityArchMark />
        </div>
        <h1 className="mg-welcome-title">Welcome to {APP_NAME}!</h1>

        <div className="mg-welcome-card">
          <button
            type="button"
            className={`mg-welcome-btn mg-welcome-btn--google ${
              pendingMethod === 'oauth-personal' ? 'mg-welcome-btn--loading' : ''
            }`}
            aria-busy={pendingMethod === 'oauth-personal'}
            disabled={pendingMethod !== null}
            onClick={() => void handleStartSignIn('oauth-personal')}
          >
            <GoogleGIcon />
            <span>
              {pendingMethod === 'oauth-personal'
                ? 'Continue in Browser...'
                : 'Continue with Google'}
            </span>
            {pendingMethod === 'oauth-personal' && (
              <span
                className="mg-welcome-btn-loader"
                data-testid="welcome-browser-loader"
                aria-hidden="true"
              >
                <span className="mg-welcome-btn-ring" />
              </span>
            )}
          </button>

          <button
            type="button"
            className={`mg-welcome-btn mg-welcome-btn--business ${
              pendingMethod === 'oauth-business' ? 'mg-welcome-btn--loading' : ''
            }`}
            aria-busy={pendingMethod === 'oauth-business'}
            disabled={pendingMethod !== null}
            onClick={() => void handleStartSignIn('oauth-business')}
          >
            <span>
              {pendingMethod === 'oauth-business'
                ? 'Continue in Browser...'
                : 'Use Business Account'}
            </span>
            {pendingMethod === 'oauth-business' && (
              <span
                className="mg-welcome-btn-loader"
                data-testid="welcome-browser-loader"
                aria-hidden="true"
              >
                <span className="mg-welcome-btn-ring" />
              </span>
            )}
          </button>

          {pendingMethod && (
            <span className="mg-sr-only" role="status" aria-live="polite">
              {pendingMethod === 'oauth-business'
                ? 'Continue Business Account sign-in in your browser.'
                : 'Continue Google sign-in in your browser.'}
            </span>
          )}

          {errorMessage && (
            <div className="mg-welcome-error" role="alert">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="mg-welcome-footer-links">
          <button
            type="button"
            className="mg-welcome-trouble-btn"
            aria-expanded={troubleOpen}
            onClick={() => setTroubleOpen((prev) => !prev)}
          >
            Having trouble signing in?
          </button>
          {pendingMethod && (
            <>
              <span className="mg-welcome-footer-sep" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                className="mg-welcome-trouble-btn mg-welcome-cancel-link"
                onClick={() => void handleCancel()}
              >
                Cancel
              </button>
            </>
          )}
        </div>

        {troubleOpen && (
          <section
            className="mg-welcome-trouble-panel"
            aria-label="Sign-in troubleshooting"
            data-testid="welcome-trouble-panel"
          >
            <div className="mg-welcome-trouble-header">
              <span>Sign-In Troubleshooting</span>
              {engineHealth?.installed ? (
                <span className="mg-welcome-cli-badge mg-welcome-cli-badge--ready">
                  <CheckCircle2 size={11} aria-hidden="true" />
                  <span>agy {engineHealth.version ?? 'ready'}</span>
                </span>
              ) : (
                <span className="mg-welcome-cli-badge mg-welcome-cli-badge--missing">
                  <AlertTriangle size={11} aria-hidden="true" />
                  <span>{cliMissing ? 'CLI missing' : 'Checking CLI…'}</span>
                </span>
              )}
            </div>

            <p className="mg-welcome-trouble-copy">
              Clicking Continue with Google opens your default browser to authenticate through
              Google&apos;s OAuth flow inside an isolated profile folder.
            </p>

            {cliMissing && (
              <>
                <pre className="mg-welcome-code-box">
                  {`# macOS / Linux\n${installCmd}\n\n# Windows PowerShell\nirm https://antigravity.google/cli/install.ps1 | iex`}
                </pre>
                <div>
                  <button
                    type="button"
                    className="mg-welcome-mini-btn"
                    onClick={() => void handleCopyInstallCmd()}
                  >
                    {copiedCmd ? (
                      <>
                        <Check size={12} aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} aria-hidden="true" />
                        <span>Copy macOS/Linux Install Command</span>
                      </>
                    )}
                  </button>
                </div>
              </>
            )}

            {onSaveCustomAgyPath && (
              <div className="mg-welcome-path-row">
                <input
                  type="text"
                  className="mg-welcome-input"
                  aria-label="Custom agy binary path"
                  placeholder="Optional custom agy path (e.g. /opt/homebrew/bin/agy)"
                  value={customPathDraft}
                  onChange={(e) => setCustomPathDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="mg-welcome-mini-btn"
                  disabled={checkingCli}
                  onClick={() => void handleSavePath()}
                >
                  Save Path
                </button>
              </div>
            )}

            <div className="mg-welcome-trouble-actions">
              {onRecheckEngine && (
                <button
                  type="button"
                  className="mg-welcome-mini-btn"
                  disabled={checkingCli}
                  onClick={() => void handleRecheck()}
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>{checkingCli ? 'Checking…' : 'Re-check CLI'}</span>
                </button>
              )}

              {onOpenExternalUrl && (
                <button
                  type="button"
                  className="mg-welcome-mini-btn"
                  onClick={() => void onOpenExternalUrl('https://antigravity.google')}
                >
                  <ExternalLink size={12} aria-hidden="true" />
                  <span>Antigravity Help</span>
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
