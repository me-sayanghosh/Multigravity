import { useEffect, useRef, useState } from 'react';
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

function MultigravityLogoMark() {
  return (
    <svg
      width="52"
      height="40"
      viewBox="0 0 56 42"
      fill="none"
      aria-hidden="true"
      data-testid="welcome-logo-mark"
      className="mg-welcome-mark-svg"
    >
      <path
        d="M9.5 33.5L16.2 10.5L28 25.5L39.8 10.5L46.5 33.5"
        stroke="currentColor"
        strokeWidth="9.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WelcomeWaveCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;

    const syncSize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (timeSec: number) => {
      if (width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      const startY = Math.floor(height * 0.61);
      const zoneHeight = Math.max(1, height - startY);
      const rows = 24;
      const stepX = 9;

      for (let row = 0; row < rows; row++) {
        const rowFrac = row / (rows - 1);
        const yBase = startY + Math.pow(rowFrac, 1.08) * (zoneHeight * 0.96);
        const topFade = Math.min(1, rowFrac * 3.2);
        const depthFade = Math.sin(rowFrac * Math.PI * 0.92 + 0.12) * topFade;

        for (let x = 4; x < width; x += stepX) {
          const nx = x / width;
          const edgeFade = Math.pow(Math.sin(Math.min(1, Math.max(0, nx)) * Math.PI), 0.7);
          if (edgeFade < 0.04) continue;

          const waveA = Math.sin(nx * 6.4 - timeSec * 1.25 + rowFrac * 4.2);
          const waveB = Math.cos(nx * 3.9 + timeSec * 0.85 - rowFrac * 2.6);
          const waveC = Math.sin(nx * 10.2 - timeSec * 1.65 + rowFrac * 5.8);

          const displacement = (waveA * 24 + waveB * 15 + waveC * 7) * (0.4 + 0.6 * rowFrac);
          const y = yBase + displacement;

          // Rising wave crests glow brighter and larger against dark troughs
          const crestEnergy = Math.min(1, Math.max(0, (-displacement / 38 + 0.52) * 0.92));
          const alpha = Math.min(
            0.88,
            (0.07 + Math.pow(crestEnergy, 1.45) * 0.78) * depthFade * edgeFade
          );
          if (alpha < 0.03) continue;

          const radius = 0.7 + Math.pow(crestEnergy, 1.3) * 1.55;
          const tealMix = Math.min(1, Math.max(0, nx * 0.78 + waveB * 0.22 + (1 - rowFrac) * 0.15));
          const r = Math.round(59 * (1 - tealMix) + 45 * tealMix);
          const g = Math.round(130 * (1 - tealMix) + 212 * tealMix);
          const b = Math.round(246 * (1 - tealMix) + 191 * tealMix);

          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    syncSize();
    const startMs = performance.now();

    if (reducedMotion) {
      drawFrame(0);
    } else {
      const tick = (now: number) => {
        drawFrame((now - startMs) / 1000);
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    const onResize = () => {
      syncSize();
      if (reducedMotion) drawFrame(0);
    };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    observer?.observe(canvas);
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="mg-welcome-wave-canvas"
      data-testid="welcome-wave-canvas"
      aria-hidden="true"
    />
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
      <WelcomeWaveCanvas />

      <div className="mg-welcome-stage">
        <div className="mg-welcome-logo">
          <MultigravityLogoMark />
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
            <span>Continue with Google</span>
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
            <span>Use Business Account</span>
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
            <p className="mg-welcome-wait-hint">
              Finish signing in with Google in your browser. MultiGravity continues on its own once
              you&apos;re done, so you can close the browser tab.
            </p>
          )}

          {pendingMethod && (
            <span className="mg-sr-only" role="status" aria-live="polite">
              {pendingMethod === 'oauth-business'
                ? 'Finish Business Account sign-in in your browser.'
                : 'Finish Google sign-in in your browser.'}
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
              Clicking Continue with Google opens Google&apos;s sign-in page in your default
              browser, through Google&apos;s OAuth flow inside an isolated profile folder.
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
