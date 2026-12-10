import { useState } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import { USE_CASES_COPY, USE_CASE_ITEMS, type UseCaseItem } from './antigravityHomeData';
import { TypedHeadline } from './TypedHeadline';

export function computeUseCaseSlideIndex(
  current: number,
  delta: -1 | 1,
  total: number
): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(total - 1, current + delta));
}

interface UseCasesSectionProps {
  onWatchCase: (item: UseCaseItem) => void;
  onOpenExternalUrl: (url: string) => void;
}

export function UseCasesSection({
  onWatchCase,
  onOpenExternalUrl,
}: UseCasesSectionProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = USE_CASE_ITEMS[activeIndex] ?? USE_CASE_ITEMS[0]!;

  return (
    <section
      className="ag-use-cases-section"
      aria-label="Developer use cases"
    >
      <div className="ag-container">
        <div className="ag-use-cases-header">
          <h2 className="ag-use-cases-title">
            <span>{USE_CASES_COPY.headingLine1}</span>
            <span className="ag-use-cases-title-sub">{USE_CASES_COPY.headingLine2}</span>
          </h2>
          <p className="ag-use-cases-intro">{USE_CASES_COPY.intro}</p>
        </div>

        <div className="ag-use-case-stage">
          <div
            className={`ag-use-case-media ag-use-case-media--${current.id}`}
            role="button"
            tabIndex={0}
            aria-label={`${USE_CASES_COPY.watchCaseLabel}: ${current.title}`}
            onClick={() => onWatchCase(current)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onWatchCase(current);
              }
            }}
          >
            <div className="ag-use-case-scrim" aria-hidden="true" />
            <div className="ag-use-case-overlay">
              <span className="ag-use-case-overlay-title">
                <TypedHeadline
                  key={current.id}
                  text={current.title}
                  startImmediately
                  initialDelayMs={60}
                  charIntervalMs={20}
                  cursorPersists={false}
                />
              </span>
            </div>
            <div className="ag-use-case-watch-pill">
              <Play size={14} fill="currentColor" aria-hidden="true" />
              <span>{current.watchLabel}</span>
            </div>
          </div>

          <div className="ag-use-case-footer">
            <div className="ag-use-case-copy">
              <h3 className="ag-use-case-item-title">{current.title}</h3>
              <p className="ag-use-case-item-desc">{current.description}</p>
              <div className="ag-use-case-links">
                <button
                  type="button"
                  className="ag-arrow-link"
                  onClick={() => onOpenExternalUrl(current.viewCaseHref)}
                >
                  <span>{USE_CASES_COPY.viewCaseLabel}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="ag-arrow-link"
                  onClick={() => onOpenExternalUrl(current.readDocsHref)}
                >
                  <span>{USE_CASES_COPY.readDocsLabel}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="ag-slider-controls" role="group" aria-label="Use case pagination">
              <button
                type="button"
                className="ag-slider-btn"
                aria-label="Previous slide"
                disabled={activeIndex === 0}
                onClick={() =>
                  setActiveIndex((i) => computeUseCaseSlideIndex(i, -1, USE_CASE_ITEMS.length))
                }
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ag-slider-btn"
                aria-label="Next slide"
                disabled={activeIndex === USE_CASE_ITEMS.length - 1}
                onClick={() =>
                  setActiveIndex((i) => computeUseCaseSlideIndex(i, 1, USE_CASE_ITEMS.length))
                }
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
