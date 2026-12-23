import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Layers,
  LocateFixed,
  LogIn,
  MapPin,
  RotateCcw,
  Search,
  ShieldAlert,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import type { AlpineProfile } from '../lib/authService';
import type { TrailDifficultyFilter } from '../lib/alpineEnhancements';
import { RELEASE_VERSION } from '../lib/api';
import { computeSolarPosition } from '../map/solarPosition';
import {
  COMPASS_MODE_META,
  COMPASS_MODE_ORDER,
  type CompassMode,
} from '../lib/compassService';
import {
  WORLD_SKI_DESTINATIONS,
  findNearestWorldDestination,
  searchGlobalMountains,
  type GlobalMountainSearchResult,
  type WorldSkiDestination,
} from '../lib/openSkiMapService';
import { formatElevation, type UnitSystem } from '../lib/units';

export type BasemapMode = 'topo' | 'satellite' | 'night';

export interface ActiveMountainInfo {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode?: string;
  center: [number, number];
  baseElevationM: number;
  summitElevationM: number;
  timezone?: string;
  websites?: string[];
}

export interface TopBarProps {
  activeMountain: ActiveMountainInfo;
  basemapMode: BasemapMode;
  is3D: boolean;
  showSlopeAngle: boolean;
  unitSystem: UnitSystem;
  compassMode?: CompassMode;
  showSquadAutoRoutes?: boolean;
  showSquadHeatmap?: boolean;
  showPowderRuns?: boolean;
  showAttractions?: boolean;
  trailDifficultyFilter?: TrailDifficultyFilter;
  sunHourLocal?: number | null;
  profile: AlpineProfile | null;
  emergencyActive?: boolean;
  localFeatures?: Array<{
    id: string;
    name: string;
    kind: 'run' | 'lift' | 'peak' | 'spot' | 'attraction';
    subtitle?: string;
    difficulty?: string;
    lngLat: [number, number];
    elevationM?: number;
  }>;
  onSelectLocalFeature?: (feat: NonNullable<TopBarProps['localFeatures']>[number]) => void;
  onSelectDestination: (dest: WorldSkiDestination) => void;
  onSelectGlobalResult: (result: GlobalMountainSearchResult) => void;
  onChangeBasemapMode: (mode: BasemapMode) => void;
  onToggle3D: () => void;
  onToggleSlopeAngle: () => void;
  onToggleUnitSystem: () => void;
  onChangeCompassMode?: (mode: CompassMode) => void;
  onToggleSquadAutoRoutes?: () => void;
  onToggleSquadHeatmap?: () => void;
  onTogglePowderRuns?: () => void;
  onToggleAttractions?: () => void;
  onChangeTrailDifficultyFilter?: (filter: TrailDifficultyFilter) => void;
  onChangeSunHour?: (hour: number | null) => void;
  onOpenDownloads?: () => void;
  onOpenSos: () => void;
  onOpenAuth: () => void;
  onOpenAccount: () => void;
  searchOpenExternal?: number;
}

type LocalCategoryFilter = 'all' | 'lift' | 'run' | 'peak';

const LOCAL_CATEGORY_TABS: Array<{ id: LocalCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'lift', label: 'Lifts' },
  { id: 'run', label: 'Runs' },
  { id: 'peak', label: 'Peaks' },
];

function getLocalFeatureDotClass(
  kind: 'run' | 'lift' | 'peak' | 'spot' | 'attraction',
  difficulty?: string,
): string {
  if (kind === 'lift') return 'bg-[#334155]';
  if (kind === 'attraction') return 'bg-[#D97706]';
  if (kind === 'peak' || kind === 'spot') return 'bg-[var(--color-ink-muted)]';
  switch (difficulty?.toLowerCase()) {
    case 'novice':
    case 'green':
      return 'bg-[var(--color-piste-green)]';
    case 'easy':
    case 'blue':
      return 'bg-[var(--color-piste-blue)]';
    case 'intermediate':
    case 'red':
      return 'bg-[var(--color-piste-red)]';
    case 'advanced':
    case 'expert':
    case 'extreme':
    case 'black':
    case 'double_black':
      return 'bg-[var(--color-piste-black)]';
    case 'freeride':
    case 'yellow':
      return 'bg-[var(--color-piste-yellow)]';
    default:
      return 'bg-[var(--color-piste-blue)]';
  }
}

type ContinentTab =
  | 'All'
  | 'Europe'
  | 'North America'
  | 'Japan'
  | 'South America'
  | 'Oceania';

const CONTINENT_TABS: ContinentTab[] = [
  'All',
  'Europe',
  'North America',
  'Japan',
  'South America',
  'Oceania',
];

