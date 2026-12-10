import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AntigravityHomeScreen } from './AntigravityHomeScreen';

describe('AntigravityHomeScreen', () => {
  it('renders the complete Antigravity homepage interface with all verbatim sections', () => {
    const html = renderToStaticMarkup(
      <AntigravityHomeScreen
        onOpenWebApp={() => {}}
        onNavigateWorkspace={() => {}}
        onOpenExternalUrl={() => {}}
      />
    );

    expect(html).toContain('data-testid="antigravity-home-screen"');
    expect(html).toContain('Gemini 4 Neon and Orchestrator now in Google Antigravity');
    expect(html).toContain('Experience liftoff with the next-gen agent platform');
    expect(html).toContain('Play intro');
    expect(html).toContain(
      'Google Antigravity is our agentic development platform, allowing anyone to build in the agent-first era.'
    );
    expect(html).toContain('Antigravity App');
    expect(html).toContain('Antigravity CLI');
    expect(html).toContain('Antigravity IDE');
    expect(html).toContain('Antigravity SDK');
    expect(html).toContain('Built for developers');
    expect(html).toContain('Available at no charge');
    expect(html).toContain('Latest blogs');
    expect(html).toContain('Stay in sync with Google Antigravity');
    expect(html).toContain('Download Google Antigravity');
    expect(html).toContain('Experience liftoff');
  });
});
