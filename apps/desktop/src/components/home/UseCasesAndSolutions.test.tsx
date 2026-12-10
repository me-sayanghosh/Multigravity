import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TrySolutionsSection } from './TrySolutionsSection';
import { UseCasesSection, computeUseCaseSlideIndex } from './UseCasesSection';

describe('UseCasesSection and TrySolutionsSection', () => {
  it('renders verbatim developer use cases copy and pagination controls', () => {
    const html = renderToStaticMarkup(
      <UseCasesSection onWatchCase={() => {}} onOpenExternalUrl={() => {}} />
    );

    expect(html).toContain('Built for developers');
    expect(html).toContain('for the agent-first era');
    expect(html).toContain('Full stack developer');
    expect(html).toContain('Watch case');
    expect(html).toContain('View case');
    expect(html).toContain('Read docs');
    expect(html).toContain('Previous slide');
    expect(html).toContain('Next slide');
  });

  it('clamps slide index cleanly across boundaries', () => {
    expect(computeUseCaseSlideIndex(0, -1, 3)).toBe(0);
    expect(computeUseCaseSlideIndex(0, 1, 3)).toBe(1);
    expect(computeUseCaseSlideIndex(1, 1, 3)).toBe(2);
    expect(computeUseCaseSlideIndex(2, 1, 3)).toBe(2);
    expect(computeUseCaseSlideIndex(2, -1, 3)).toBe(1);
  });

  it('renders verbatim For developers and For organizations banners', () => {
    const html = renderToStaticMarkup(
      <TrySolutionsSection onDownload={() => {}} onOpenExternalUrl={() => {}} />
    );

    expect(html).toContain('Available at no charge');
    expect(html).toContain('For developers');
    expect(html).toContain('Achieve new heights');
    expect(html).toContain('Now available');
    expect(html).toContain('For organizations');
    expect(html).toContain('Level up your entire team');
  });
});
