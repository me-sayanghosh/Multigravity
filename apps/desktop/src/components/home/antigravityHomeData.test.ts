import { describe, expect, it } from 'vitest';
import {
  ANNOUNCEMENT_COPY,
  BLOG_ARTICLES,
  DOWNLOAD_SECTION_COPY,
  DOWNLOAD_SURVEY_COPY,
  FEATURE_ITEMS,
  FOOTER_COPY,
  HEADER_NAV_LINKS,
  HERO_COPY,
  LOCALE_OPTIONS,
  MEGA_MENUS,
  NEWSLETTER_COPY,
  NEWSLETTER_TOPICS,
  SOLUTION_BANNERS,
  USE_CASES_COPY,
  USE_CASE_ITEMS,
} from './antigravityHomeData';

describe('antigravityHomeData verbatim copy', () => {
  it('matches exact hero, announcement, and header copy', () => {
    expect(HERO_COPY.headline).toBe('Experience liftoff with the next-gen agent platform');
    expect(HERO_COPY.agentFirstHeadline).toBe(
      'Google Antigravity is our agentic development platform, allowing anyone to build in the agent-first era.'
    );
    expect(ANNOUNCEMENT_COPY.badge).toBe('New');
    expect(ANNOUNCEMENT_COPY.text).toBe(
      'Gemini 4 Neon and Orchestrator now in Google Antigravity'
    );
    expect(HEADER_NAV_LINKS.map((l) => l.label)).toEqual([
      'Products',
      'Use cases',
      'Pricing',
      'Enterprise',
      'Resources',
    ]);
  });

  it('includes 17 locales and complete mega-menu items', () => {
    expect(LOCALE_OPTIONS).toHaveLength(17);
    expect(MEGA_MENUS.products.items).toHaveLength(5);
    expect(MEGA_MENUS['use-cases'].sections).toHaveLength(2);
    expect(MEGA_MENUS.resources.items).toHaveLength(7);
  });

  it('defines all 4 product surfaces, 3 use cases, and 2 solution banners', () => {
    expect(FEATURE_ITEMS.map((f) => f.title)).toEqual([
      'Antigravity App',
      'Antigravity CLI',
      'Antigravity IDE',
      'Antigravity SDK',
    ]);
    expect(USE_CASES_COPY.headingLine1).toBe('Built for developers');
    expect(USE_CASES_COPY.headingLine2).toBe('for the agent-first era');
    expect(USE_CASE_ITEMS.map((u) => u.title)).toEqual([
      'Full stack developer',
      'Enterprise developer',
      'Frontend developer',
    ]);
    expect(SOLUTION_BANNERS).toHaveLength(2);
  });

  it('defines all 9 latest blogs, 5 newsletter topics, 12 survey options, and footer columns', () => {
    expect(BLOG_ARTICLES).toHaveLength(9);
    expect(BLOG_ARTICLES[0]?.title).toBe('Nano Banana 3 in Google Antigravity');
    expect(BLOG_ARTICLES[8]?.title).toBe('Google Antigravity for Knowledge Work');
    expect(NEWSLETTER_COPY.heading).toBe('Stay in sync with Google Antigravity');
    expect(NEWSLETTER_TOPICS).toHaveLength(5);
    expect(DOWNLOAD_SECTION_COPY.heading).toBe('Download Google Antigravity');
    expect(DOWNLOAD_SURVEY_COPY.options).toHaveLength(12);
    expect(FOOTER_COPY.tagline).toBe('Experience liftoff');
    expect(FOOTER_COPY.productLinks).toHaveLength(7);
    expect(FOOTER_COPY.resourcesLinks).toHaveLength(9);
  });
});