export const TopBar = memo(function TopBar({
  activeMountain,
  basemapMode,
  is3D,
  showSlopeAngle,
  unitSystem,
  compassMode,
  showSquadAutoRoutes = false,
  showSquadHeatmap = false,
  showPowderRuns = false,
  showAttractions = false,
  trailDifficultyFilter = 'all',
  sunHourLocal = null,
  profile,
  emergencyActive = false,
  localFeatures,
  onSelectLocalFeature,
  onSelectDestination,
  onSelectGlobalResult,
  onChangeBasemapMode,
  onToggle3D,
  onToggleSlopeAngle,
  onToggleUnitSystem,
  onChangeCompassMode,
  onToggleSquadAutoRoutes,
  onToggleSquadHeatmap,
  onTogglePowderRuns,
  onToggleAttractions,
  onChangeTrailDifficultyFilter,
  onChangeSunHour,
  onOpenDownloads,
  onOpenSos,
  onOpenAuth,
  onOpenAccount,
  searchOpenExternal,
}: TopBarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [continentTab, setContinentTab] = useState<ContinentTab>('All');
  const [localCategory, setLocalCategory] = useState<LocalCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [globalResults, setGlobalResults] = useState<GlobalMountainSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const el = headerRef.current;
    if (!el) return;

    const updateTopClearance = () => {
      const bar = el.firstElementChild as HTMLElement | null;
      const h = (bar ?? el).getBoundingClientRect().bottom;
      if (h > 0) {
        document.documentElement.style.setProperty('--hud-top-clearance', `${Math.ceil(h + 8)}px`);
      }
    };

    updateTopClearance();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateTopClearance) : null;
    ro?.observe(el);
    window.visualViewport?.addEventListener('resize', updateTopClearance);

    return () => {
      ro?.disconnect();
      window.visualViewport?.removeEventListener('resize', updateTopClearance);
    };
  }, []);

  useEffect(() => {
    if (searchOpenExternal && searchOpenExternal > 0) {
      setSearchOpen(true);
      setLayersOpen(false);
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
    }
  }, [searchOpenExternal]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setGlobalResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchGlobalMountains(trimmed)
        .then((res) => {
          if (!cancelled) setGlobalResults(res);
        })
        .catch(() => {
          if (!cancelled) setGlobalResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const filteredLocalFeatures = useMemo(() => {
    if (!localFeatures || localFeatures.length === 0) return [];
    const q = query.trim().toLowerCase();
    const matched: NonNullable<TopBarProps['localFeatures']> = [];
    for (let i = 0; i < localFeatures.length; i += 1) {
      const feat = localFeatures[i];
      if (localCategory !== 'all' && feat.kind !== localCategory) continue;
      if (
        q &&
        !feat.name.toLowerCase().includes(q) &&
        !(feat.subtitle && feat.subtitle.toLowerCase().includes(q))
      ) {
        continue;
      }
      matched.push(feat);
      if (matched.length >= 24) break;
    }
    return matched;
  }, [localFeatures, localCategory, query]);

  const filteredDestinations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WORLD_SKI_DESTINATIONS.filter((d) => {
      if (continentTab === 'Japan') {
        if (d.countryCode !== 'JP' && d.continent !== 'Asia') return false;
      } else if (continentTab !== 'All' && d.continent !== continentTab) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.region.toLowerCase().includes(q) ||
        d.country.toLowerCase().includes(q)
      );
    });
  }, [continentTab, query]);

  const handleNearMe = () => {
    if (!navigator.geolocation) {
      setGeoError('GPS unavailable in this browser.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nearest = findNearestWorldDestination(
          pos.coords.latitude,
          pos.coords.longitude,
        );
        onSelectDestination(nearest.destination);
        setLocating(false);
        setSearchOpen(false);
      },
      () => {
        setGeoError('Location permission denied or unavailable.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const initials = useMemo(() => {
    if (!profile) return '';
    return profile.display_name
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('');
  }, [profile]);

  return (
    <header
      ref={headerRef}
      className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-1.5 px-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] min-[375px]:px-2 md:px-4 md:pt-3"
    >
      <div className="hud-glass pointer-events-auto flex w-full items-center justify-between gap-1 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/92 px-1 py-1 shadow-md md:pointer-events-none md:border-none md:bg-transparent md:p-0 md:shadow-none md:backdrop-blur-none">
        {/* Top-Left Pill: Active Mountain + Global Search Trigger */}
        <div className="hud-glass pointer-events-auto relative flex min-w-0 flex-1 items-center gap-0.5 md:flex-initial md:gap-1 md:rounded-2xl md:border md:border-[var(--color-border-whisper)] md:bg-[var(--color-bg-elevated)]/92 md:p-1 md:shadow-md">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              setLayersOpen(false);
            }}
            aria-label="Search global mountains and ski areas"
            aria-expanded={searchOpen}
            className="hud-press flex min-h-[44px] min-w-0 flex-1 items-center gap-1 rounded-xl px-1.5 text-left hover:bg-[var(--color-bg-surface)] min-[375px]:gap-1.5 min-[375px]:px-2 md:min-h-[46px] md:flex-initial md:px-2.5"
          >
            <MapPin className="hidden h-4 w-4 shrink-0 text-[var(--color-ink-muted)] sm:block" />
            <span
              title={activeMountain.name}
              className="font-display min-w-0 flex-1 truncate whitespace-nowrap text-[13px] font-bold leading-none text-[var(--color-ink-primary)] min-[375px]:text-[16px] md:flex-initial md:text-[18px]"
            >
              {activeMountain.name}
            </span>
            <span className="tabular-nums hidden rounded-md bg-[var(--color-bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink-muted)] lg:inline-block">
              {formatElevation(activeMountain.summitElevationM, unitSystem)}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)]" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              setLayersOpen(false);
            }}
            aria-label="Open global mountain search"
            className={`hud-press hidden sm:flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl md:min-h-[46px] md:min-w-[46px] ${
              searchOpen
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {/* Top-Right Pill: 3D/2D, Layers, SOS, Sign In / Account */}
        <div className="hud-glass pointer-events-auto relative flex shrink-0 items-center gap-0.5 md:gap-1 md:rounded-2xl md:border md:border-[var(--color-border-whisper)] md:bg-[var(--color-bg-elevated)]/92 md:p-1 md:shadow-md">
          <button
            type="button"
            onClick={onToggle3D}
            aria-label={is3D ? 'Switch to 2D flat map' : 'Switch to 3D terrain relief'}
            className={`hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-2 font-[var(--font-mono)] text-xs font-bold md:min-h-[46px] md:min-w-[46px] ${
              is3D
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            {is3D ? '3D' : '2D'}
          </button>

          <button
            type="button"
            onClick={() => {
              setLayersOpen((v) => !v);
              setSearchOpen(false);
            }}
            aria-label="Map layers and units"
            aria-expanded={layersOpen}
            className={`hud-press flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold md:min-h-[46px] md:px-2.5 ${
              layersOpen
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:opacity-90'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span className="hidden lg:inline">Layers</span>
          </button>

          <button
            type="button"
            onClick={onOpenSos}
            aria-label="Emergency SOS"
            className={`hud-press flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-xl border px-1.5 font-[var(--font-display)] text-xs font-bold tracking-wider md:min-h-[46px] md:px-3 ${
              emergencyActive
                ? 'border-[#B91C1C] bg-[#B91C1C] text-white hover:opacity-90'
                : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-canvas)]'
            }`}
          >
            <ShieldAlert
              className={`h-3.5 w-3.5 shrink-0 ${emergencyActive ? 'text-white' : 'text-[#B91C1C]'}`}
            />
            <span className="hidden min-[390px]:inline">SOS</span>
          </button>

          {profile ? (
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label={`Account @${profile.handle}`}
              className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90 md:min-h-[46px] md:px-2.5"
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: profile.avatar_color || '#1D5FA8' }}
              >
                {initials || 'A'}
              </span>
              <span className="hidden max-w-[100px] truncate sm:inline">@{profile.handle}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label="Sign in or create account"
              className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2 text-xs font-semibold text-[var(--color-action-primary-fg)] hover:opacity-90 md:min-h-[46px] md:px-3"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}

          {/* Layers Popover */}
          {layersOpen && (
            <div className="absolute right-0 top-full z-40 mt-2 max-h-[calc(100dvh-var(--hud-top-clearance)-var(--dock-clearance))] w-[min(92vw,300px)] overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                  Basemap &amp; Layers
                </span>
                <button
                  type="button"
                  onClick={() => setLayersOpen(false)}
                  aria-label="Close layers menu"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-surface)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'topo', label: 'Winter Topo' },
                    { id: 'satellite', label: 'Aerial Sat' },
                    { id: 'night', label: 'Storm Night' },
                  ] as const
                ).map((mode) => {
                  const selected = basemapMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onChangeBasemapMode(mode.id)}
                      className={`min-h-[44px] rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                        selected
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 space-y-2 border-t border-[var(--color-border-whisper)] pt-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={showSlopeAngle}
                  data-testid="layers-avalanche-toggle"
                  onClick={onToggleSlopeAngle}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                >
                  <span>Avalanche Slope (30–45°+)</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      showSlopeAngle
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]'
                    }`}
                  >
                    {showSlopeAngle ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleUnitSystem}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                >
                  <span>Elevation &amp; Speed Units</span>
                  <span className="rounded-md bg-[var(--color-bg-elevated)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-ink-primary)]">
                    {unitSystem === 'metric' ? 'Metric (m, km/h)' : 'Imperial (ft, mph)'}
                  </span>
                </button>

                {onToggleSquadAutoRoutes && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showSquadAutoRoutes}
                    data-testid="layers-squad-routes-toggle"
                    onClick={onToggleSquadAutoRoutes}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <span>Auto-Route to Squad</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        showSquadAutoRoutes
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {showSquadAutoRoutes ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                {onToggleSquadHeatmap && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showSquadHeatmap}
                    data-testid="layers-squad-heatmap-toggle"
                    onClick={onToggleSquadHeatmap}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <span>Squad Track Heatmap</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        showSquadHeatmap
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {showSquadHeatmap ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                {onTogglePowderRuns && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showPowderRuns}
                    data-testid="layers-powder-runs-toggle"
                    onClick={onTogglePowderRuns}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <span>Potential Powder Runs</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        showPowderRuns
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {showPowderRuns ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                {onToggleAttractions && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showAttractions}
                    data-testid="layers-attractions-toggle"
                    onClick={onToggleAttractions}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-left text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <span>Kickers &amp; Attractions</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        showAttractions
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {showAttractions ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                {compassMode && onChangeCompassMode && (
                  <div className="border-t border-[var(--color-border-whisper)] pt-2.5">
                    <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                      Compass Mode
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {COMPASS_MODE_ORDER.map((mode) => {
                        const selected = compassMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onChangeCompassMode(mode)}
                            aria-pressed={selected}
                            className={`min-h-[44px] rounded-xl px-1.5 text-[11px] font-semibold transition-colors duration-150 ${
                              selected
                                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                            }`}
                          >
                            {COMPASS_MODE_META[mode].shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onChangeTrailDifficultyFilter && (
                  <div className="border-t border-[var(--color-border-whisper)] pt-2.5">
                    <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                      Trail Difficulty
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'easy', label: 'Easy' },
                          { id: 'intermediate', label: 'Red' },
                          { id: 'advanced', label: 'Black+' },
                        ] as const
                      ).map((opt) => {
                        const selected = trailDifficultyFilter === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`layers-difficulty-${opt.id}`}
                            aria-pressed={selected}
                            onClick={() => onChangeTrailDifficultyFilter(opt.id)}
                            className={`min-h-[40px] rounded-xl px-1.5 text-[11px] font-semibold transition-colors duration-150 ${
                              selected
                                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onChangeSunHour && (
                  <div className="border-t border-[var(--color-border-whisper)] pt-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                        <Sun className="h-3.5 w-3.5" />
                        <span>Sun &amp; Shade</span>
                      </span>
                      <span className="tabular-nums text-[11px] font-semibold text-[var(--color-ink-primary)]">
                        {typeof sunHourLocal === 'number'
                          ? `${String(Math.floor(sunHourLocal)).padStart(2, '0')}:${String(Math.round((sunHourLocal % 1) * 60)).padStart(2, '0')}`
                          : 'Live Relief'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="7"
                      max="17"
                      step="0.25"
                      value={typeof sunHourLocal === 'number' ? sunHourLocal : 12}
                      aria-label="Sun hour local time"
                      onChange={(e) => onChangeSunHour(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-[var(--color-control-selected-bg)]"
                    />
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                        {typeof sunHourLocal === 'number'
                          ? computeSolarPosition(
                              activeMountain.center[1],
                              activeMountain.center[0],
                              sunHourLocal,
                            ).summaryLabel
                          : 'NW Alpine 315°'}
                      </span>
                      <button
                        type="button"
                        disabled={typeof sunHourLocal !== 'number'}
                        onClick={() => onChangeSunHour(null)}
                        className="flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--color-border-whisper)] px-2 text-[11px] font-semibold text-[var(--color-ink-primary)] disabled:opacity-45"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                )}

                {onOpenDownloads && (
                  <div className="border-t border-[var(--color-border-whisper)] pt-2.5">
                    <button
                      type="button"
                      data-testid="layers-get-apps-btn"
                      onClick={() => {
                        setLayersOpen(false);
                        onOpenDownloads();
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90"
                    >
                      <span className="flex items-center gap-2">
                        <Smartphone className="h-4 w-4 text-[var(--color-ink-muted)]" />
                        <span>Get Android &amp; iOS Apps</span>
                      </span>
                      <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                        v{RELEASE_VERSION}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Global Search & 6-Continent Destination Popover */}
      {searchOpen && (
        <div className="hud-glass pointer-events-auto max-h-[calc(100dvh-var(--hud-top-clearance)-var(--dock-clearance))] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-3 shadow-xl">
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2">
              <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
              <input
                ref={searchInputRef}
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any ski area, peak, or town..."
                aria-label="Search any ski area, peak, or town"
                className="w-full bg-transparent text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] focus:outline-none sm:text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-elevated)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNearMe}
              disabled={locating}
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90 disabled:opacity-60"
            >
              <LocateFixed className="h-4 w-4" />
              <span>{locating ? 'GPS...' : 'Near Me'}</span>
            </button>
          </div>

          {geoError && (
            <p className="mt-2 text-xs text-[#B91C1C]">{geoError}</p>
          )}

          {/* 6-Continent Quick Tabs */}
          <div className="mt-2.5 flex gap-1 overflow-x-auto pb-1">
            {CONTINENT_TABS.map((tab) => {
              const selected = continentTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setContinentTab(tab)}
                  className={`min-h-[36px] shrink-0 rounded-lg px-2.5 text-xs font-semibold transition-colors duration-150 ${
                    selected
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
            {localFeatures && localFeatures.length > 0 && (
              <div className="mb-2">
                <div className="flex items-center justify-between gap-2 px-2 py-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                    On This Mountain
                  </span>
                  <div className="flex items-center gap-1">
                    {LOCAL_CATEGORY_TABS.map((tab) => {
                      const selected = localCategory === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setLocalCategory(tab.id)}
                          aria-pressed={selected}
                          className={`hud-press min-h-[28px] rounded-md px-2 text-[11px] font-semibold ${
                            selected
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredLocalFeatures.length > 0 ? (
                  filteredLocalFeatures.map((feat) => (
                    <button
                      key={feat.id}
                      type="button"
                      onClick={() => {
                        onSelectLocalFeature?.(feat);
                        setSearchOpen(false);
                        setQuery('');
                      }}
                      className="hud-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-sm hover:bg-[var(--color-bg-surface)]"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${getLocalFeatureDotClass(feat.kind, feat.difficulty)}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-[var(--color-ink-primary)]">
                              {feat.name}
                            </span>
                            {feat.kind === 'attraction' && (
                              <span className="shrink-0 rounded-md bg-[var(--color-bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
                                Spot
                              </span>
                            )}
                          </div>
                          {feat.subtitle && (
                            <div className="truncate text-xs text-[var(--color-ink-muted)]">
                              {feat.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {feat.elevationM !== undefined && (
                        <span className="tabular-nums ml-2 shrink-0 text-xs font-semibold text-[var(--color-ink-muted)]">
                          {formatElevation(feat.elevationM, unitSystem)}
                        </span>
                      )}
                    </button>
                  ))
                ) : (
                  <div className="px-3 py-2 text-xs text-[var(--color-ink-muted)]">
                    No matching runs, lifts, or peaks on {activeMountain.name}.
                  </div>
                )}
              </div>
            )}

            {query.trim().length >= 2 && (
              <div className="mb-2">
                <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
                  {searching ? 'Searching Earth...' : 'Global Ski Areas & Peaks'}
                </div>
                {globalResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      onSelectGlobalResult(res);
                      setSearchOpen(false);
                      setQuery('');
                    }}
                    className="flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--color-bg-surface)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                        {res.name}
                      </div>
                      <div className="truncate text-xs text-[var(--color-ink-muted)]">
                        {res.subtitle}
                      </div>
                    </div>
                    {res.maxElevationM !== undefined && (
                      <span className="tabular-nums ml-2 shrink-0 text-xs font-semibold text-[var(--color-ink-muted)]">
                        {formatElevation(res.maxElevationM, unitSystem)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-muted)]">
              World Destinations
            </div>
            {filteredDestinations.map((dest) => {
              const selected = dest.id === activeMountain.id;
              return (
                <button
                  key={dest.id}
                  type="button"
                  onClick={() => {
                    onSelectDestination(dest);
                    setSearchOpen(false);
                    setQuery('');
                  }}
                  className={`flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors duration-150 ${
                    selected
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{dest.name}</div>
                    <div className="truncate text-xs opacity-75">
                      {dest.region}, {dest.country}
                    </div>
                  </div>
                  <span className="tabular-nums ml-2 shrink-0 text-xs opacity-80">
                    {formatElevation(dest.summitElevationM, unitSystem)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
});
