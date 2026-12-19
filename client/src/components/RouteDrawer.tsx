import { useState } from 'react';
import { ArrowRight, Compass, GitMerge, Navigation, X } from 'lucide-react';
import type {
  GroupMember,
  InterceptResult,
  LiftWaitEstimate,
  PisteDifficulty,
  ResortGraph,
  RoutePreferences,
  RouteResult,
} from '@alpinesync/core';
import {
  formatDurationMin,
  getPisteDotClass,
  getWaitDotClass,
} from '../lib/pisteStyles';
import { formatDistance, formatElevation, type UnitSystem } from '../lib/units';

interface RouteDrawerProps {
  open: boolean;
  graph: ResortGraph;
  unitSystem: UnitSystem;
  members: GroupMember[];
  waitEstimates: Record<string, LiftWaitEstimate>;
  originNodeId: string;
  destinationNodeId: string;
  preferences: RoutePreferences;
  interceptMode: boolean;
  selectedFriendId: string;
  activeRoute: RouteResult | null;
  interceptResult: InterceptResult | null;
  activeStepIndex: number;
  loading: boolean;
  onClose: () => void;
  onChangeOrigin: (nodeId: string) => void;
  onChangeDestination: (nodeId: string) => void;
  onChangePreferences: (prefs: RoutePreferences) => void;
  onToggleInterceptMode: (enabled: boolean) => void;
  onSelectFriend: (friendId: string) => void;
  onCalculate: () => void;
  onSelectStep: (index: number) => void;
}

const MAX_SKILL_OPTIONS: Array<{ value: '' | PisteDifficulty; label: string }> = [
  { value: '', label: 'All Terrain' },
  { value: 'green', label: 'Green Only' },
  { value: 'blue', label: 'Up to Blue' },
  { value: 'red', label: 'Up to Red' },
  { value: 'black', label: 'Up to Black' },
];

function formatNextHint(rawHint: string): string {
  const cleaned = rawHint.replace(/^(?:Then|Next)\s*:\s*/i, '').trim();
  return `Next: ${cleaned}`;
}

