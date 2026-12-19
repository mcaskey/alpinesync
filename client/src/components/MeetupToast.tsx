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
      className="pointer-events-auto mx-auto flex w-full max-w-xl items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 px-3 py-2 shadow-md backdrop-blur-md"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-bg-surface)]"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-ops-open)]" />
        </span>

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="break-words text-xs font-semibold leading-snug text-[var(--color-ink-primary)]">
            {pin.createdBy} dropped Meetup: {pin.label}
          </div>
          <div className="tabular-nums break-words text-xs leading-snug text-[var(--color-ink-muted)]">
            {pin.note ? `${pin.note} · ` : ''}
            {formatElevation(pin.elevationM, unitSystem)}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onRouteToPin(pin)}
          className="touch-target flex items-center gap-1.5 rounded-xl bg-[var(--color-control-selected-bg)] px-3 text-xs font-semibold text-[var(--color-control-selected-fg)] transition-opacity duration-150 hover:opacity-90"
        >
          <Navigation className="h-3.5 w-3.5 shrink-0" />
          <span>Route Me There</span>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss meetup notification"
          className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-85"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
