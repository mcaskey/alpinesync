import { memo } from 'react';
import { Mountain, Play } from 'lucide-react';
import type { UserGpsPosition } from '../hooks/useUserLocation';
import { formatElevation, formatSpeed, type UnitSystem } from '../lib/units';

export interface LiveSkiCockpitPillProps {
  visible: boolean;
  userPosition: UserGpsPosition | null;
  unitSystem: UnitSystem;
  onOpenRunLog: () => void;
}

export const LiveSkiCockpitPill = memo(function LiveSkiCockpitPill({
  visible,
  userPosition,
  unitSystem,
  onOpenRunLog,
}: LiveSkiCockpitPillProps) {
  if (!visible || !userPosition) return null;

  const activityLabel =
    userPosition.speedKmh >= 18
      ? 'Descending'
      : userPosition.speedKmh >= 5
        ? 'Moving'
        : 'Ready';

  return (
    <div
      role="region"
      aria-label="Live ski altitude and speed"
      data-testid="live-ski-cockpit-pill"
      className="hud-glass pointer-events-auto fixed bottom-[calc(var(--dock-clearance)+3.75rem)] left-2 z-20 flex items-center gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 px-2.5 py-1.5 shadow-md lg:bottom-4 lg:left-44"
    >
      <div className="flex items-center gap-2.5 pr-1">
        <Mountain className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
            {activityLabel}
          </div>
          <div className="tabular-nums flex items-center gap-2 text-xs font-bold text-[var(--color-ink-primary)]">
            <span>{formatElevation(userPosition.elevationM, unitSystem)}</span>
            <span className="text-[var(--color-ink-muted)]">·</span>
            <span>{formatSpeed(userPosition.speedKmh, unitSystem)}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenRunLog}
        aria-label="Open GPS run logger"
        className="hud-press flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90"
      >
        <Play className="h-3 w-3 shrink-0" />
        <span>Log Run</span>
      </button>
    </div>
  );
});
