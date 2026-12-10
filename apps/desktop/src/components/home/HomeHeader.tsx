import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import {
  HEADER_ACTIONS,
  HEADER_NAV_LINKS,
  HERO_COPY,
  MEGA_MENUS,
  type NavDropdownLink,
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

type DropdownId = 'products' | 'use-cases' | 'resources';

export function HomeHeader({
  onOpenExternalUrl,
  onScrollToSection,
  onNavigateWorkspace,
  onSelectFeatureSurface,
  scrollDirection = 'up',
}: HomeHeaderProps) {
  const [logoMenuOpen, setLogoMenuOpen] = useState(false);
  const [copiedLogo, setCopiedLogo] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<DropdownId | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(ev.target as Node)) {
        setLogoMenuOpen(false);
        setOpenDropdown(null);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setLogoMenuOpen(false);
        setOpenDropdown(null);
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

  const handleMegaLink = (link: NavDropdownLink) => {
    setOpenDropdown(null);
    if (link.targetSurface && onSelectFeatureSurface) {
      onSelectFeatureSurface(link.targetSurface);
      return;
    }
    if (link.href.startsWith('#')) {
      onScrollToSection?.(link.href.slice(1));
      return;
    }
    onOpenExternalUrl(link.href);
  };

  const activeMenu = openDropdown ? MEGA_MENUS[openDropdown] : null;

  return (
    <header
      ref={headerRef}
      className={`ag-header ${scrollDirection === 'down' && !openDropdown ? 'ag-header--hidden' : ''} ${openDropdown ? 'ag-header--menu-open' : ''}`}
    >
      <div className="ag-header-inner">
        <div className="ag-header-left">
          <div className="ag-logo-wrap">
            <button
              type="button"
              className="ag-logo-btn"
              aria-label={HERO_COPY.brandLabel}
              onClick={() => {
                setOpenDropdown(null);
                onScrollToSection?.('ag-hero');
              }}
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
                  className={`ag-nav-link ${openDropdown === item.id ? 'ag-nav-link--active' : ''}`}
                  aria-expanded={openDropdown === item.id}
                  onClick={() =>
                    setOpenDropdown((prev) => (prev === item.id ? null : (item.id as DropdownId)))
                  }
                >
                  <span>{item.label}</span>
                  <ChevronDown
                    size={14}
                    className={`ag-nav-chevron ${openDropdown === item.id ? 'ag-nav-chevron--open' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <button
                  key={item.id}
                  type="button"
                  className="ag-nav-link"
                  onClick={() => {
                    setOpenDropdown(null);
                    if (item.href) onOpenExternalUrl(item.href);
                  }}
                >
                  <span>{item.label}</span>
                </button>
              )
            )}
          </nav>
        </div>
      </div>

      {activeMenu && (
        <div
          className="ag-mega-menu"
          role="region"
          aria-label={`${activeMenu.label} menu`}
        >
          <div className="ag-mega-menu-inner">
            <div className="ag-mega-intro">
              <p className="ag-mega-heading">{activeMenu.heading}</p>
              {activeMenu.actions.length > 0 && (
                <div className="ag-mega-actions">
                  {activeMenu.actions.map((act) => (
                    <button
                      key={act.label}
                      type="button"
                      className="ag-btn ag-btn--secondary ag-btn--sm"
                      onClick={() => {
                        setOpenDropdown(null);
                        if (act.targetScreen && onNavigateWorkspace) {
                          onNavigateWorkspace(act.targetScreen);
                        } else {
                          onOpenExternalUrl(act.href);
                        }
                      }}
                    >
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {activeMenu.items && (
              <ul className="ag-mega-list">
                {activeMenu.items.map((link) => (
                  <li key={link.label}>
                    <button
                      type="button"
                      className="ag-mega-item-btn"
                      onClick={() => handleMegaLink(link)}
                    >
                      <span>{link.label}</span>
                      {link.external && <ArrowUpRight size={14} aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {activeMenu.sections && (
              <div className="ag-mega-sections">
                {activeMenu.sections.map((section) => (
                  <div key={section.title} className="ag-mega-section">
                    <p className="ag-mega-section-title">{section.title}</p>
                    <div className="ag-mega-cols">
                      {section.columns.map((col, cIdx) => (
                        <ul key={cIdx} className="ag-mega-list">
                          {col.map((link) => (
                            <li key={link.label}>
                              <button
                                type="button"
                                className="ag-mega-item-btn"
                                onClick={() => handleMegaLink(link)}
                              >
                                <span>{link.label}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
