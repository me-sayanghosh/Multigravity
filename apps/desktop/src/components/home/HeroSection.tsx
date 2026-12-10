import { Download } from 'lucide-react';
import { HERO_COPY } from './antigravityHomeData';
import { AntigravityWordmarkLockup } from './AntigravityMarks';
import { AntigravityParticleField } from './AntigravityParticleField';
import { TypedHeadline } from './TypedHeadline';

interface HeroSectionProps {
  onOpenWebApp: () => void;
  onDownload: () => void;
}

export function HeroSection({ onOpenWebApp, onDownload }: HeroSectionProps) {
  return (
    <section
      id="ag-hero"
      className="ag-welcome-wrapper"
      aria-label={HERO_COPY.brandLabel}
    >
      <div className="ag-hero-particles-bg">
        <AntigravityParticleField
          theme="light"
          density={230}
          ringWidth={0.006}
          ringWidth2={0.107}
          ringDisplacement={0.62}
          particlesScale={0.59}
        />
      </div>

      <div className="ag-welcome-content">
        <div className="ag-hero-logo">
          <AntigravityWordmarkLockup height={28} />
        </div>

        <div className="ag-hero-headline-wrap">
          <h1 className="ag-hero-headline">
            <TypedHeadline
              text={HERO_COPY.headline}
              startImmediately
              initialDelayMs={160}
              charIntervalMs={18}
              cursorPersists={false}
            />
          </h1>
        </div>

        <div className="ag-hero-cta">
          <button type="button" className="ag-btn ag-btn--secondary" onClick={onOpenWebApp}>
            <span>{HERO_COPY.secondaryCta}</span>
          </button>
          <button type="button" className="ag-btn ag-btn--primary" onClick={onDownload}>
            <span>{HERO_COPY.primaryCta}</span>
            <Download size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
