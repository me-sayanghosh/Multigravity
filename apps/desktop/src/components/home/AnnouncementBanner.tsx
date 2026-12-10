import { ArrowRight, X } from 'lucide-react';
import { ANNOUNCEMENT_COPY } from './antigravityHomeData';
import { SparkleIcon } from './AntigravityMarks';

interface AnnouncementBannerProps {
  visible: boolean;
  onDismiss: () => void;
  onReadPost: () => void;
}

export function AnnouncementBanner({
  visible,
  onDismiss,
  onReadPost,
}: AnnouncementBannerProps) {
  if (!visible) return null;

  return (
    <div
      className="ag-announcement-bar"
      role="region"
      aria-label={`${ANNOUNCEMENT_COPY.badge} announcement`}
    >
      <div className="ag-announcement-center">
        <button type="button" className="ag-announcement-link" onClick={onReadPost}>
          <span className="ag-announcement-badge">
            <SparkleIcon size={11} className="ag-announcement-spark" />
            <span>{ANNOUNCEMENT_COPY.badge.toUpperCase()}</span>
          </span>
          <span className="ag-announcement-text">{ANNOUNCEMENT_COPY.text}</span>
          <span className="ag-announcement-divider" aria-hidden="true" />
          <span className="ag-announcement-cta">
            <span>{ANNOUNCEMENT_COPY.ctaLabel}</span>
            <ArrowRight size={13} aria-hidden="true" />
          </span>
        </button>
      </div>
      <button
        type="button"
        className="ag-announcement-dismiss"
        aria-label={ANNOUNCEMENT_COPY.dismissLabel}
        title={ANNOUNCEMENT_COPY.dismissLabel}
        onClick={onDismiss}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
