import { useEffect } from 'react';
import { ArrowUpRight, Play, Sparkles, Terminal, X } from 'lucide-react';
import { AntigravityArchMark } from './AntigravityMarks';

export interface VideoPreviewPayload {
  title: string;
  subtitle: string;
  externalUrl: string;
}

interface HomeVideoModalProps {
  preview: VideoPreviewPayload | null;
  onClose: () => void;
  onLaunchWorkspace: () => void;
  onOpenExternalUrl: (url: string) => void;
}

export function HomeVideoModal({
  preview,
  onClose,
  onLaunchWorkspace,
  onOpenExternalUrl,
}: HomeVideoModalProps) {
  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, onClose]);

  if (!preview) return null;

  return (
    <div
      className="ag-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={preview.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ag-modal-card ag-video-modal">
        <div className="ag-modal-header">
          <div className="ag-modal-title-row">
            <AntigravityArchMark size={20} />
            <div>
              <h2 className="ag-modal-title">{preview.title}</h2>
              <p className="ag-modal-subtitle">{preview.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="ag-modal-close"
            aria-label="Close modal"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="ag-video-stage">
          <div className="ag-video-stage-glow" aria-hidden="true" />
          <div className="ag-video-stage-content">
            <div className="ag-video-stage-badge">
              <Sparkles size={13} aria-hidden="true" />
              <span>Agent-First Mission Control</span>
            </div>
            <div className="ag-video-terminal">
              <div className="ag-video-terminal-bar">
                <Terminal size={13} aria-hidden="true" />
                <span>antigravity-agent — orchestrator</span>
              </div>
              <div className="ag-video-terminal-lines">
                <div className="ag-video-line ag-video-line--1">
                  $ agy run &quot;Design, implement &amp; verify production build&quot;
                </div>
                <div className="ag-video-line ag-video-line--2">
                  ▸ Planning architecture across editor, terminal &amp; browser...
                </div>
                <div className="ag-video-line ag-video-line--3">
                  ✓ 14 tests passing · Artifact walkthrough ready for review
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ag-modal-footer">
          <button
            type="button"
            className="ag-btn ag-btn--secondary ag-btn--sm"
            onClick={() => onOpenExternalUrl(preview.externalUrl)}
          >
            <Play size={14} aria-hidden="true" />
            <span>Watch on YouTube</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ag-btn ag-btn--primary ag-btn--sm"
            onClick={() => {
              onClose();
              onLaunchWorkspace();
            }}
          >
            <span>Open web app</span>
          </button>
        </div>
      </div>
    </div>
  );
}
