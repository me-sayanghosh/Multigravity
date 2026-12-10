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

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { code: 'EN', label: 'English (United States)' },
  { code: 'ID', label: 'Bahasa Indonesia (Indonesia)' },
  { code: 'DE', label: 'Deutsch (Deutschland)' },
  { code: 'EN-CA', label: 'English (Canada)' },
  { code: 'EN-GB', label: 'English (United Kingdom)' },
  { code: 'ES', label: 'Español (España)' },
  { code: 'ES-MX', label: 'Español (México)' },
  { code: 'FR', label: 'Français (France)' },
  { code: 'IT', label: 'Italiano (Italia)' },
  { code: 'PL', label: 'Polski (Polska)' },
  { code: 'PT-BR', label: 'Português (Brasil)' },
  { code: 'HI', label: 'हिन्दी (भारत)' },
  { code: 'TH', label: 'ไทย (ประเทศไทย)' },
  { code: 'JA', label: '日本語 (日本)' },
  { code: 'ZH-CN', label: '简体中文 (中国)' },
  { code: 'ZH-TW', label: '繁體中文 (台灣)' },
  { code: 'KO', label: '한국어 (대한민국)' },
];

export const MEGA_MENUS: Record<'products' | 'use-cases' | 'resources', MegaMenuConfig> = {
  products: {
    id: 'products',
    label: 'Products',
    heading: 'Explore our next generation products',
    actions: [{ label: 'See overview', href: 'https://antigravity.google/product/', targetScreen: 'overview' }],
    items: [
      {
        label: 'Antigravity App',
        href: 'https://antigravity.google/product/antigravity-2/',
        iconKey: 'app',
        targetSurface: 'app',
      },
      {
        label: 'Antigravity extensions',
        href: 'https://antigravity.google/docs/ide/extensions/',
        external: true,
        iconKey: 'extensions',
      },
      {
        label: 'Antigravity CLI',
        href: 'https://antigravity.google/product/antigravity-cli/',
        iconKey: 'cli',
        targetSurface: 'cli',
      },
      {
        label: 'Antigravity IDE',
        href: 'https://antigravity.google/product/antigravity-ide/',
        iconKey: 'ide',
        targetSurface: 'ide',
      },
      {
        label: 'Antigravity SDK',
        href: 'https://antigravity.google/product/antigravity-sdk/',
        iconKey: 'sdk',
        targetSurface: 'sdk',
      },
    ],
  },
  'use-cases': {
    id: 'use-cases',
    label: 'Use cases',
    heading: 'Built for every builder',
    actions: [
      { label: 'See overview', href: 'https://antigravity.google/use-cases/', targetScreen: 'overview' },
      { label: 'Quickstart docs', href: 'https://antigravity.google/docs/overview/' },
    ],
    sections: [
      {
        title: 'Developer use cases',
        columns: [
          [
            { label: 'Frontend development', href: 'https://antigravity.google/use-cases/frontend/' },
            { label: 'Full-stack development', href: 'https://antigravity.google/use-cases/fullstack/' },
            {
              label: 'Legacy and codebase migrations',
              href: 'https://antigravity.google/use-cases/migrations/',
            },
            {
              label: 'Technical debt and backlog burndown',
              href: 'https://antigravity.google/use-cases/tech-debt/',
            },
            {
              label: 'Automated testing and QA verification',
              href: 'https://antigravity.google/use-cases/testing/',
            },
            {
              label: 'Incident triage and root cause analysis',
              href: 'https://antigravity.google/use-cases/incident-triage/',
            },
          ],
          [
            {
              label: 'Data pipelines and SQL engineering',
              href: 'https://antigravity.google/use-cases/data-pipelines/',
            },
            {
              label: 'Developer onboarding and architecture',
              href: 'https://antigravity.google/use-cases/onboarding/',
            },
            { label: 'Full-stack prototyping', href: 'https://antigravity.google/use-cases/prototyping/' },
            {
              label: 'Enterprise architecture and strategy',
              href: 'https://antigravity.google/use-cases/enterprise-architecture/',
            },
            {
              label: 'Daily operations and code reviews',
              href: 'https://antigravity.google/use-cases/code-reviews/',
            },
            {
              label: 'Specialized systems engineering',
              href: 'https://antigravity.google/use-cases/systems-engineering/',
            },
          ],
        ],
      },
      {
        title: 'Other roles',
        columns: [
          [
            { label: 'Product management', href: 'https://antigravity.google/use-cases/product/' },
            {
              label: 'Technical program management',
              href: 'https://antigravity.google/use-cases/tpm/',
            },
            { label: 'Sales and GTM', href: 'https://antigravity.google/use-cases/sales/' },
            { label: 'Finance', href: 'https://antigravity.google/use-cases/finance/' },
          ],
          [
            {
              label: 'Business and operations',
              href: 'https://antigravity.google/use-cases/operations/',
            },
            { label: 'Design and UX', href: 'https://antigravity.google/use-cases/design/' },
            { label: 'Science', href: 'https://antigravity.google/use-cases/science/' },
            { label: 'Marketer', href: 'https://antigravity.google/use-cases/marketing/' },
          ],
        ],
      },
    ],
  },
  resources: {
    id: 'resources',
    label: 'Resources',
    heading: 'Everything you need to stay up-to-date and get help',
    actions: [],
    items: [
      { label: 'Blog', href: 'https://antigravity.google/blog/' },
      { label: 'Documentation', href: 'https://antigravity.google/docs/overview/', external: true },
      { label: 'Changelog', href: 'https://antigravity.google/docs/changelog/', external: true },
      { label: 'Newsletter', href: '#newsletter' },
      { label: 'Support', href: 'https://antigravity.google/support/' },
      { label: 'Press', href: 'https://antigravity.google/press/' },
      { label: 'Releases', href: 'https://antigravity.google/releases/' },
    ],
  },
};

