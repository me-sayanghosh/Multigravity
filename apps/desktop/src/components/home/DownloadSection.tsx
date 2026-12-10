import { useState } from 'react';
import { DOWNLOAD_SECTION_COPY } from './antigravityHomeData';
import { AntigravityParticleField } from './AntigravityParticleField';
import { TypedHeadline } from './TypedHeadline';

interface DownloadSectionProps {
  onSelectArch: (arch: 'apple-silicon' | 'intel') => void;
}

export function DownloadSection({ onSelectArch }: DownloadSectionProps) {
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyDesktopLink = async () => {
    try {
      await navigator.clipboard?.writeText('https://antigravity.google/download/');
    } catch {
      // Clipboard optional in headless/mock environments
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <section
      id="download-section"
      className="ag-download-section"
      aria-label={DOWNLOAD_SECTION_COPY.heading}
    >
      <div className="ag-container">
        <div className="ag-download-card">
          <div className="ag-download-backdrop">
            <AntigravityParticleField
              theme="dark"
              density={220}
              ringWidth={0.15}
              ringWidth2={0.05}
              ringDisplacement={0.23}
              particlesScale={0.65}
            />
          </div>

          <div className="ag-download-content">
            <h2 className="ag-download-heading">
              <TypedHeadline
                text={DOWNLOAD_SECTION_COPY.heading}
                initialDelayMs={140}
                charIntervalMs={20}
                cursorPersists
              />
            </h2>

            <div className="ag-download-ctas">
              <button
                type="button"
                className="ag-btn ag-btn--inverse"
                onClick={() => onSelectArch('apple-silicon')}
              >
                <span>{DOWNLOAD_SECTION_COPY.appleSiliconLabel}</span>
              </button>
              <button
                type="button"
                className="ag-btn ag-btn--inverse-secondary"
                onClick={() => onSelectArch('intel')}
              >
                <span>{DOWNLOAD_SECTION_COPY.intelLabel}</span>
              </button>
            </div>

            <div className="ag-download-mobile-notice">
              <p className="ag-download-mobile-title">
                {DOWNLOAD_SECTION_COPY.desktopNoticeTitle}
              </p>
              <p className="ag-download-mobile-sub">
                {DOWNLOAD_SECTION_COPY.desktopNoticeSub}
              </p>
              <button
                type="button"
                className="ag-btn ag-btn--inverse-secondary ag-btn--sm"
                onClick={() => void handleCopyDesktopLink()}
              >
                <span>
                  {copiedLink
                    ? DOWNLOAD_SECTION_COPY.copiedLinkLabel
                    : DOWNLOAD_SECTION_COPY.sendLinkLabel}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
