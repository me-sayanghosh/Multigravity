import {
  AlertTriangle,
  CheckCircle2,
  CirclePause,
  Gauge,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { ACCOUNT_STATUS_META, type AccountStatus } from '@multigravity/shared';

interface StatusBadgeProps {
  status: AccountStatus;
  compact?: boolean;
}

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const meta = ACCOUNT_STATUS_META[status];
  const text = compact ? meta.shortLabel : meta.label;

  const renderIcon = () => {
    const size = 13;
    switch (meta.iconName) {
      case 'loader':
        return <Loader2 size={size} className="mg-spin" aria-hidden="true" />;
      case 'shield-alert':
        return <ShieldAlert size={size} aria-hidden="true" />;
      case 'check-circle':
        return <CheckCircle2 size={size} aria-hidden="true" />;
      case 'gauge':
        return <Gauge size={size} aria-hidden="true" />;
      case 'alert-triangle':
        return <AlertTriangle size={size} aria-hidden="true" />;
      case 'circle-pause':
      default:
        return <CirclePause size={size} aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`mg-badge mg-badge--${meta.tone}`}
      role="status"
      aria-live="polite"
      aria-label={`Status: ${meta.label}`}
      data-status={status}
    >
      {renderIcon()}
      <span>{text}</span>
    </span>
  );
}
