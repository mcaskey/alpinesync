import { Navigation, X } from 'lucide-react';
import type { MeetupPin } from '@alpinesync/core';
import { formatElevation, type UnitSystem } from '../lib/units';

interface MeetupToastProps {
  pin: MeetupPin;
  unitSystem: UnitSystem;
  onRouteToPin: (pin: MeetupPin) => void;
  onDismiss: () => void;
}

export function MeetupToast({ pin, unitSystem, onRouteToPin, onDismiss }: MeetupToastProps) {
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
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-ops-open)]" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="break-words text-xs font-semibold leading-tight text-[var(--color-ink-primary)]">
            {pin.createdBy}: {pin.label}
          </div>
          <div className="tabular-nums break-words text-[11px] leading-tight text-[var(--color-ink-muted)]">
            {pin.note ? `${pin.note} · ` : ''}
            {formatElevation(pin.elevationM, unitSystem)}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onRouteToPin(pin)}
          className="touch-target flex items-center gap-1 rounded-xl bg-[var(--color-control-selected-bg)] px-2.5 text-xs font-semibold text-[var(--color-control-selected-fg)] transition-opacity duration-150 hover:opacity-90"
        >
          <Navigation className="h-3.5 w-3.5 shrink-0" />
          <span>Route Me There</span>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss meetup notification"
          className="flex min-h-[44px] min-w-[36px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-85"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
