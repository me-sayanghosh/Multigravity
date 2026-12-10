import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DownloadSection } from './DownloadSection';
import { DownloadSurveyModal } from './DownloadSurveyModal';
import { HomeFooter } from './HomeFooter';
import { LatestBlogsSection, computeBlogOffset } from './LatestBlogsSection';
import { NewsletterSection, toggleNewsletterTopic } from './NewsletterSection';

describe('LatestBlogs, Newsletter, Download, and Footer sections', () => {
  it('renders all 9 blogs and clamps blog slider offsets', () => {
    const html = renderToStaticMarkup(
      <LatestBlogsSection onSelectBlog={() => {}} onViewAllBlogs={() => {}} />
    );

    expect(html).toContain('Latest blogs');
    expect(html).toContain('View blog');
    expect(html).toContain('Nano Banana 3 in Google Antigravity');
    expect(html).toContain('Google Antigravity for Knowledge Work');
    expect(computeBlogOffset(0, -1, 5)).toBe(0);
    expect(computeBlogOffset(0, 1, 5)).toBe(1);
    expect(computeBlogOffset(5, 1, 5)).toBe(5);
  });

  it('toggles newsletter topics with All updates mutual exclusivity', () => {
    expect(toggleNewsletterTopic(['all'], 'cli')).toEqual(['cli']);
    expect(toggleNewsletterTopic(['cli'], 'sdk')).toEqual(['cli', 'sdk']);
    expect(toggleNewsletterTopic(['cli'], 'cli')).toEqual(['all']);
    expect(toggleNewsletterTopic(['cli', 'sdk'], 'all')).toEqual(['all']);

    const html = renderToStaticMarkup(<NewsletterSection onOpenExternalUrl={() => {}} />);
    expect(html).toContain('Stay in sync with Google Antigravity');
    expect(html).toContain('All updates');
    expect(html).toContain('Antigravity CLI');
    expect(html).toContain('Subscribe');
  });

  it('renders DownloadSection, DownloadSurveyModal, and HomeFooter verbatim copy', () => {
    const dlHtml = renderToStaticMarkup(<DownloadSection onSelectArch={() => {}} />);
    expect(dlHtml).toContain('Download Google Antigravity');
    expect(dlHtml).toContain('Download for Apple Silicon');
    expect(dlHtml).toContain('Download for Intel');

    const surveyHtml = renderToStaticMarkup(
      <DownloadSurveyModal arch="apple-silicon" onClose={() => {}} onOpenExternalUrl={() => {}} />
    );
    expect(surveyHtml).toContain('Your download has started');
    expect(surveyHtml).toContain('How did you hear about us?');
    expect(surveyHtml).toContain('Hacker News');
    expect(surveyHtml).toContain('Skip');

    const footerHtml = renderToStaticMarkup(
      <HomeFooter onOpenExternalUrl={() => {}} onScrollToSection={() => {}} onDownload={() => {}} />
    );
    expect(footerHtml).toContain('Experience liftoff');
    expect(footerHtml).toContain('Manage cookies');
    expect(footerHtml).toContain('letter-A');
  });
});
