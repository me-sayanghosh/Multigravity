import { useState } from 'react';
import { FOOTER_COPY } from './antigravityHomeData';
import { AntigravityFooterWordmark, GoogleWordmark } from './AntigravityMarks';

interface HomeFooterProps {
  onOpenExternalUrl: (url: string) => void;
  onScrollToSection: (sectionId: string) => void;
  onDownload: () => void;
}

export function HomeFooter({
  onOpenExternalUrl,
  onScrollToSection,
  onDownload,
}: HomeFooterProps) {
  const [cookiesNotice, setCookiesNotice] = useState(false);

  const handleNavLink = (href: string, label: string) => {
    if (label === 'Download') {
      onDownload();
      return;
    }
    if (href.startsWith('#')) {
      onScrollToSection(href.slice(1));
      return;
    }
    onOpenExternalUrl(href);
  };

  return (
    <footer className="ag-footer" aria-label="Footer">
      <div className="ag-container">
        <div className="ag-footer-top">
          <div className="ag-footer-tagline-col">
            <p className="ag-footer-tagline">{FOOTER_COPY.tagline}</p>
          </div>

          <div className="ag-footer-cols">
            <div className="ag-footer-col">
              <p className="ag-footer-col-title">{FOOTER_COPY.productColumnTitle}</p>
              <ul className="ag-footer-links">
                {FOOTER_COPY.productLinks.map((link) => (
                  <li key={link.label}>
                    <button
                      type="button"
                      className="ag-footer-link-btn"
                      onClick={() => handleNavLink(link.href, link.label)}
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="ag-footer-col">
              <p className="ag-footer-col-title">{FOOTER_COPY.resourcesColumnTitle}</p>
              <ul className="ag-footer-links">
                {FOOTER_COPY.resourcesLinks.map((link) => (
                  <li key={link.label}>
                    <button
                      type="button"
                      className="ag-footer-link-btn"
                      onClick={() => handleNavLink(link.href, link.label)}
                    >
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="ag-footer-wordmark-wrap">
          <AntigravityFooterWordmark className="ag-footer-wordmark" />
        </div>

        <div className="ag-footer-bottom">
          <button
            type="button"
            className="ag-footer-google-btn"
            aria-label="Google"
            onClick={() => onOpenExternalUrl('https://www.google.com')}
          >
            <GoogleWordmark />
          </button>

          <nav className="ag-footer-legal-nav" aria-label="Google legal and cookie links">
            {FOOTER_COPY.legalLinks.map((link) => (
              <button
                key={link.label}
                type="button"
                className="ag-footer-legal-btn"
                onClick={() => onOpenExternalUrl(link.href)}
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              className="ag-footer-legal-btn"
              onClick={() => setCookiesNotice((prev) => !prev)}
            >
              {cookiesNotice ? 'Cookies: Essential only' : FOOTER_COPY.manageCookiesLabel}
            </button>
          </nav>
        </div>
      </div>
    </footer>
  );
}
