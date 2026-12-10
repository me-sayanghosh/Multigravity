import { useRef, useState } from 'react';
import {
  BLOG_ARTICLES,
  HERO_COPY,
  LATEST_BLOGS_COPY,
  type BlogArticleItem,
  type FeatureItem,
} from './home/antigravityHomeData';
import { AgentFirstSection } from './home/AgentFirstSection';
import { AnnouncementBanner } from './home/AnnouncementBanner';
import { BlogArticleModal } from './home/BlogArticleModal';
import { DownloadSection } from './home/DownloadSection';
import { DownloadSurveyModal } from './home/DownloadSurveyModal';
import { FeatureExplorerSection } from './home/FeatureExplorerSection';
import { HeroSection } from './home/HeroSection';
import { HomeFooter } from './home/HomeFooter';
import { HomeHeader } from './home/HomeHeader';
import { HomeVideoModal, type VideoPreviewPayload } from './home/HomeVideoModal';
import { IntroVideoSection } from './home/IntroVideoSection';
import { LatestBlogsSection } from './home/LatestBlogsSection';
import { NewsletterSection } from './home/NewsletterSection';
import { TrySolutionsSection } from './home/TrySolutionsSection';
import { UseCasesSection } from './home/UseCasesSection';
import { useScrollHeaderDirection } from './home/useScrollHeaderDirection';

export interface AntigravityHomeScreenProps {
  onOpenWebApp: () => void;
  onNavigateWorkspace: (screen: 'overview' | 'task' | 'accounts') => void;
  onOpenExternalUrl: (url: string) => void;
}

export function AntigravityHomeScreen({
  onOpenWebApp,
  onNavigateWorkspace,
  onOpenExternalUrl,
}: AntigravityHomeScreenProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollDirection = useScrollHeaderDirection(scrollRef);

  const [announcementVisible, setAnnouncementVisible] = useState(true);
  const [focusedSurface, setFocusedSurface] = useState<FeatureItem['id'] | null>(null);
  const [videoPreview, setVideoPreview] = useState<VideoPreviewPayload | null>(null);
  const [activeArticle, setActiveArticle] = useState<BlogArticleItem | null>(null);
  const [downloadArch, setDownloadArch] = useState<'apple-silicon' | 'intel' | 'default' | null>(
    null
  );

  const scrollToSection = (sectionId: string) => {
    const container = scrollRef.current;
    if (!container) return;
    if (sectionId === 'ag-hero') {
      container.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const target = container.querySelector(`#${sectionId}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleReadAnnouncement = () => {
    const geminiNeonBlog =
      BLOG_ARTICLES.find((b) => b.id === 'gemini-4-neon') ?? BLOG_ARTICLES[0] ?? null;
    setActiveArticle(geminiNeonBlog);
  };

  return (
    <div ref={scrollRef} className="ag-home-root" data-testid="antigravity-home-screen">
      <div className="ag-sticky-chrome">
        <HomeHeader
          onOpenWebApp={onOpenWebApp}
          onDownload={() => setDownloadArch('default')}
          onOpenExternalUrl={onOpenExternalUrl}
          onScrollToSection={scrollToSection}
          onNavigateWorkspace={onNavigateWorkspace}
          onSelectFeatureSurface={(surface) => {
            setFocusedSurface(surface);
            scrollToSection('ag-feature-explorer');
          }}
          scrollDirection={scrollDirection}
        />
        <AnnouncementBanner
          visible={announcementVisible}
          onDismiss={() => setAnnouncementVisible(false)}
          onReadPost={handleReadAnnouncement}
        />
      </div>

      <HeroSection
        onOpenWebApp={onOpenWebApp}
        onDownload={() => setDownloadArch('default')}
      />

      <IntroVideoSection
        onPlayIntro={() =>
          setVideoPreview({
            title: HERO_COPY.brandLabel,
            subtitle: HERO_COPY.headline,
            externalUrl: 'https://www.youtube.com/watch?v=SVCBA-pBgt0',
          })
        }
      />

      <AgentFirstSection />

      <FeatureExplorerSection
        focusedSurface={focusedSurface}
        onExploreProduct={(item) => onOpenExternalUrl(item.href)}
        onGetStarted={onOpenWebApp}
      />

      <UseCasesSection
        onWatchCase={(item) =>
          setVideoPreview({
            title: item.title,
            subtitle: item.description,
            externalUrl: item.viewCaseHref,
          })
        }
        onOpenExternalUrl={onOpenExternalUrl}
      />

      <TrySolutionsSection
        onDownload={() => setDownloadArch('default')}
        onOpenExternalUrl={onOpenExternalUrl}
      />

      <LatestBlogsSection
        onSelectBlog={(article) => setActiveArticle(article)}
        onViewAllBlogs={() => onOpenExternalUrl(LATEST_BLOGS_COPY.viewBlogHref)}
      />

      <NewsletterSection onOpenExternalUrl={onOpenExternalUrl} />

      <DownloadSection onSelectArch={(arch) => setDownloadArch(arch)} />

      <HomeFooter
        onOpenExternalUrl={onOpenExternalUrl}
        onScrollToSection={scrollToSection}
        onDownload={() => setDownloadArch('default')}
      />

      <HomeVideoModal
        preview={videoPreview}
        onClose={() => setVideoPreview(null)}
        onLaunchWorkspace={onOpenWebApp}
        onOpenExternalUrl={onOpenExternalUrl}
      />

      <BlogArticleModal
        article={activeArticle}
        onClose={() => setActiveArticle(null)}
        onOpenExternalUrl={onOpenExternalUrl}
      />

      <DownloadSurveyModal
        arch={downloadArch}
        onClose={() => setDownloadArch(null)}
        onOpenExternalUrl={onOpenExternalUrl}
      />
    </div>
  );
}
