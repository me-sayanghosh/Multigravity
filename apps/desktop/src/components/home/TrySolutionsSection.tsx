import { useState } from 'react';
import { SOLUTION_BANNERS } from './antigravityHomeData';
import { MorphingParticlesCanvas } from './MorphingParticlesCanvas';

interface TrySolutionsSectionProps {
  onDownload: () => void;
  onOpenExternalUrl: (url: string) => void;
}

export function TrySolutionsSection({
  onDownload,
  onOpenExternalUrl,
}: TrySolutionsSectionProps) {
  const [hoveredId, setHoveredId] = useState<'developers' | 'organizations' | null>(null);

  return (
    <section className="ag-try-solutions-section" aria-label="Solutions">
      <div className="ag-solutions-grid">
        {SOLUTION_BANNERS.map((banner) => {
          const isHovered = hoveredId === banner.id;
          return (
            <div
              key={banner.id}
              className="ag-solution-col"
              onMouseEnter={() => setHoveredId(banner.id)}
              onMouseLeave={() => setHoveredId(null)}
            >
              <div className="ag-solution-bg">
                <MorphingParticlesCanvas variant={banner.id} active={isHovered} />
              </div>
              <div className="ag-solution-content">
                <span className="ag-solution-badge">{banner.badge}</span>
                <h3 className="ag-solution-title">{banner.title}</h3>
                <p className="ag-solution-subtitle">{banner.subtitle}</p>
                <div className="ag-solution-cta">
                  <button
                    type="button"
                    className={`ag-btn ${
                      banner.ctaVariant === 'primary' ? 'ag-btn--primary' : 'ag-btn--secondary'
                    }`}
                    onClick={() => {
                      if (banner.id === 'developers') {
                        onDownload();
                      } else {
                        onOpenExternalUrl(banner.href);
                      }
                    }}
                  >
                    <span>{banner.ctaLabel}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
