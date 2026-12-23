import { memo, useState } from 'react';
import { Compass, RotateCcw, Sun, X } from 'lucide-react';
import type { TrailDifficultyFilter } from '../lib/alpineEnhancements';
import { computeSolarPosition } from '../map/solarPosition';

export interface AlpineLegendBarProps {
  visible: boolean;
  showSlopeAngle?: boolean;
  sunHourLocal?: number | null;
  mountainLat?: number;
  mountainLng?: number;
  trailDifficultyFilter?: TrailDifficultyFilter;
  onChangeSunHour?: (hour: number | null) => void;
  onChangeTrailDifficultyFilter?: (filter: TrailDifficultyFilter) => void;
}

const TRAIL_SWATCHES: Array<{
  label: string;
  fill: string;
  kind: 'dot' | 'rail';
  filterKey?: TrailDifficultyFilter;
}> = [
  { label: 'Novice', fill: '#18794E', kind: 'dot', filterKey: 'easy' },
  { label: 'Easy', fill: '#1862B8', kind: 'dot', filterKey: 'easy' },
  { label: 'Intermediate', fill: '#CE2D24', kind: 'dot', filterKey: 'intermediate' },
  { label: 'Advanced', fill: '#141618', kind: 'dot', filterKey: 'advanced' },
  { label: 'Freeride', fill: '#C2850A', kind: 'dot', filterKey: 'advanced' },
  { label: 'Aerialway / Lift', fill: '#334155', kind: 'dot' },
  { label: 'Cog Rail / Train', fill: '#9F1239', kind: 'rail' },
];

const SLOPE_SWATCHES = [
  { label: '27-30°', fill: '#EAB308' },
  { label: '30-35°', fill: '#F97316' },
  { label: '35-45°', fill: '#DC2626' },
  { label: '45°+', fill: '#9333EA' },
] as const;

function formatLocalHour(hour: number): string {
  const clamped = Math.max(0, Math.min(24, hour));
  const wholeHours = Math.floor(clamped);
  const mins = Math.round((clamped - wholeHours) * 60);
  const hh = String(mins === 60 ? wholeHours + 1 : wholeHours).padStart(2, '0');
  const mm = String(mins === 60 ? 0 : mins).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const AlpineLegendBar = memo(function AlpineLegendBar({
  visible,
  showSlopeAngle = false,
  sunHourLocal = null,
  mountainLat = 46.02,
  mountainLng = 7.75,
  trailDifficultyFilter = 'all',
  onChangeSunHour,
  onChangeTrailDifficultyFilter,
}: AlpineLegendBarProps) {
  const [expanded, setExpanded] = useState(false);

  if (!visible) return null;

  const isLive = typeof sunHourLocal !== 'number';
  const activeHour = isLive ? 12 : sunHourLocal;
  const solar = computeSolarPosition(mountainLat, mountainLng, activeHour);

  return (
    <div className="pointer-events-auto fixed bottom-4 left-4 z-20 hidden lg:block">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          aria-label="Open trail key and sun aspect controls"
          className="hud-glass hud-press flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 px-3.5 py-2 text-xs font-semibold text-[var(--color-ink-primary)] shadow-md hover:bg-[var(--color-bg-surface)]"
        >
          <Compass className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
          <span>Trail Key &amp; Sun</span>
        </button>
      ) : (
        <section
          aria-label="Trail key and sun aspect"
          className="hud-glass w-[260px] rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-lg xl:w-[310px]"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
              <span className="font-display text-sm font-semibold tracking-wide text-[var(--color-ink-primary)]">
                Trail Key &amp; Sun
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Collapse trail key and sun"
              className="hud-press flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1 pb-3">
            {TRAIL_SWATCHES.map((item) => {
              const isSelected = Boolean(
                item.filterKey && trailDifficultyFilter === item.filterKey,
              );
              const content = (
                <>
                  {item.kind === 'rail' ? (
                    <svg
                      width="14"
                      height="10"
                      viewBox="0 0 14 10"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <rect x="0" y="2" width="14" height="6" rx="1.5" fill="#1E293B" />
                      <rect x="2" y="3.5" width="3" height="3" fill="#FFFFFF" />
                      <rect x="9" y="3.5" width="3" height="3" fill="#FFFFFF" />
                      <line x1="0" y1="5" x2="14" y2="5" stroke="#9F1239" strokeWidth="1.2" />
                    </svg>
                  ) : (
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <circle cx="5" cy="5" r="4" fill={item.fill} />
                    </svg>
                  )}
                  <span className="truncate text-xs font-medium">{item.label}</span>
                </>
              );

              if (item.filterKey && onChangeTrailDifficultyFilter) {
                return (
                  <button
                    key={item.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      onChangeTrailDifficultyFilter(
                        isSelected ? 'all' : item.filterKey!,
                      )
                    }
                    className={`flex min-h-[28px] items-center gap-2 rounded-lg px-1.5 text-left transition-colors duration-150 ${
                      isSelected
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
                    }`}
                  >
                    {content}
                  </button>
                );
              }

              return (
                <div
                  key={item.label}
                  className="flex min-h-[28px] items-center gap-2 px-1.5 text-[var(--color-ink-primary)]"
                >
                  {content}
                </div>
              );
            })}
          </div>

          {showSlopeAngle && (
            <div className="border-t border-[var(--color-border-whisper)] py-2.5">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                Slope Angle
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {SLOPE_SWATCHES.map((item) => (
                  <div key={item.label} className="flex items-center gap-2">
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <circle cx="5" cy="5" r="4" fill={item.fill} />
                    </svg>
                    <span className="tabular-nums text-xs font-medium text-[var(--color-ink-primary)]">
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-[var(--color-border-whisper)] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                <Sun className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
                <span>Sun &amp; Shade Aspect</span>
              </div>
              <span className="tabular-nums text-xs font-semibold text-[var(--color-ink-primary)]">
                {isLive ? 'Live Shading' : formatLocalHour(sunHourLocal)}
              </span>
            </div>

            <input
              type="range"
              min="7"
              max="17"
              step="0.25"
              value={activeHour}
              aria-label="Sun hour local time"
              onChange={(e) => onChangeSunHour?.(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[var(--color-control-selected-bg)]"
            />

            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                {isLive ? 'Default NW relief (315°)' : solar.summaryLabel}
              </span>
              <button
                type="button"
                disabled={isLive}
                onClick={() => onChangeSunHour?.(null)}
                className="hud-press flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--color-border-whisper)] px-2 text-[11px] font-medium text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)] disabled:cursor-default disabled:opacity-45"
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
});
