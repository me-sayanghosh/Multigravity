import { useEffect, useRef, useState } from 'react';
import { FEATURE_CTAS, FEATURE_ITEMS, type FeatureItem } from './antigravityHomeData';
import { FeatureSurfaceVisual } from './FeatureShowcaseVisuals';

interface FeatureExplorerSectionProps {
  focusedSurface?: FeatureItem['id'] | null;
  onExploreProduct: (item: FeatureItem) => void;
  onGetStarted: () => void;
}

export function FeatureExplorerSection({
  focusedSurface = null,
  onExploreProduct,
  onGetStarted,
}: FeatureExplorerSectionProps) {
  const [activeId, setActiveId] = useState<FeatureItem['id']>('app');
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!focusedSurface) return;
    setActiveId(focusedSurface);
    const target = itemRefs.current[focusedSurface];
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusedSurface]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('data-feature-id') as FeatureItem['id'] | null;
            if (id) setActiveId(id);
          }
        }
      },
      { threshold: 0.45 }
    );

    for (const item of FEATURE_ITEMS) {
      const node = itemRefs.current[item.id];
      if (node) observer.observe(node);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="ag-feature-explorer"
      className="ag-feature-explorer-section"
      aria-label="Antigravity products"
    >
      <div className="ag-container">
        <div className="ag-feature-list">
          {FEATURE_ITEMS.map((item) => {
            const isActive = activeId === item.id;
            return (
              <div
                key={item.id}
                ref={(el) => {
                  itemRefs.current[item.id] = el;
                }}
                data-feature-id={item.id}
                className={`ag-feature-row ${isActive ? 'ag-feature-row--active' : ''}`}
              >
                <div className="ag-feature-copy-col">
                  <div className="ag-feature-copy-sticky">
                    <button
                      type="button"
                      className="ag-feature-title-link"
                      onClick={() => {
                        setActiveId(item.id);
                        onExploreProduct(item);
                      }}
                    >
                      {item.title}
                    </button>
                    <p className="ag-feature-description">{item.description}</p>
                    {item.showCtas && (
                      <div className="ag-feature-ctas">
                        <button
                          type="button"
                          className="ag-btn ag-btn--secondary"
                          onClick={() => onExploreProduct(item)}
                        >
                          <span>{FEATURE_CTAS.exploreProduct}</span>
                        </button>
                        <button
                          type="button"
                          className="ag-btn ag-btn--primary"
                          onClick={onGetStarted}
                        >
                          <span>{FEATURE_CTAS.getStarted}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <div className="ag-feature-media-col">
                  <div
                    className="ag-feature-media-interactive"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${item.title}`}
                    onClick={() => {
                      setActiveId(item.id);
                      if (item.id === 'app') {
                        onGetStarted();
                      } else {
                        onExploreProduct(item);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveId(item.id);
                        if (item.id === 'app') {
                          onGetStarted();
                        } else {
                          onExploreProduct(item);
                        }
                      }
                    }}
                  >
                    <FeatureSurfaceVisual surface={item.id} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
