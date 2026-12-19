import { ArrowRight } from 'lucide-react';
import type { LastLiftAlert } from '@alpinesync/core';

interface LastLiftPillProps {
  alert: LastLiftAlert;
  onRouteBack: (returnNodeId: string) => void;
}

export function LastLiftPill({ alert, onRouteBack }: LastLiftPillProps) {
  const isUrgent = alert.severity === 'urgent' || alert.minutesRemaining <= 25;
  const sectorLabel =
    alert.fromSector === alert.toSector
      ? `${alert.fromSector} return`
      : `${alert.fromSector} to ${alert.toSector}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto mx-auto flex w-full max-w-xl items-center justify-between gap-2.5 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 px-3 py-2 shadow-md backdrop-blur-md"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-surface)]"
        >
          <span
            className={`h-[7px] w-[7px] rounded-full ${
              isUrgent ? 'bg-[var(--color-ops-alert)]' : 'bg-[var(--color-ops-caution)]'
            }`}
          />
        </span>

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="break-words text-xs font-semibold leading-snug text-[var(--color-ink-primary)]">
            {alert.liftName} · {alert.closesAt}
          </div>
          <div className="tabular-nums break-words text-xs leading-snug text-[var(--color-ink-muted)]">
            {alert.minutesRemaining}m left · {sectorLabel}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onRouteBack(alert.returnNodeId)}
        aria-label={`Route back to ${alert.liftName}`}
        className="touch-target flex shrink-0 items-center gap-1 rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-xs font-semibold text-[var(--color-control-selected-fg)] transition-opacity duration-150 hover:opacity-90"
      >
        <span>Route Back</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
      </button>
    </div>
  );
}