export const FEATURE_ITEMS: readonly FeatureItem[] = [
  {
    id: 'app',
    title: 'Antigravity App',
    description:
      'Your command center to manage multiple local agents in parallel. Group conversations into Projects, operate across multiple workspaces, and automate routine tasks with scheduled messages.',
    href: 'https://antigravity.google/product/antigravity-2/',
  },
  {
    id: 'cli',
    title: 'Antigravity CLI',
    description:
      'The lightweight, fast, terminal-first surface to work with Antigravity agents. Run autonomous coding agents, execute shell commands directly, and manage background subagents all from your keyboard.',
    href: 'https://antigravity.google/product/antigravity-cli/',
  },
  {
    id: 'ide',
    title: 'Antigravity IDE',
    description:
      'The fully-featured, agentic IDE. Complete with the agent manager, artifacts, and a deep understanding of your codebase.',
    href: 'https://antigravity.google/product/antigravity-ide/',
  },
  {
    id: 'sdk',
    title: 'Antigravity SDK',
    description:
      "Prototype custom agents leveraging Antigravity's harness with minimal code. Simple Python scripts to iterate on agentic applications, automate software engineering tasks, and run evaluations on top of the Antigravity agent harness.",
    href: 'https://antigravity.google/product/antigravity-sdk/',
    showCtas: true,
  },
];

export const FEATURE_CTAS = {
  exploreProduct: 'Explore product',
  getStarted: 'Get started',
} as const;

export const USE_CASES_COPY = {
  headingLine1: 'Built for developers',
  headingLine2: 'for the agent-first era',
  intro:
    "Google Antigravity is built for user trust, whether you're a professional developer working in a large enterprise codebase, a hobbyist vibe-coding in their spare time, or anyone in between.",
  watchCaseLabel: 'Watch case',
  viewCaseLabel: 'View case',
  readDocsLabel: 'Read docs',
} as const;

export const USE_CASE_ITEMS: readonly UseCaseItem[] = [
  {
    id: 'fullstack',
    title: 'Full stack developer',
    description:
      'Build production-ready applications with confidence with thoroughly designed artifacts and comprehensive verification tests.',
    watchLabel: 'Watch case',
    viewCaseHref: 'https://antigravity.google/use-cases/fullstack/',
    readDocsHref: 'https://antigravity.google/docs/overview/',
    videoTitle: 'Full stack developer',
  },
  {
    id: 'enterprise',
    title: 'Enterprise developer',
    description: 'Google Antigravity empowers the next era of enterprise builders.',
    watchLabel: 'Watch case',
    viewCaseHref: 'https://antigravity.google/use-cases/enterprise-architecture/',
    readDocsHref: 'https://antigravity.google/docs/enterprise/',
    videoTitle: 'Enterprise developer',
  },
  {
    id: 'frontend',
    title: 'Frontend developer',
    description:
      'Streamline UX development by leveraging browser-in-the-loop agents to automate repetitive tasks.',
    watchLabel: 'Watch case',
    viewCaseHref: 'https://antigravity.google/use-cases/frontend/',
    readDocsHref: 'https://antigravity.google/docs/overview/',
    videoTitle: 'Frontend developer',
  },
];

export const SOLUTION_BANNERS: readonly SolutionBannerItem[] = [
  {
    id: 'developers',
    badge: 'Available at no charge',
    title: 'For developers',
    subtitle: 'Achieve new heights',
    ctaLabel: 'Download',
    ctaVariant: 'primary',
    href: 'https://antigravity.google/download/',
  },
  {
    id: 'organizations',
    badge: 'Now available',
    title: 'For organizations',
    subtitle: 'Level up your entire team',
    ctaLabel: 'Read more',
    ctaVariant: 'secondary',
    href: 'https://antigravity.google/docs/enterprise/',
  },
];
