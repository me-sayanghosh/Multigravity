import { useEffect } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import type { BlogArticleItem } from './antigravityHomeData';
import { AntigravityArchMark } from './AntigravityMarks';

interface BlogArticleModalProps {
  article: BlogArticleItem | null;
  onClose: () => void;
  onOpenExternalUrl: (url: string) => void;
}

export function BlogArticleModal({
  article,
  onClose,
  onOpenExternalUrl,
}: BlogArticleModalProps) {
  useEffect(() => {
    if (!article) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [article, onClose]);

  if (!article) return null;

  return (
    <div
      className="ag-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={article.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ag-modal-card">
        <div className="ag-modal-header">
          <div className="ag-modal-title-row">
            <AntigravityArchMark size={22} />
            <div>
              <h2 className="ag-modal-title">{article.title}</h2>
              <p className="ag-modal-subtitle">
                {article.date} · {article.tags.join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ag-modal-close"
            aria-label="Close article preview"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="ag-blog-modal-body">
          <div
            className="ag-blog-modal-banner"
            style={{
              background: `radial-gradient(circle at 25% 25%, ${article.accentFrom}, ${article.accentTo})`,
            }}
          />
          <p className="ag-blog-modal-summary">{article.summary}</p>
        </div>

        <div className="ag-modal-footer">
          <button type="button" className="ag-btn ag-btn--secondary ag-btn--sm" onClick={onClose}>
            <span>Close</span>
          </button>
          <button
            type="button"
            className="ag-btn ag-btn--primary ag-btn--sm"
            onClick={() => onOpenExternalUrl(article.href)}
          >
            <span>Read on antigravity.google</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
