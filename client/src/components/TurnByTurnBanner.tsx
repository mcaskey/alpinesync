import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import type { RouteResult } from '@alpinesync/core';
import { formatDurationMin, getPisteDotClass } from '../lib/pisteStyles';
import { formatDistance, type UnitSystem } from '../lib/units';

interface TurnByTurnBannerProps {
  route: RouteResult;
  stepIndex: number;
  unitSystem: UnitSystem;
  voiceEnabled: boolean;
  isTourPlaying: boolean;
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
  onPrevStep,
  onNextStep,
  onToggleTour,
  onToggleVoice,
  onClearRoute,
}: TurnByTurnBannerProps) {
  const step = route.steps[stepIndex];
  if (!step) return null;

  const dotClass =
    step.kind === 'piste'
      ? getPisteDotClass(step.difficulty)
      : 'bg-[var(--color-piste-blue)]';

  return (
    <section
      aria-label="Active turn-by-turn guidance"
      className="pointer-events-auto mx-auto w-full max-w-xl rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3 shadow-md backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-bg-surface)] px-2 py-0.5 text-xs font-semibold capitalize text-[var(--color-ink-primary)]">
              <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
              {step.kind === 'lift'
                ? step.liftType?.replace('_', ' ') || 'Lift'
                : step.difficulty?.replace('_', ' ') || 'Piste'}
            </span>
            <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
              Step {stepIndex + 1} of {route.steps.length}
            </span>
            <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
              {formatDistance(step.distanceM, unitSystem)} · {formatDurationMin(step.durationSec)}
              {step.waitMin > 0 ? ` + ${step.waitMin}m queue` : ''}
            </span>
          </div>

          <p className="break-words font-[var(--font-display)] text-lg font-bold leading-tight text-[var(--color-ink-primary)] sm:text-xl">
            {step.instruction}
          </p>

          {(step.pisteMarkerRange || step.nextHint) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-ink-muted)]">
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
            className={`touch-target flex items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors duration-150 ${
              isTourPlaying
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            {isTourPlaying ? <Pause className="h-4 w-4 shrink-0" /> : <Play className="h-4 w-4 shrink-0" />}
            <span>Tour</span>
          </button>

          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={voiceEnabled ? 'Mute voice guidance' : 'Enable voice guidance'}
            aria-pressed={voiceEnabled}
            className={`touch-target flex items-center justify-center rounded-xl transition-colors duration-150 ${
              voiceEnabled
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onClearRoute}
            aria-label="Clear active route"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-80"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onPrevStep}
          disabled={stepIndex <= 0}
          aria-label="Previous wayfind step"
          className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-3 text-sm font-semibold text-[var(--color-ink-primary)] transition-opacity duration-150 disabled:opacity-40"
        >
          <ChevronLeft className="h-5 w-5" />
          <span>Prev</span>
        </button>

        <div className="tabular-nums px-2 text-center text-xs text-[var(--color-ink-muted)]">
          Total {formatDurationMin(route.totalDurationSec)}
        </div>

        <button
          type="button"
          onClick={onNextStep}
          disabled={stepIndex >= route.steps.length - 1}
          aria-label="Next wayfind step"
          className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </section>
  );
}