export function RouteDrawer({
  open,
  graph,
  unitSystem,
  members,
  waitEstimates,
  originNodeId,
  destinationNodeId,
  preferences,
  interceptMode,
  selectedFriendId,
  activeRoute,
  interceptResult,
  activeStepIndex,
  loading,
  onClose,
  onChangeOrigin,
  onChangeDestination,
  onChangePreferences,
  onToggleInterceptMode,
  onSelectFriend,
  onCalculate,
  onSelectStep,
}: RouteDrawerProps) {
  const [showOriginPicker, setShowOriginPicker] = useState(false);

  if (!open) return null;

  const togglePref = (key: 'avoidBlack' | 'avoidDragLifts' | 'pisteOnly') => {
    const nextVal = !preferences[key];
    onChangePreferences({
      ...preferences,
      [key]: nextVal,
      ...(key === 'avoidBlack' ? { avoidDoubleBlack: nextVal } : {}),
    });
  };

  const handleMaxSkillChange = (raw: string) => {
    const nextMax = raw ? (raw as PisteDifficulty) : undefined;
    onChangePreferences({
      ...preferences,
      maxDifficulty: nextMax,
    });
  };

  return (
    <aside
      aria-label="Route planner"
      className="pointer-events-auto fixed inset-x-2 bottom-[4.55rem] z-30 mx-auto max-h-[46vh] max-w-lg overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-xl backdrop-blur-md lg:inset-x-auto lg:bottom-[4.75rem] lg:left-4 lg:top-[4.5rem] lg:mx-0 lg:max-h-none lg:w-[372px]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--color-ink-muted)]" />
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]">
            Alpine Wayfind
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close route drawer"
          className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Mode Switch: Standard vs Intercept */}
      <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--color-bg-surface)] p-1">
        <button
          type="button"
          onClick={() => onToggleInterceptMode(false)}
          className={`touch-target flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors duration-150 ${
            !interceptMode
              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
              : 'text-[var(--color-ink-muted)]'
          }`}
        >
          <Navigation className="h-4 w-4" />
          <span>Point to Point</span>
        </button>
        <button
          type="button"
          onClick={() => onToggleInterceptMode(true)}
          className={`touch-target flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors duration-150 ${
            interceptMode
              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
              : 'text-[var(--color-ink-muted)]'
          }`}
        >
          <GitMerge className="h-4 w-4" />
          <span>Intercept Friend</span>
        </button>
      </div>

      {/* Origin & Destination / Friend Picker */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--color-ink-muted)]">
            Starting from:{' '}
            <strong className="text-[var(--color-ink-primary)]">
              {graph.nodes.find((n) => n.id === originNodeId)?.name ?? 'Current Position'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setShowOriginPicker((v) => !v)}
            className="min-h-[36px] rounded-lg bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
          >
            {showOriginPicker ? 'Hide origin' : 'Change origin'}
          </button>
        </div>

        {showOriginPicker && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--color-ink-muted)]">Origin</span>
            <select
              value={originNodeId}
              onChange={(e) => onChangeOrigin(e.target.value)}
              aria-label="Route origin"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            >
              {graph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({formatElevation(n.elevationM, unitSystem)})
                </option>
              ))}
            </select>
          </label>
        )}

        {!interceptMode ? (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--color-ink-muted)]">Destination</span>
            <select
              value={destinationNodeId}
              onChange={(e) => onChangeDestination(e.target.value)}
              aria-label="Route destination"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            >
              {graph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} · {n.sector} ({formatElevation(n.elevationM, unitSystem)})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--color-ink-muted)]">
              Friend to Intercept
            </span>
            <select
              value={selectedFriendId}
              onChange={(e) => onSelectFriend(e.target.value)}
              aria-label="Friend to intercept"
              className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.heading.summary}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Max Skill Level Selector */}
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-ink-muted)]">
            Max Skill Level
          </span>
          <select
            value={preferences.maxDifficulty ?? ''}
            onChange={(e) => handleMaxSkillChange(e.target.value)}
            aria-label="Max skill level"
            className="min-h-[48px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-base text-[var(--color-ink-primary)] sm:text-sm"
          >
            {MAX_SKILL_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {/* Skill & Lift Filters */}
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            { key: 'avoidBlack' as const, label: 'Avoid Black' },
            { key: 'avoidDragLifts' as const, label: 'No T-Bars' },
            { key: 'pisteOnly' as const, label: 'Piste Only (No Yellow)' },
          ].map(({ key, label }) => {
            const active = Boolean(preferences[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => togglePref(key)}
                aria-pressed={active}
                className={`min-h-[48px] rounded-xl px-3.5 text-xs font-semibold transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                    : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Primary Action CTA */}
        <button
          type="button"
          onClick={onCalculate}
          disabled={loading}
          className="touch-target flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-95 disabled:opacity-60"
        >
          <span>{loading ? 'Calculating...' : interceptMode ? 'Find Intercept Hub' : 'Calculate Route'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Intercept Dual-Arrival Timeline */}
      {interceptMode && interceptResult && interceptResult.found && (
        <div className="mt-4 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--color-ink-muted)]">
              Rendezvous Hub
            </span>
            <span className="tabular-nums inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-ops-open)]" />
              Wait buffer {interceptResult.waitBufferMin}m
            </span>
          </div>
          <div className="mt-1 font-[var(--font-display)] text-xl font-bold text-[var(--color-ink-primary)]">
            {interceptResult.rendezvousName}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
              <div className="text-[var(--color-ink-muted)]">Your ETA</div>
              <div className="tabular-nums text-base font-bold text-[var(--color-ink-primary)]">
                {interceptResult.selfEtaMin} min
              </div>
            </div>
            <div className="rounded-lg bg-[var(--color-bg-elevated)] p-2">
              <div className="text-[var(--color-ink-muted)]">Friend ETA</div>
              <div className="tabular-nums text-base font-bold text-[var(--color-ink-primary)]">
                {interceptResult.friendEtaMin} min
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Route Result */}
      {activeRoute && (
        <div className="mt-4 space-y-2">
          {!activeRoute.found ? (
            <p className="rounded-xl bg-[var(--color-bg-surface)] p-3 text-sm text-[var(--color-ink-muted)]">
              {activeRoute.reason || 'No open route matches the selected skill filters.'}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-xs">
                <span className="tabular-nums font-semibold text-[var(--color-ink-primary)]">
                  {formatDurationMin(activeRoute.totalDurationSec)} total
                </span>
                <span className="tabular-nums text-[var(--color-ink-muted)]">
                  {formatDistance(activeRoute.totalDistanceM, unitSystem)} ·{' '}
                  {formatElevation(activeRoute.verticalDropM, unitSystem)} drop
                </span>
              </div>

              {activeRoute.reroutedAroundClosed && activeRoute.reroutedAroundClosed.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-ink-primary)]">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-ops-caution)]" />
                  <span>
                    Rerouted around closed or wind-hold segments:{' '}
                    {activeRoute.reroutedAroundClosed.join(', ')}
                  </span>
                </div>
              )}

              <ol className="space-y-1.5">
                {activeRoute.steps.map((step, idx) => {
                  const selected = idx === activeStepIndex;
                  const waitEst = waitEstimates[step.edgeId];
                  const dotClass =
                    step.kind === 'piste'
                      ? getPisteDotClass(step.difficulty)
                      : 'bg-[var(--color-piste-blue)]';
                  return (
                    <li key={`${step.edgeId}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => onSelectStep(idx)}
                        className={`flex min-h-[52px] w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 ${
                          selected
                            ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                            : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:opacity-90'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
                          <div className="min-w-0 flex-1">
                            <div className="break-words text-sm font-semibold leading-snug">
                              {step.instruction}
                            </div>
                            <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs opacity-80">
                              <span>
                                {step.fromName} to {step.toName}
                              </span>
                              <span>·</span>
                              <span>{formatDistance(step.distanceM, unitSystem)}</span>
                              {step.pisteMarkerRange && (
                                <>
                                  <span>·</span>
                                  <span>{step.pisteMarkerRange}</span>
                                </>
                              )}
                            </div>
                            {step.nextHint && (
                              <div className="mt-0.5 text-xs font-medium opacity-85">
                                {formatNextHint(step.nextHint)}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="tabular-nums text-xs font-semibold">
                            {formatDurationMin(step.durationSec)}
                          </span>
                          {step.kind === 'lift' && waitEst && (
                            <span className="tabular-nums inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink-primary)]">
                              <span className={`h-1.5 w-1.5 rounded-full ${getWaitDotClass(waitEst.badge)}`} />
                              {waitEst.badge}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
