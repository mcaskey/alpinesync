import { AlertTriangle, ArrowRight } from 'lucide-react';
import type { LastLiftAlert } from '@alpinesync/core';

interface LastLiftPillProps {
  alert: LastLiftAlert;
  onRouteBack: (returnNodeId: string) => void;
}

export function LastLiftPill({ alert, onRouteBack }: LastLiftPillProps) {
  const isUrgent = alert.severity === 'urgent' || alert.minutesRemaining <= 25;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto mx-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 px-3 py-2 shadow-lg backdrop-blur-md"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
          style={{ backgroundColor: isUrgent ? '#B91C1C' : '#B4690E' }}
        >
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-[var(--color-ink-primary)]">
            {alert.liftName} closes at {alert.closesAt}
          </div>
          <div className="tabular-nums truncate text-xs text-[var(--color-ink-muted)]">
            {alert.minutesRemaining}m left · {alert.fromSector} to {alert.toSector}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onRouteBack(alert.returnNodeId)}
        className="touch-target flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
      >
        <span>Route Back</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
