import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WelcomeSignInScreen } from './WelcomeSignInScreen';

describe('WelcomeSignInScreen', () => {
  it('renders clean full-screen onboarding with Google & Business sign-in pills and trouble link', () => {
    const html = renderToStaticMarkup(
      <WelcomeSignInScreen
        engineHealth={{
          installed: true,
          binaryPath: '/usr/local/bin/agy',
          version: '1.5.28',
          pinnedVersion: '1.5.19',
          compatible: true,
        }}
        onSignIn={() => {}}
      />
    );

    expect(html).toContain('data-testid="welcome-signin-screen"');
    expect(html).toContain('data-testid="welcome-logo-mark"');
    expect(html).toContain('data-testid="welcome-wave-canvas"');
    expect(html).toContain('Welcome to MultiGravity!');
    expect(html).toContain('Continue with Google');
    expect(html).toContain('Use Business Account');
    expect(html).toContain('Having trouble signing in?');
    expect(html).not.toContain('data-testid="welcome-trouble-panel"');
  });

  it('renders CLI install instructions, custom path override, and help controls in troubleshooting drawer', () => {
    const html = renderToStaticMarkup(
      <WelcomeSignInScreen
        engineHealth={{
          installed: false,
          binaryPath: null,
          version: null,
          pinnedVersion: '1.5.19',
          compatible: false,
        }}
        defaultTroubleOpen
        customAgyPath="/opt/homebrew/bin/agy"
        onSignIn={() => {}}
        onRecheckEngine={() => {}}
        onSaveCustomAgyPath={() => {}}
        onOpenExternalUrl={() => {}}
      />
    );

    expect(html).toContain('data-testid="welcome-trouble-panel"');
    expect(html).toContain('CLI missing');
    expect(html).toContain('https://antigravity.google/cli/install.sh');
    expect(html).toContain('Custom agy binary path');
    expect(html).toContain('/opt/homebrew/bin/agy');
    expect(html).toContain('Re-check CLI');
    expect(html).toContain('Antigravity Help');
  });

  it('renders inline loading spinner beside Continue with Google without a separate pending box', () => {
    const html = renderToStaticMarkup(
      <WelcomeSignInScreen
        engineHealth={{
          installed: true,
          binaryPath: '/usr/local/bin/agy',
          version: '1.5.28',
          pinnedVersion: '1.5.19',
          compatible: true,
        }}
        defaultPendingMethod="oauth-personal"
        onSignIn={() => {}}
      />
    );

    expect(html).toContain('Continue with Google');
    expect(html).not.toContain('Continue in Browser');
    expect(html).toContain('data-testid="welcome-browser-loader"');
    expect(html).toContain('mg-welcome-btn-ring');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('mg-welcome-pending');
  });
});
