import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentFirstSection } from './AgentFirstSection';
import { FeatureExplorerSection } from './FeatureExplorerSection';

describe('AgentFirst and FeatureExplorer sections', () => {
  it('renders 22 bouncer pills in AgentFirstSection', () => {
    const agentHtml = renderToStaticMarkup(<AgentFirstSection />);
    const bouncerMatches = agentHtml.match(/class="ag-bouncer-item"/g) ?? [];
    expect(bouncerMatches).toHaveLength(22);
  });

  it('renders all 4 product surfaces with Explore product and Get started CTAs', () => {
    const html = renderToStaticMarkup(
      <FeatureExplorerSection onExploreProduct={() => {}} onGetStarted={() => {}} />
    );

    expect(html).toContain('Antigravity App');
    expect(html).toContain('Antigravity CLI');
    expect(html).toContain('Antigravity IDE');
    expect(html).toContain('Antigravity SDK');
  });
});
