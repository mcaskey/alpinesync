import { ArrowRight, X } from 'lucide-react';
import type { LastLiftAlert } from '@alpinesync/core';

interface LastLiftPillProps {
  alert: LastLiftAlert;
  onRouteBack: (returnNodeId: string) => void;
  onDismiss?: () => void;
}

export function LastLiftPill({ alert, onRouteBack, onDismiss }: LastLiftPillProps) {
  const isUrgent = alert.severity === 'urgent' || alert.minutesRemaining <= 25;
  const sectorLabel =
    alert.fromSector === alert.toSector
      ? `${alert.fromSector} return`
      : `${alert.fromSector} to ${alert.toSector}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto mx-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 px-2.5 py-1.5 shadow-md backdrop-blur-md lg:mx-0 lg:w-[372px]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-surface)]"
        >
          <span
            className={`h-[7px] w-[7px] rounded-full ${
              isUrgent ? 'bg-[var(--color-ops-alert)]' : 'bg-[var(--color-ops-caution)]'
            }`}
          />
        </span>

        <div className="min-w-0 flex-1">
          <div className="break-words text-xs font-semibold leading-tight text-[var(--color-ink-primary)]">
            {alert.liftName} · {alert.closesAt}
          </div>
          <div className="tabular-nums break-words text-[11px] leading-tight text-[var(--color-ink-muted)]">
            {alert.minutesRemaining > 0 ? `${alert.minutesRemaining}m left` : 'Hold / Closed'} · {sectorLabel}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onRouteBack(alert.returnNodeId)}
          aria-label={`Route back to ${alert.liftName}`}
          className="touch-target flex shrink-0 items-center gap-1 rounded-xl bg-[var(--color-control-selected-bg)] px-2.5 text-xs font-semibold text-[var(--color-control-selected-fg)] transition-opacity duration-150 hover:opacity-90"
        >
          <span>Route Back</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" />
        </button>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss last lift alert"
            className="flex min-h-[44px] min-w-[36px] items-center justify-center rounded-xl text-[var(--color-ink-muted)] transition-colors duration-150 hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
