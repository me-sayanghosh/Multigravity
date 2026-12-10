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
  {
    id: 'pricing',
    label: 'Pricing',
    hasDropdown: false,
    href: 'https://antigravity.google/pricing/',
  },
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
    actions: [
      {
        label: 'See overview',
        href: 'https://antigravity.google/product/',
        targetScreen: 'overview',
      },
    ],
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
      {
        label: 'See overview',
        href: 'https://antigravity.google/use-cases/',
        targetScreen: 'overview',
      },
      { label: 'Quickstart docs', href: 'https://antigravity.google/docs/overview/' },
    ],
    sections: [
      {
        title: 'Developer use cases',
        columns: [
          [
            {
              label: 'Frontend development',
              href: 'https://antigravity.google/use-cases/frontend/',
            },
            {
              label: 'Full-stack development',
              href: 'https://antigravity.google/use-cases/fullstack/',
            },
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
            {
              label: 'Full-stack prototyping',
              href: 'https://antigravity.google/use-cases/prototyping/',
            },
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

export const LATEST_BLOGS_COPY = {
  heading: 'Latest blogs',
  viewBlogLabel: 'View blog',
  viewBlogHref: 'https://antigravity.google/blog/',
  readBlogLabel: 'Read blog',
} as const;

export const BLOG_ARTICLES: readonly BlogArticleItem[] = [
  {
    id: 'nano-banana-3',
    href: 'https://antigravity.google/blog/nano-banana-3/',
    title: 'Nano Banana 3 in Google Antigravity',
    date: 'Dec 8, 2026',
    tags: ['Model'],
    summary:
      'Generate, iterate on, and embed studio-grade imagery directly inside Antigravity agent workflows with Nano Banana 3.',
    accentFrom: '#fbbc04',
    accentTo: '#3279f9',
  },
  {
    id: 'autonomous-codebase-optimization',
    href: 'https://antigravity.google/blog/autonomous-codebase-optimization-with-teamwork/',
    title: 'Autonomous codebase optimization with Antigravity and Gemini',
    date: 'Dec 3, 2026',
    tags: ['Research', 'Product'],
    summary:
      'How multi-agent teamwork plans, benchmarks, and verifies large-scale performance and architecture improvements.',
    accentFrom: '#3279f9',
    accentTo: '#34a853',
  },
  {
    id: 'leveling-up-game-dev',
    href: 'https://antigravity.google/blog/leveling-up-game-development-for-a-good-cause/',
    title: 'Leveling up game development for a good cause',
    date: 'Nov 24, 2026',
    tags: ['Use cases'],
    summary:
      'Builders shipping playable worlds faster by pairing autonomous test loops with rapid asset iteration.',
    accentFrom: '#ea4335',
    accentTo: '#fbbc04',
  },
  {
    id: 'mcp-apps-in-antigravity',
    href: 'https://antigravity.google/blog/mcp-apps-in-antigravity/',
    title: 'Bringing MCP Apps to Antigravity',
    date: 'Nov 24, 2026',
    tags: ['Product'],
    summary:
      'Interactive Model Context Protocol tool surfaces rendered directly inside agent conversations and side panes.',
    accentFrom: '#4285f4',
    accentTo: '#a142f4',
  },
  {
    id: 'plugin-ecosystem-momentum',
    href: 'https://antigravity.google/blog/plugin-ecosystem-momentum/',
    title: 'Expanding the Antigravity plugin ecosystem',
    date: 'Nov 23, 2026',
    tags: ['Product'],
    summary:
      'Discover, install, and share namespaced bundles of skills, subagents, hooks, and MCP servers across teams.',
    accentFrom: '#34a853',
    accentTo: '#4285f4',
  },
  {
    id: 'gemini-4-neon',
    href: 'https://antigravity.google/blog/gemini-4-neon-in-google-antigravity/',
    title: 'Gemini 4 Neon in Google Antigravity',
    date: 'Nov 18, 2026',
    tags: ['Model'],
    summary:
      'Introducing Gemini 4 Neon and Orchestrator in Google Antigravity for high-speed autonomous coding and reasoning.',
    accentFrom: '#7c4dff',
    accentTo: '#00bcd4',
  },
  {
    id: 'gemini-4-hydrogen',
    href: 'https://antigravity.google/blog/gemini-4-hydrogen-in-google-antigravity/',
    title: 'Gemini 4 Hydrogen and Orchestrator',
    date: 'Nov 12, 2026',
    tags: ['Model'],
    summary:
      'Co-optimized long-horizon planning and parallel tool execution powered by Gemini 4 Hydrogen.',
    accentFrom: '#1a73e8',
    accentTo: '#4fc3f7',
  },
  {
    id: 'gemini-4-carbon',
    href: 'https://antigravity.google/blog/gemini-4-carbon-in-google-antigravity/',
    title: 'Gemini 4 Carbon and /swarm',
    date: 'Nov 10, 2026',
    tags: ['Model'],
    summary:
      'Coordinate multi-agent /swarm teams across shared message boards with Gemini 4 Carbon.',
    accentFrom: '#212226',
    accentTo: '#4285f4',
  },
  {
    id: 'knowledge-work',
    href: 'https://antigravity.google/blog/antigravity-for-knowledge-work/',
    title: 'Google Antigravity for Knowledge Work',
    date: 'Nov 9, 2026',
    tags: ['Product'],
    summary:
      'Bringing agentic orchestration beyond code into research, documentation, specifications, and everyday operations.',
    accentFrom: '#ea4335',
    accentTo: '#4285f4',
  },
];

export const NEWSLETTER_COPY = {
  heading: 'Stay in sync with Google Antigravity',
  subtitle: 'Get the latest product updates, releases, and feature drops.',
  surfaceGroupLabel: 'Product surfaces',
  emailPlaceholder: 'Email address',
  submitLabel: 'Subscribe',
  legalPrefix: "I accept Google's",
  termsLabel: 'Terms',
  termsHref: 'https://policies.google.com/terms',
  privacyLabel: 'Privacy Policy',
  privacyHref: 'https://policies.google.com/privacy',
  legalSuffix: '. Unsubscribe anytime.',
  confirmedHeading: 'Subscription confirmed',
  confirmedBody: 'You are subscribed to Google Antigravity updates.',
  unsubscribeLabel: 'Unsubscribe from all',
} as const;

export const NEWSLETTER_TOPICS: readonly NewsletterTopic[] = [
  { id: 'all', label: 'All updates' },
  { id: 'app', label: 'Antigravity App' },
  { id: 'cli', label: 'Antigravity CLI' },
  { id: 'ide', label: 'IDE extensions' },
  { id: 'sdk', label: 'Antigravity SDK' },
];

export const DOWNLOAD_SECTION_COPY = {
  heading: 'Download Google Antigravity',
  appleSiliconLabel: 'Download for Apple Silicon',
  intelLabel: 'Download for Intel',
  desktopNoticeTitle: 'Download on Desktop',
  desktopNoticeSub: 'Available on macOS, Windows, Linux, and Googlebook',
  sendLinkLabel: 'Send link to desktop',
  copiedLinkLabel: 'Link copied to clipboard!',
} as const;

export const DOWNLOAD_SURVEY_COPY = {
  title: 'Your download has started',
  prompt: 'How did you hear about us?',
  subtitle: 'Pick one. It helps us reach more people like you.',
  skipLabel: 'Skip',
  thanksLabel: 'Thanks for letting us know!',
  options: [
    'Search engine',
    'AI assistant',
    'YouTube',
    'X (Twitter)',
    'LinkedIn',
    'Reddit',
    'Hacker News',
    'Friend or colleague',
    'News or blog',
    'Event or conference',
    'Another Google product',
    'Other',
  ] as const,
} as const;

export const FOOTER_COPY = {
  tagline: 'Experience liftoff',
  productColumnTitle: 'Product',
  productLinks: [
    { label: 'Product', href: 'https://antigravity.google/product/' },
    { label: 'Download', href: 'https://antigravity.google/download/' },
    { label: 'Antigravity App', href: 'https://antigravity.google/product/antigravity-2/' },
    { label: 'Antigravity extensions', href: 'https://antigravity.google/docs/ide/extensions/' },
    { label: 'Antigravity CLI', href: 'https://antigravity.google/product/antigravity-cli/' },
    { label: 'Antigravity IDE', href: 'https://antigravity.google/product/antigravity-ide/' },
    { label: 'Antigravity SDK', href: 'https://antigravity.google/product/antigravity-sdk/' },
  ],
  resourcesColumnTitle: 'Resources',
  resourcesLinks: [
    { label: 'Docs', href: 'https://antigravity.google/docs/overview/' },
    { label: 'Learn', href: 'https://antigravity.google/docs/learn/' },
    { label: 'Changelog', href: 'https://antigravity.google/docs/changelog/' },
    { label: 'Releases', href: 'https://antigravity.google/releases/' },
    { label: 'Blog', href: 'https://antigravity.google/blog/' },
    { label: 'Newsletter', href: '#newsletter' },
    { label: 'Pricing', href: 'https://antigravity.google/pricing/' },
    { label: 'Use cases', href: 'https://antigravity.google/use-cases/' },
    { label: 'Press', href: 'https://antigravity.google/press/' },
  ],
  legalLinks: [
    { label: 'About Google', href: 'https://about.google/' },
    { label: 'Google products', href: 'https://about.google/products/' },
    { label: 'Privacy', href: 'https://policies.google.com/privacy' },
    { label: 'Terms', href: 'https://policies.google.com/terms' },
  ],
  manageCookiesLabel: 'Manage cookies',
} as const;
