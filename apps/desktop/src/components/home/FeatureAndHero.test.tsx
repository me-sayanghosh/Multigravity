import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentFirstSection } from './AgentFirstSection';
import { FeatureExplorerSection } from './FeatureExplorerSection';
import { HeroSection } from './HeroSection';
import { IntroVideoSection } from './IntroVideoSection';

describe('Hero, AgentFirst, and FeatureExplorer sections', () => {
  it('renders exact hero copy, logo, and Open web app / Download CTAs', () => {
    const html = renderToStaticMarkup(
      <HeroSection onOpenWebApp={() => {}} onDownload={() => {}} />
    );

    expect(html).toContain('Experience liftoff with the next-gen agent platform');
    expect(html).toContain('Open web app');
    expect(html).toContain('Download');
    expect(html).toContain('ag-particles-canvas');
  });

  it('renders Play intro card and 22 bouncer pills in AgentFirstSection', () => {
    const introHtml = renderToStaticMarkup(<IntroVideoSection onPlayIntro={() => {}} />);
    expect(introHtml).toContain('Play intro');
    expect(introHtml).toContain('ag-intro-video-card');

    const agentHtml = renderToStaticMarkup(<AgentFirstSection />);
    const bouncerMatches = agentHtml.match(/class="ag-bouncer-item"/g) ?? [];
    expect(bouncerMatches).toHaveLength(22);
    expect(agentHtml).toContain(
      'Google Antigravity is our agentic development platform, allowing anyone to build in the agent-first era.'
    );
  });

  it('renders all 4 product surfaces with Explore product and Get started CTAs', () => {
    const html = renderToStaticMarkup(
      <FeatureExplorerSection onExploreProduct={() => {}} onGetStarted={() => {}} />
    );

    expect(html).toContain('Antigravity App');
    expect(html).toContain('Antigravity CLI');
    expect(html).toContain('Antigravity IDE');
    expect(html).toContain('Antigravity SDK');
    expect(html).toContain('Explore product');
    expect(html).toContain('Get started');
    expect(html).toContain('Welcome to Antigravity CLI!');
    expect(html).toContain('Implementation plan');
  });
});
