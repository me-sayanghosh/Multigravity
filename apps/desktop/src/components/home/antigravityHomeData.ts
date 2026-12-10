export interface NavDropdownLink {
  label: string;
  href: string;
  external?: boolean;
  iconKey?: 'app' | 'extensions' | 'cli' | 'ide' | 'sdk';
  targetSurface?: 'app' | 'cli' | 'ide' | 'sdk';
}

export interface MegaMenuSection {
  title: string;
  columns: NavDropdownLink[][];
}

export interface MegaMenuConfig {
  id: 'products' | 'use-cases' | 'resources';
  label: string;
  heading: string;
  actions: Array<{ label: string; href: string; targetScreen?: 'overview' | 'task' | 'accounts' }>;
  items?: NavDropdownLink[];
  sections?: MegaMenuSection[];
}

export interface LocaleOption {
  code: string;
  label: string;
}

export interface FeatureItem {
  id: 'app' | 'cli' | 'ide' | 'sdk';
  title: string;
  description: string;
  href: string;
  showCtas?: boolean;
}

export interface UseCaseItem {
  id: string;
  title: string;
  description: string;
  watchLabel: string;
  viewCaseHref: string;
  readDocsHref: string;
  videoTitle: string;
}

export interface SolutionBannerItem {
  id: 'developers' | 'organizations';
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaVariant: 'primary' | 'secondary';
  href: string;
}

export interface BlogArticleItem {
  id: string;
  href: string;
  title: string;
  date: string;
  tags: string[];
  summary: string;
  accentFrom: string;
  accentTo: string;
}

export interface NewsletterTopic {
  id: string;
  label: string;
}

export const HERO_COPY = {
  brandLabel: 'Google Antigravity',
  headline: 'Experience liftoff with the next-gen agent platform',
  primaryCta: 'Download',
  secondaryCta: 'Open web app',
  playIntroLabel: 'Play intro',
  agentFirstHeadline:
    'Google Antigravity is our agentic development platform, allowing anyone to build in the agent-first era.',
} as const;

export const ANNOUNCEMENT_COPY = {
  badge: 'New',
  text: 'Gemini 4 Neon and Orchestrator now in Google Antigravity',
  ctaLabel: 'Read post',
  href: 'https://antigravity.google/blog/gemini-4-neon-in-google-antigravity',
  dismissLabel: 'Dismiss New announcement',
} as const;

export const HEADER_NAV_LINKS = [
  { id: 'products', label: 'Products', hasDropdown: true },
  { id: 'use-cases', label: 'Use cases', hasDropdown: true },
  { id: 'pricing', label: 'Pricing', hasDropdown: false, href: 'https://antigravity.google/pricing/' },
  {
    id: 'enterprise',
    label: 'Enterprise',
    hasDropdown: false,
    href: 'https://antigravity.google/docs/enterprise/',
  },
  { id: 'resources', label: 'Resources', hasDropdown: true },
] as const;

export const HEADER_ACTIONS = {
  copyLogoLabel: 'Copy logo as SVG',
  copiedLogoLabel: 'Copied!',
  pressGuidelinesLabel: 'Press guidelines',
  pressGuidelinesHref: 'https://antigravity.google/press/',
  openWebAppLabel: 'Open web app',
  downloadLabel: 'Download',
} as const;
