import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  HEADER_ACTIONS,
  HEADER_NAV_LINKS,
  HERO_COPY,
} from './antigravityHomeData';
import {
  AntigravityWordmarkLockup,
  getAntigravityLogoSvgString,
} from './AntigravityMarks';

export interface HomeHeaderProps {
  onOpenWebApp: () => void;
  onDownload: () => void;
  onOpenExternalUrl: (url: string) => void;
  onScrollToSection?: (sectionId: string) => void;
  onNavigateWorkspace?: (screen: 'overview' | 'task' | 'accounts') => void;
  onSelectFeatureSurface?: (surface: 'app' | 'cli' | 'ide' | 'sdk') => void;
  scrollDirection?: 'up' | 'down';
}

export function HomeHeader({
  onOpenExternalUrl,
  onScrollToSection,
  scrollDirection = 'up',
}: HomeHeaderProps) {
  const [logoMenuOpen, setLogoMenuOpen] = useState(false);
  const [copiedLogo, setCopiedLogo] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(ev.target as Node)) {
        setLogoMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setLogoMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard?.writeText(getAntigravityLogoSvgString());
      setCopiedLogo(true);
      window.setTimeout(() => setCopiedLogo(false), 1800);
    } catch {
      setCopiedLogo(true);
      window.setTimeout(() => setCopiedLogo(false), 1800);
    }
  };

  return (
    <header
      ref={headerRef}
      className={`ag-header ${scrollDirection === 'down' ? 'ag-header--hidden' : ''}`}
    >
      <div className="ag-header-inner">
        <div className="ag-header-left">
          <div className="ag-logo-wrap">
            <button
              type="button"
              className="ag-logo-btn"
              aria-label={HERO_COPY.brandLabel}
              onClick={() => onScrollToSection?.('ag-hero')}
              onContextMenu={(e) => {
                e.preventDefault();
                setLogoMenuOpen((prev) => !prev);
              }}
            >
              <AntigravityWordmarkLockup height={20} />
            </button>
            {logoMenuOpen && (
              <div className="ag-logo-context-menu" role="menu" aria-label="Logo actions">
                <button
                  type="button"
                  role="menuitem"
                  className="ag-context-item"
                  onClick={() => void handleCopySvg()}
                >
                  <span>
                    {copiedLogo ? HEADER_ACTIONS.copiedLogoLabel : HEADER_ACTIONS.copyLogoLabel}
                  </span>
                </button>
                <div className="ag-context-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="ag-context-item"
                  onClick={() => {
                    setLogoMenuOpen(false);
                    onOpenExternalUrl(HEADER_ACTIONS.pressGuidelinesHref);
                  }}
                >
                  <span>{HEADER_ACTIONS.pressGuidelinesLabel}</span>
                </button>
              </div>
            )}
          </div>

          <nav className="ag-nav" aria-label="Antigravity navigation">
            {HEADER_NAV_LINKS.map((item) =>
              item.hasDropdown ? (
                <button
                  key={item.id}
                  type="button"
                  className="ag-nav-link"
                  aria-expanded={false}
                >
                  <span>{item.label}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              ) : (
                <button
                  key={item.id}
                  type="button"
                  className="ag-nav-link"
                  onClick={() => item.href && onOpenExternalUrl(item.href)}
                >
                  <span>{item.label}</span>
                </button>
              )
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
