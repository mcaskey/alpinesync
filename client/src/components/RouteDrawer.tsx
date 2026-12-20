import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Compass,
  Crosshair,
  Download,
  GitMerge,
  LocateFixed,
  Navigation,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import type {
  GroupMember,
  PisteDifficulty,
  RoutePreferences,
} from '@alpinesync/core';
import { downloadRouteGpxFile } from '../lib/gpxExport';
import {
  formatDurationMin,
  getPisteDotClass,
} from '../lib/pisteStyles';
import { formatDistance, formatElevation, type UnitSystem } from '../lib/units';
import type {
  LiveOsmInterceptResult,
  LiveOsmRouteResult,
  OsmTopologyGraph,
  RoutePreset,
} from '../map/liveOsmRouter';
import { RouteElevationProfile } from './RouteElevationProfile';

export interface RoutePointSelection {
  label: string;
  lngLat: [number, number];
  elevationM?: number;
}

interface RouteDrawerProps {
  open: boolean;
  osmGraph: OsmTopologyGraph;
  unitSystem: UnitSystem;
  members: GroupMember[];
  originPoint: RoutePointSelection | null;
  viaPoint?: RoutePointSelection | null;
  destinationPoint: RoutePointSelection | null;
  pickMode: 'origin' | 'via' | 'destination' | 'meetup' | null;
  preferences: RoutePreferences & { groomedOnly?: boolean; patrolledOnly?: boolean };
  interceptMode: boolean;
  selectedFriendId: string;
  activeRoute: LiveOsmRouteResult | null;
  interceptResult: LiveOsmInterceptResult | null;
  activeStepIndex: number;
  routeError: string | null;
  mountainCenter?: [number, number];
  preset?: RoutePreset;
  onChangePreset?: (preset: RoutePreset) => void;
  onRequestMyGpsOrigin?: () => void;
  onShareRouteToSquad?: (route: LiveOsmRouteResult) => void;
  onClose: () => void;
  onSetPickMode: (mode: 'origin' | 'via' | 'destination' | 'meetup' | null) => void;
  onChangeOriginPoint: (pt: RoutePointSelection) => void;
  onChangeViaPoint?: (pt: RoutePointSelection | null) => void;
  onChangeDestinationPoint: (pt: RoutePointSelection) => void;
  onSwapEndpoints?: () => void;
  onChangePreferences: (
    prefs: RoutePreferences & { groomedOnly?: boolean; patrolledOnly?: boolean },
  ) => void;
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

const ROUTE_PRESET_OPTIONS: Array<{ value: RoutePreset; label: string }> = [
  { value: 'fastest', label: 'Fastest' },
  { value: 'cruiser', label: 'Cruiser' },
  { value: 'steepest', label: 'Steepest' },
];

export function RouteDrawer({
  open,
  osmGraph,
  unitSystem,
  members,
  originPoint,
  viaPoint = null,
  destinationPoint,
  pickMode,
  preferences,
  interceptMode,
  selectedFriendId,
  activeRoute,
  interceptResult,
  activeStepIndex,
  routeError,
  mountainCenter,
  preset = 'fastest',
  onChangePreset,
  onRequestMyGpsOrigin,
  onShareRouteToSquad,
  onClose,
  onSetPickMode,
  onChangeOriginPoint,
  onChangeViaPoint,
  onChangeDestinationPoint,
  onSwapEndpoints,
  onChangePreferences,
  onToggleInterceptMode,
  onSelectFriend,
  onCalculate,
  onSelectStep,
}: RouteDrawerProps) {
  const [showOriginSelect, setShowOriginSelect] = useState(false);
  const [showViaSelect, setShowViaSelect] = useState(false);
  const [showViaSlot, setShowViaSlot] = useState(false);
  const [originQuery, setOriginQuery] = useState('');
  const [viaQuery, setViaQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');

  // Build selectable named locations from loaded OpenSkiMap runs/lifts in viewport,
  // sorted by proximity to the active mountain center so local runs/lifts appear first.
  const namedLocations = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ id: string; label: string; lngLat: [number, number]; elevationM: number }> = [];
    for (const edge of osmGraph.edges) {
      if (
        !edge.name ||
        edge.name === 'Unnamed' ||
        /\b(stillgelegt|abandoned|disused|dismantled|closed permanently)\b/i.test(edge.name) ||
        seen.has(edge.name)
      ) {
        continue;
      }
      const start = edge.coordinates[0];
      if (!start) continue;
      seen.add(edge.name);
      const fromNode = osmGraph.nodeMap.get(edge.fromNodeId);
      items.push({
        id: edge.id,
        label: `${edge.name} (${edge.kind === 'lift' ? 'Lift' : 'Run'})`,
        lngLat: start,
        elevationM: fromNode?.elevationM ?? 2000,
      });
    }
    if (items.length === 0) return items;

    let centerLng: number;
    let centerLat: number;
    if (mountainCenter && Number.isFinite(mountainCenter[0]) && Number.isFinite(mountainCenter[1])) {
      [centerLng, centerLat] = mountainCenter;
    } else {
      const sortedLngs = items.map((i) => i.lngLat[0]).sort((a, b) => a - b);
      const sortedLats = items.map((i) => i.lngLat[1]).sort((a, b) => a - b);
      const mid = Math.floor(items.length / 2);
      centerLng = sortedLngs[mid];
      centerLat = sortedLats[mid];
    }

    return items.sort((a, b) => {
      const distA = (a.lngLat[0] - centerLng) ** 2 + (a.lngLat[1] - centerLat) ** 2;
      const distB = (b.lngLat[0] - centerLng) ** 2 + (b.lngLat[1] - centerLat) ** 2;
      return distA - distB || a.label.localeCompare(b.label);
    });
  }, [osmGraph, mountainCenter]);

  const filteredOriginLocations = useMemo(() => {
    const q = originQuery.trim().toLowerCase();
    const matched = q
      ? namedLocations.filter((loc) => loc.label.toLowerCase().includes(q))
      : namedLocations;
    return matched.slice(0, 200);
  }, [namedLocations, originQuery]);

  const filteredViaLocations = useMemo(() => {
    const q = viaQuery.trim().toLowerCase();
    const matched = q
      ? namedLocations.filter((loc) => loc.label.toLowerCase().includes(q))
      : namedLocations;
    return matched.slice(0, 200);
  }, [namedLocations, viaQuery]);

  const filteredDestLocations = useMemo(() => {
    const q = destQuery.trim().toLowerCase();
    const matched = q
      ? namedLocations.filter((loc) => loc.label.toLowerCase().includes(q))
      : namedLocations;
    return matched.slice(0, 200);
  }, [namedLocations, destQuery]);

  if (!open) return null;

  const liveMembers = members.filter((m) => Number.isFinite(m.lng) && Number.isFinite(m.lat));

  return (
    <aside
      aria-label="Live OpenSkiMap route planner"
      className="alpine-contain-panel pointer-events-auto fixed inset-x-2 bottom-[4.55rem] z-30 mx-auto max-h-[46vh] max-w-lg overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3.5 shadow-xl backdrop-blur-md lg:inset-x-auto lg:bottom-[4.75rem] lg:left-4 lg:top-[4.5rem] lg:mx-0 lg:max-h-none lg:w-[372px]"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-[var(--color-ink-muted)]" />
          <div>
            <h2 className="font-[var(--font-display)] text-2xl font-bold leading-none text-[var(--color-ink-primary)]">
              Route Planner
            </h2>
            <p className="tabular-nums mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
              {osmGraph.edges.length} live OpenSkiMap segments loaded
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close route planner"
          className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Mode Switch: Point-to-Point vs Intercept Squad Friend */}
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1">
        <button
          type="button"
          onClick={() => onToggleInterceptMode(false)}
          className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
            !interceptMode
              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
              : 'text-[var(--color-ink-muted)]'
          }`}
        >
          Point to Point
        </button>
        <button
          type="button"
          onClick={() => onToggleInterceptMode(true)}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
            interceptMode
              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
              : 'text-[var(--color-ink-muted)]'
          }`}
        >
          <GitMerge className="h-3.5 w-3.5" />
          <span>Intercept Friend</span>
        </button>
      </div>

      {/* Origin Picker */}
      <div className="space-y-2">
        <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">Start</div>
              <div className="truncate text-xs font-bold text-[var(--color-ink-primary)]">
                {originPoint?.label ?? 'Tap Pick on Map or choose lift/run'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onRequestMyGpsOrigin && (
                <button
                  type="button"
                  onClick={onRequestMyGpsOrigin}
                  title="Use my current GPS location"
                  className="min-h-[38px] rounded-lg bg-[var(--color-bg-elevated)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
                >
                  <span className="flex items-center gap-1">
                    <LocateFixed className="h-3.5 w-3.5" />
                    <span>My GPS</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSetPickMode(pickMode === 'origin' ? null : 'origin')}
                className={`min-h-[38px] rounded-lg px-2.5 text-xs font-semibold ${
                  pickMode === 'origin'
                    ? 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
                    : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                }`}
              >
                <span className="flex items-center gap-1">
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>{pickMode === 'origin' ? 'Tap Map...' : 'Pick Start'}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowOriginSelect((v) => !v)}
                className="min-h-[38px] rounded-lg bg-[var(--color-bg-elevated)] px-2 text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                List
              </button>
            </div>
          </div>

          {showOriginSelect && namedLocations.length > 0 && (
            <div className="mt-2 space-y-1.5">
              <input
                type="search"
                value={originQuery}
                onChange={(e) => setOriginQuery(e.target.value)}
                placeholder="Filter runs and lifts..."
                aria-label="Filter start lifts or runs"
                className="min-h-[38px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-xs"
              />
              <select
                value=""
                onChange={(e) => {
                  const found = namedLocations.find((l) => l.id === e.target.value);
                  if (found) {
                    onChangeOriginPoint({
                      label: found.label,
                      lngLat: found.lngLat,
                      elevationM: found.elevationM,
                    });
                    setShowOriginSelect(false);
                    setOriginQuery('');
                  }
                }}
                aria-label="Choose start lift or run"
                className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
              >
                <option value="">
                  {filteredOriginLocations.length > 0
                    ? `Choose viewport lift or run (${filteredOriginLocations.length})...`
                    : 'No matching lifts or runs'}
                </option>
                {filteredOriginLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {!interceptMode ? (
          <>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Swap start and destination"
                disabled={!onSwapEndpoints && (!originPoint || !destinationPoint)}
                onClick={() => {
                  if (onSwapEndpoints) {
                    onSwapEndpoints();
                  } else if (originPoint && destinationPoint) {
                    onChangeOriginPoint(destinationPoint);
                    onChangeDestinationPoint(originPoint);
                  }
                }}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] transition-colors duration-150 disabled:opacity-45"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>Swap</span>
              </button>
              {!viaPoint && !showViaSlot && pickMode !== 'via' && (
                <button
                  type="button"
                  aria-label="Add via stop"
                  onClick={() => {
                    setShowViaSlot(true);
                    onSetPickMode('via');
                  }}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] transition-colors duration-150"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ Add Stop</span>
                </button>
              )}
            </div>

            {(viaPoint || showViaSlot || pickMode === 'via') && (
              <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">
                      Via Stop
                    </div>
                    <div className="truncate text-xs font-bold text-[var(--color-ink-primary)]">
                      {viaPoint?.label ?? 'Tap Pick on Map or choose lift/run'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSetPickMode(pickMode === 'via' ? null : 'via')}
                      className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold transition-colors duration-150 ${
                        pickMode === 'via'
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                      }`}
                    >
                      <span className="flex items-center gap-1">
                        <Crosshair className="h-3.5 w-3.5" />
                        <span>{pickMode === 'via' ? 'Tap Map...' : 'Pick Via'}</span>
                      </span>
                    </button>
                    {namedLocations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowViaSelect((v) => !v)}
                        className="min-h-[44px] rounded-lg bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                      >
                        List
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Remove via stop"
                      onClick={() => {
                        onChangeViaPoint?.(null);
                        setShowViaSlot(false);
                        setShowViaSelect(false);
                        setViaQuery('');
                        if (pickMode === 'via') onSetPickMode(null);
                      }}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {showViaSelect && namedLocations.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <input
                      type="search"
                      value={viaQuery}
                      onChange={(e) => setViaQuery(e.target.value)}
                      placeholder="Filter runs and lifts..."
                      aria-label="Filter via stop lifts or runs"
                      className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-xs"
                    />
                    <select
                      value=""
                      onChange={(e) => {
                        const found = namedLocations.find((l) => l.id === e.target.value);
                        if (found) {
                          onChangeViaPoint?.({
                            label: found.label,
                            lngLat: found.lngLat,
                            elevationM: found.elevationM,
                          });
                          setShowViaSelect(false);
                          setViaQuery('');
                        }
                      }}
                      aria-label="Choose via stop lift or run"
                      className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
                    >
                      <option value="">
                        {filteredViaLocations.length > 0
                          ? `Choose viewport lift or run (${filteredViaLocations.length})...`
                          : 'No matching lifts or runs'}
                      </option>
                      {filteredViaLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">
                  Destination
                </div>
                <div className="truncate text-xs font-bold text-[var(--color-ink-primary)]">
                  {destinationPoint?.label ?? 'Tap Pick on Map or choose lift/run'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSetPickMode(pickMode === 'destination' ? null : 'destination')}
                className={`min-h-[38px] shrink-0 rounded-lg px-2.5 text-xs font-semibold ${
                  pickMode === 'destination'
                    ? 'bg-[var(--color-action-primary-bg)] text-[var(--color-action-primary-fg)]'
                    : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                }`}
              >
                <span className="flex items-center gap-1">
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>{pickMode === 'destination' ? 'Tap Map...' : 'Pick Dest'}</span>
                </span>
              </button>
            </div>

            {namedLocations.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <input
                  type="search"
                  value={destQuery}
                  onChange={(e) => setDestQuery(e.target.value)}
                  placeholder="Filter runs and lifts..."
                  aria-label="Filter destination lifts or runs"
                  className="min-h-[38px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-xs"
                />
                <select
                  value=""
                  onChange={(e) => {
                    const found = namedLocations.find((l) => l.id === e.target.value);
                    if (found) {
                      onChangeDestinationPoint({
                        label: found.label,
                        lngLat: found.lngLat,
                        elevationM: found.elevationM,
                      });
                      setDestQuery('');
                    }
                  }}
                  aria-label="Choose destination lift or run"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
                >
                  <option value="">
                    {filteredDestLocations.length > 0
                      ? `Choose viewport lift or run (${filteredDestLocations.length})...`
                      : 'No matching lifts or runs'}
                  </option>
                  {filteredDestLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          </>
        ) : (
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
            <label
              htmlFor="intercept-friend-select"
              className="mb-1 block text-[11px] font-semibold text-[var(--color-ink-muted)]"
            >
              Squad Friend to Intercept
            </label>
            {liveMembers.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-muted)]">
                No squad riders are currently sharing live GPS coordinates.
              </p>
            ) : (
              <select
                id="intercept-friend-select"
                value={selectedFriendId}
                onChange={(e) => onSelectFriend(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
              >
                {liveMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({formatElevation(m.elevationM, unitSystem)})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {/* Filters & Route Preset */}
      <div className="mt-3 space-y-2">
        <div
          role="group"
          aria-label="Route style preset"
          className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1"
        >
          {ROUTE_PRESET_OPTIONS.map((opt) => {
            const active = preset === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangePreset?.(opt.value)}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                    : 'text-[var(--color-ink-muted)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="max-skill-select"
            className="text-xs font-semibold text-[var(--color-ink-muted)]"
          >
            Max Difficulty
          </label>
          <select
            id="max-skill-select"
            value={preferences.maxDifficulty ?? ''}
            onChange={(e) =>
              onChangePreferences({
                ...preferences,
                maxDifficulty: (e.target.value || undefined) as PisteDifficulty | undefined,
              })
            }
            className="min-h-[40px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-xs"
          >
            {MAX_SKILL_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { key: 'groomedOnly', label: 'Groomed' },
              { key: 'patrolledOnly', label: 'Patrolled' },
              { key: 'avoidDragLifts', label: 'No T-Bars' },
            ] as const
          ).map((toggle) => {
            const active = Boolean(preferences[toggle.key]);
            return (
              <button
                key={toggle.key}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChangePreferences({
                    ...preferences,
                    [toggle.key]: !active,
                  })
                }
                className={`min-h-[40px] rounded-xl px-2 text-xs font-semibold transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                    : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)]'
                }`}
              >
                {toggle.label}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={onCalculate}
        className="touch-target mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-sm font-semibold text-[var(--color-action-primary-fg)] transition-opacity duration-150 hover:opacity-90"
      >
        <Navigation className="h-4 w-4" />
        <span>{interceptMode ? 'Compute Intercept Route' : 'Calculate Live Route'}</span>
      </button>

      {routeError && (
        <p className="mt-2 rounded-xl bg-[var(--color-bg-surface)] p-2.5 text-xs text-[#B91C1C]">
          {routeError}
        </p>
      )}

      {/* Intercept Summary */}
      {interceptMode && interceptResult && (
        <div className="mt-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5 text-xs">
          <div className="font-bold text-[var(--color-ink-primary)]">
            Rendezvous: {interceptResult.rendezvousName}
          </div>
          <div className="tabular-nums mt-0.5 text-[var(--color-ink-muted)]">
            You {interceptResult.selfEtaMin}m · Friend {interceptResult.friendEtaMin}m
          </div>
        </div>
      )}

      {/* Route Result & Steps */}
      {activeRoute && (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2 text-center">
            <div>
              <div className="text-[10px] text-[var(--color-ink-muted)]">Est. Time</div>
              <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                {formatDurationMin(activeRoute.totalDurationSec)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--color-ink-muted)]">Distance</div>
              <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                {formatDistance(activeRoute.totalDistanceM, unitSystem)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--color-ink-muted)]">Vertical</div>
              <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                {formatElevation(activeRoute.verticalDropM, unitSystem)}
              </div>
            </div>
          </div>

          <RouteElevationProfile
            samples={activeRoute.elevationProfile}
            totalVerticalDropM={activeRoute.totalVerticalDropM}
            totalVerticalClimbM={activeRoute.totalVerticalClimbM}
            maxSlopeDeg={activeRoute.maxSlopeDeg}
            activeStepIndex={activeStepIndex}
            unitSystem={unitSystem}
            onSelectStep={onSelectStep}
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                const routeName = `${originPoint?.label ?? 'Start'} to ${
                  destinationPoint?.label ?? 'Destination'
                }`;
                downloadRouteGpxFile(routeName, activeRoute.coordinates);
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .GPX</span>
            </button>
            <button
              type="button"
              disabled={!onShareRouteToSquad}
              onClick={() => onShareRouteToSquad?.(activeRoute)}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] disabled:opacity-50"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share to Squad</span>
            </button>
          </div>

          <div className="space-y-1">
            {activeRoute.steps.map((step, idx) => {
              const active = idx === activeStepIndex;
              return (
                <button
                  key={`${step.edgeId}-${idx}`}
                  type="button"
                  onClick={() => onSelectStep(idx)}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors duration-150 ${
                    active
                      ? 'border-[var(--color-ink-primary)] bg-[var(--color-bg-surface)]'
                      : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        step.kind === 'piste'
                          ? getPisteDotClass(step.difficulty)
                          : 'bg-[var(--color-piste-blue)]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                        {step.name}
                      </div>
                      <div className="truncate text-[11px] text-[var(--color-ink-muted)]">
                        {step.fromName} <ArrowRight className="inline h-3 w-3" /> {step.toName}
                      </div>
                    </div>
                  </div>
                  <span className="tabular-nums ml-2 shrink-0 font-semibold text-[var(--color-ink-muted)]">
                    {formatDurationMin(step.durationSec)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
