import { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { RouteResult } from '@alpinesync/core';
import { hapticSelection } from '../lib/nativeBridge';
import { formatDurationMin, getPisteDotClass } from '../lib/pisteStyles';
import type { LiveRouteProgress } from '../lib/routeProgress';
import { formatDistance, type UnitSystem } from '../lib/units';

interface TurnByTurnBannerProps {
  route: RouteResult;
  stepIndex: number;
  unitSystem: UnitSystem;
  voiceEnabled: boolean;
  isTourPlaying: boolean;
  compact?: boolean;
  liveProgress?: LiveRouteProgress | null;
  onRecalculateFromGps?: () => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onToggleTour: () => void;
  onToggleVoice: () => void;
  onClearRoute: () => void;
}

function formatNextHint(rawHint: string): string {
  const cleaned = rawHint.replace(/^(?:Then|Next)\s*:\s*/i, '').trim();
  return `Next: ${cleaned}`;
}

export function TurnByTurnBanner({
  route,
  stepIndex,
  unitSystem,
  voiceEnabled,
  isTourPlaying,
  compact = false,
  liveProgress = null,
  onRecalculateFromGps,
  onPrevStep,
  onNextStep,
  onToggleTour,
  onToggleVoice,
  onClearRoute,
}: TurnByTurnBannerProps) {
  const [manualCompact, setManualCompact] = useState<boolean | null>(null);
  const step = route.steps[stepIndex];
  if (!step) return null;

  const isCompact = manualCompact ?? compact;
  const toggleCompact = () => {
    hapticSelection();
    setManualCompact((prev) => !(prev ?? compact));
  };

  const dotClass =
    step.kind === 'piste'
      ? getPisteDotClass(step.difficulty)
      : 'bg-[var(--color-piste-blue)]';

  if (isCompact) {
    return (
      <section
        aria-label="Active turn-by-turn guidance"
        className="alpine-contain-panel pointer-events-auto mx-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 px-2.5 py-1.5 shadow-md backdrop-blur-md lg:mx-0 lg:w-[372px]"
      >
        <div className="min-w-0 flex-1">
          <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
            Step {stepIndex + 1}/{route.steps.length} · {formatDurationMin(route.totalDurationSec)}
          </div>
          <p className="truncate font-[var(--font-display)] text-sm font-bold text-[var(--color-ink-primary)]">
            {step.instruction}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onNextStep}
            disabled={stepIndex >= route.steps.length - 1}
            aria-label="Next wayfind step"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)] disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            data-testid="tbt-toggle-expand"
            onClick={toggleCompact}
            aria-expanded={false}
            aria-label="Expand turn-by-turn card"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClearRoute}
            aria-label="Clear active route"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Active turn-by-turn guidance"
      className="alpine-contain-panel pointer-events-auto mx-auto w-full max-w-md rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/94 p-2.5 shadow-md backdrop-blur-md lg:mx-0 lg:w-[372px]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold capitalize text-[var(--color-ink-primary)]">
              <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
              {step.kind === 'lift'
                ? step.liftType?.replace('_', ' ') || 'Lift'
                : step.difficulty?.replace('_', ' ') || 'Piste'}
            </span>
            <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
              Step {stepIndex + 1}/{route.steps.length} · {formatDistance(step.distanceM, unitSystem)} ·{' '}
              {formatDurationMin(step.durationSec)}
              {step.kind === 'piste' && step.distanceM > 10 && step.elevationDeltaM !== 0
                ? ` · ${Math.min(55, Math.round((Math.atan2(Math.abs(step.elevationDeltaM), step.distanceM) * 180) / Math.PI))}° pitch`
                : ''}
              {step.waitMin > 0 ? ` +${step.waitMin}m` : ''}
            </span>
          </div>

          <p className="break-words font-[var(--font-display)] text-base font-bold leading-tight text-[var(--color-ink-primary)] sm:text-lg">
            {step.instruction}
          </p>

          {(step.pisteMarkerRange || step.nextHint) && (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--color-ink-muted)]">
              {step.pisteMarkerRange && (
                <span className="tabular-nums">{step.pisteMarkerRange}</span>
              )}
              {step.pisteMarkerRange && step.nextHint && <span>·</span>}
              {step.nextHint && (
                <span className="font-medium text-[var(--color-ink-primary)]">
                  {formatNextHint(step.nextHint)}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggleTour}
            aria-label={isTourPlaying ? 'Pause 3D route tour' : 'Start 3D route tour'}
            aria-pressed={isTourPlaying}
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold transition-colors duration-150 ${
              isTourPlaying
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            {isTourPlaying ? <Pause className="h-3.5 w-3.5 shrink-0" /> : <Play className="h-3.5 w-3.5 shrink-0" />}
            <span>Tour</span>
          </button>

          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
            aria-pressed={voiceEnabled}
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors duration-150 ${
              voiceEnabled
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            data-testid="tbt-toggle-expand"
            onClick={toggleCompact}
            aria-expanded={true}
            aria-label="Contract turn-by-turn card"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-80"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClearRoute}
            aria-label="Clear active route"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onPrevStep}
          disabled={stepIndex <= 0}
          aria-label="Previous wayfind step"
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)] transition-opacity duration-150 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Prev</span>
        </button>

        <div className="tabular-nums px-1.5 text-center text-[11px] text-[var(--color-ink-muted)]">
          {liveProgress
            ? `${formatDistance(liveProgress.remainingDistanceM, unitSystem)} · ${formatDurationMin(liveProgress.remainingDurationSec)} left`
            : `Total ${formatDurationMin(route.totalDurationSec)}`}
        </div>

        <button
          type="button"
          onClick={onNextStep}
          disabled={stepIndex >= route.steps.length - 1}
          aria-label="Next wayfind step"
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {liveProgress?.isOffRoute && onRecalculateFromGps && (
        <button
          type="button"
          data-testid="tbt-recalculate-btn"
          onClick={onRecalculateFromGps}
          className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90"
        >
          <span>Off route · Recalculate from GPS</span>
        </button>
      )}

      {liveProgress && (
        <div
          aria-hidden="true"
          className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--color-bg-surface)]"
        >
          <div
            className="h-full rounded-full bg-[var(--color-action-primary-bg)] transition-[width] duration-300"
            style={{ width: `${Math.round(liveProgress.progressRatio * 100)}%` }}
          />
        </div>
      )}
    </section>
  );
}
