import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  BLOG_ARTICLES,
  LATEST_BLOGS_COPY,
  type BlogArticleItem,
} from './antigravityHomeData';
import { AntigravityArchMark } from './AntigravityMarks';

export function computeBlogOffset(current: number, delta: -1 | 1, maxOffset: number): number {
  return Math.max(0, Math.min(maxOffset, current + delta));
}

interface LatestBlogsSectionProps {
  onSelectBlog: (article: BlogArticleItem) => void;
  onViewAllBlogs: () => void;
}

export function LatestBlogsSection({
  onSelectBlog,
  onViewAllBlogs,
}: LatestBlogsSectionProps) {
  const [offsetIndex, setOffsetIndex] = useState(0);
  const visibleCount = 4;
  const maxOffset = Math.max(0, BLOG_ARTICLES.length - visibleCount);

  return (
    <section className="ag-blogs-section" aria-label={LATEST_BLOGS_COPY.heading}>
      <div className="ag-container">
        <div className="ag-blogs-header">
          <h2 className="ag-blogs-heading">{LATEST_BLOGS_COPY.heading}</h2>
          <button
            type="button"
            className="ag-btn ag-btn--secondary"
            onClick={onViewAllBlogs}
          >
            <span>{LATEST_BLOGS_COPY.viewBlogLabel}</span>
          </button>
        </div>

        <div className="ag-blogs-viewport">
          <div
            className="ag-blogs-track"
            style={{
              transform: `translateX(calc(-${offsetIndex} * (25% + 6px)))`,
            }}
          >
            {BLOG_ARTICLES.map((article, idx) => (
              <article key={article.id} className="ag-blog-card">
                <button
                  type="button"
                  className="ag-blog-card-btn"
                  onClick={() => onSelectBlog(article)}
                >
                  <div
                    className="ag-blog-thumb"
                    style={{
                      background: `radial-gradient(circle at 25% 25%, ${article.accentFrom}, ${article.accentTo})`,
                    }}
                  >
                    <div className="ag-blog-thumb-orbit" aria-hidden="true" />
                    <div className="ag-blog-thumb-mark" aria-hidden="true">
                      <AntigravityArchMark size={40} />
                      <span className="ag-blog-thumb-index">0{idx + 1}</span>
                    </div>
                  </div>
                  <h3 className="ag-blog-title">{article.title}</h3>
                  <div className="ag-blog-meta">
                    <span>{article.date}</span>
                    {article.tags.map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                  <span className="ag-arrow-link ag-blog-read-link">
                    <span>{LATEST_BLOGS_COPY.readBlogLabel}</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </span>
                </button>
              </article>
            ))}
          </div>
        </div>

        <div className="ag-blogs-controls">
          <div className="ag-slider-controls" role="group" aria-label="Blog pagination">
            <button
              type="button"
              className="ag-slider-btn"
              aria-label="Previous blog cards"
              disabled={offsetIndex === 0}
              onClick={() => setOffsetIndex((i) => computeBlogOffset(i, -1, maxOffset))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ag-slider-btn"
              aria-label="Next blog cards"
              disabled={offsetIndex >= maxOffset}
              onClick={() => setOffsetIndex((i) => computeBlogOffset(i, 1, maxOffset))}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
