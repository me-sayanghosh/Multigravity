import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, X } from 'lucide-react';
import { DOWNLOAD_SURVEY_COPY } from './antigravityHomeData';
import { AntigravityArchMark } from './AntigravityMarks';

interface DownloadSurveyModalProps {
  arch: 'apple-silicon' | 'intel' | 'default' | null;
  onClose: () => void;
  onOpenExternalUrl: (url: string) => void;
}

export function DownloadSurveyModal({
  arch,
  onClose,
  onOpenExternalUrl,
}: DownloadSurveyModalProps) {
  const [selectedSource, setSelectedSource] = useState<string | null>(null);

  useEffect(() => {
    setSelectedSource(null);
  }, [arch]);

  useEffect(() => {
    if (!arch) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [arch, onClose]);

  if (!arch) return null;

  const archLabel =
    arch === 'apple-silicon'
      ? 'Apple Silicon (arm64)'
      : arch === 'intel'
        ? 'Intel (x64)'
        : 'macOS · Windows · Linux';

  return (
    <div
      className="ag-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={DOWNLOAD_SURVEY_COPY.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ag-modal-card">
        <div className="ag-modal-header">
          <div className="ag-modal-title-row">
            <AntigravityArchMark size={22} />
            <div>
              <h2 className="ag-modal-title">{DOWNLOAD_SURVEY_COPY.title}</h2>
              <p className="ag-modal-subtitle">{archLabel}</p>
            </div>
          </div>
          <button
            type="button"
            className="ag-modal-close"
            aria-label="Close download dialog"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="ag-survey-body">
          {selectedSource ? (
            <div className="ag-survey-thanks" role="status">
              <CheckCircle2 size={28} color="#34A853" aria-hidden="true" />
              <p className="ag-survey-thanks-text">{DOWNLOAD_SURVEY_COPY.thanksLabel}</p>
            </div>
          ) : (
            <>
              <h3 className="ag-survey-prompt">{DOWNLOAD_SURVEY_COPY.prompt}</h3>
              <p className="ag-survey-sub">{DOWNLOAD_SURVEY_COPY.subtitle}</p>
              <div className="ag-survey-grid">
                {DOWNLOAD_SURVEY_COPY.options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className="ag-survey-option"
                    onClick={() => setSelectedSource(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="ag-modal-footer">
          <button
            type="button"
            className="ag-btn ag-btn--secondary ag-btn--sm"
            onClick={() => onOpenExternalUrl('https://antigravity.google/download/')}
          >
            <span>antigravity.google/download</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ag-btn ag-btn--primary ag-btn--sm"
            onClick={onClose}
          >
            <span>{selectedSource ? 'Done' : DOWNLOAD_SURVEY_COPY.skipLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
