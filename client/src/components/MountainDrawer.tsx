import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudSnow,
  Compass,
  Download,
  ExternalLink,
  Eye,
  Glasses,
  Globe,
  HardDrive,
  Lock,
  MessageSquare,
  MessageSquareOff,
  Mountain,
  Navigation,
  Pause,
  Play,
  Plus,
  Radio,
  ShieldAlert,
  Smartphone,
  Snowflake,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Wind,
} from 'lucide-react';
import {
  classifyActivityState,
  summarizeRunTrack,
  type TrackPoint,
} from '@alpinesync/core';
import { RELEASE_VERSION } from '../lib/api';
import type { AlpineProfile } from '../lib/authService';
import {
  ATTRACTION_CATEGORY_META,
  type AttractionCategory,
  type AttractionVisibility,
  type MountainAttraction,
} from '../lib/communityService';
import type { PowderRunCandidate } from '../lib/powderEngine';
import {
  computeTrackFocusTarget,
  densifyReplayTrack,
  downloadGpxFile,
  parseGpxXml,
} from '../lib/gpxExport';
import {
  clearLazyTileCache,
  getLazyTileCacheStats,
} from '../lib/lazyTileCache';
import type { AlpinePeakInfo, OfflineMountainPackMeta } from '../lib/offlinePackService';
import type { RenderQualityProfile } from '../lib/renderProfile';
import type { RenderEngineTelemetry } from '../lib/frameMonitor';
import { computeSnowLineMetrics } from '../lib/alpineEnhancements';
import type { SheetSize } from '../lib/sheetDetents';
import { ExpandableSheet } from './ExpandableSheet';
import {
  fetchMountainWeatherWithStatus,
  type MountainWeatherReport,
} from '../lib/openMeteoService';
import {
  deleteRun,
  listLiftReports,
  listRuns,
  postLiftReport,
  saveRun,
  subscribeToLiftReports,
  type LiftReportRow,
} from '../lib/socialService';
import {
  formatDistance,
  formatElevation,
  formatSnow,
  formatSpeed,
  formatTemp,
  type UnitSystem,
} from '../lib/units';
import type { OsmTopologyEdge } from '../map/liveOsmRouter';
import { RunProfileSparkline } from './RunProfileSparkline';
import type { ActiveMountainInfo } from './TopBar';

interface RecordedRunItem {
  id: string;
  mountainName: string;
  startedAtMs: number;
  endedAtMs: number;
  verticalM: number;
  distanceM: number;
  topSpeedKmh: number;
  runsCount: number;
  liftsCount: number;
  track: TrackPoint[];
  source: 'cloud' | 'local';
}

const GUEST_RUNS_KEY = 'alpinesync:guest_runs_v1';

function loadGuestRuns(): RecordedRunItem[] {
  try {
    const raw = window.localStorage.getItem(GUEST_RUNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGuestRuns(runs: RecordedRunItem[]): void {
  try {
    window.localStorage.setItem(GUEST_RUNS_KEY, JSON.stringify(runs.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

function haversineM(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface MountainDrawerProps {
  open: boolean;
  activeMountain: ActiveMountainInfo;
  unitSystem: UnitSystem;
  profile: AlpineProfile | null;
  offlineMode: boolean;
  osmEdges: OsmTopologyEdge[];
  viewportPeaks?: AlpinePeakInfo[];
  offlinePacks?: OfflineMountainPackMeta[];
  activeOfflinePackId?: string | null;
  canSaveOfflinePack?: boolean;
  savingOfflinePack?: boolean;
  renderProfile?: RenderQualityProfile;
  engineInfo?: RenderEngineTelemetry | null;
  sheetSize?: SheetSize;
  initialSubTab?: 'weather' | 'peaks' | 'runs' | 'offline';
  autoSafetyArmedCount?: number;
  crashDetectionEnabled?: boolean;
  lastLiftGuardEnabled?: boolean;
  onToggleCrashDetection?: () => void;
  onToggleLastLiftGuard?: () => void;
  onOpenAutoSafety?: () => void;
  onChangeSheetSize?: (next: SheetSize) => void;
  onChangeRenderProfile?: (profile: RenderQualityProfile) => void;
  onClose: () => void;
  onToggleUnits: () => void;
  onToggleOfflineMode: () => void;
  onOpenDownloads: () => void;
  onOpenAuth: () => void;
  onReplayTrackChange?: (track: TrackPoint[] | null, activeIndex: number) => void;
  onWeatherChange?: (weather: MountainWeatherReport | null) => void;
  onSaveOfflinePack?: () => Promise<void> | void;
  onActivateOfflinePack?: (packId: string) => Promise<void> | void;
  onDeleteOfflinePack?: (packId: string) => Promise<void> | void;
  onFocusLocation?: (target: { lng: number; lat: number; zoom?: number }) => void;
  onRouteToPeak?: (peak: AlpinePeakInfo) => void;
  powderRuns?: PowderRunCandidate[];
  showPowderRuns?: boolean;
  onTogglePowderRuns?: () => void;
  onRouteToPowderRun?: (run: PowderRunCandidate) => void;
  attractions?: MountainAttraction[];
  attractionsLoading?: boolean;
  onOpenAddAttraction?: () => void;
  onInspectAttraction?: (attr: MountainAttraction) => void;
  onRouteToAttraction?: (attr: MountainAttraction) => void;
}

export function MountainDrawer({
  open,
  activeMountain,
  unitSystem,
  profile,
  offlineMode,
  osmEdges,
  viewportPeaks = [],
  offlinePacks = [],
  activeOfflinePackId = null,
  canSaveOfflinePack = false,
  savingOfflinePack = false,
  renderProfile = 'auto',
  engineInfo = null,
  sheetSize = 'default',
  initialSubTab = 'weather',
  autoSafetyArmedCount = 5,
  crashDetectionEnabled = true,
  lastLiftGuardEnabled = true,
  onToggleCrashDetection,
  onToggleLastLiftGuard,
  onOpenAutoSafety,
  onChangeSheetSize,
  onChangeRenderProfile,
  onClose,
  onToggleUnits,
  onToggleOfflineMode,
  onOpenDownloads,
  onOpenAuth,
  onReplayTrackChange,
  onWeatherChange,
  onSaveOfflinePack,
  onActivateOfflinePack,
  onDeleteOfflinePack,
  onFocusLocation,
  onRouteToPeak,
  powderRuns = [],
  showPowderRuns = false,
  onTogglePowderRuns,
  onRouteToPowderRun,
  attractions = [],
  attractionsLoading = false,
  onOpenAddAttraction,
  onInspectAttraction,
  onRouteToAttraction,
}: MountainDrawerProps) {
  const [subTab, setSubTab] = useState<'weather' | 'peaks' | 'runs' | 'offline'>(initialSubTab);

  useEffect(() => {
    if (open && initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [open, initialSubTab]);
  const [exploreSegment, setExploreSegment] = useState<'powder' | 'attractions' | 'peaks'>('powder');
  const [attractionCategoryFilter, setAttractionCategoryFilter] = useState<AttractionCategory | 'all'>('all');
  const [attractionVisibilityFilter, setAttractionVisibilityFilter] = useState<AttractionVisibility | 'all'>('all');

  // Lazy Tile Cache stats (shown in Offline sub-tab)
  const [tileCacheStats, setTileCacheStats] = useState<{ entries: number; totalBytes: number } | null>(null);
  const [clearingTileCache, setClearingTileCache] = useState(false);

  useEffect(() => {
    if (!open || subTab !== 'offline') return;
    let cancelled = false;
    void getLazyTileCacheStats()
      .then((stats) => {
        if (!cancelled) setTileCacheStats(stats);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, subTab]);

  // Weather state
  const [weather, setWeather] = useState<MountainWeatherReport | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Live Trail & Queue Reports state
  const [reports, setReports] = useState<LiftReportRow[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportFeatureName, setReportFeatureName] = useState('');
  const [reportStatus, setReportStatus] = useState<'open' | 'wind_hold' | 'closed' | 'grooming'>('open');
  const [reportWaitMin, setReportWaitMin] = useState(5);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  // GPS Run Log state
  const [recording, setRecording] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [liveTrack, setLiveTrack] = useState<TrackPoint[]>([]);
  const [savedRuns, setSavedRuns] = useState<RecordedRunItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [flyoverPlaying, setFlyoverPlaying] = useState(false);
  const [flyoverSpeed, setFlyoverSpeed] = useState<1 | 2>(1);
  const watchIdRef = useRef<number | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);

  const [lng, lat] = activeMountain.center;

  // Fetch real Open-Meteo weather
  const loadWeather = async () => {
    setWeatherLoading(true);
    setWeatherError(null);
    const res = await fetchMountainWeatherWithStatus(
      lat,
      lng,
      activeMountain.baseElevationM,
      activeMountain.summitElevationM,
    );
    setWeather(res.data);
    setWeatherError(res.error);
    setWeatherLoading(false);
    onWeatherChange?.(res.data);
  };

  useEffect(() => {
    if (!open || (subTab !== 'weather' && subTab !== 'offline')) return;
    void loadWeather();
  }, [open, subTab, lat, lng, activeMountain.baseElevationM, activeMountain.summitElevationM]);

  // Fetch & subscribe to real Supabase lift/trail reports only when Weather sub-tab is active
  useEffect(() => {
    if (!open || subTab !== 'weather') return;
    let cancelled = false;
    setReportsLoading(true);
    void listLiftReports(activeMountain.name)
      .then((rows) => {
        if (!cancelled) setReports(rows);
      })
      .catch(() => {
        if (!cancelled) setReports([]);
      })
      .finally(() => {
        if (!cancelled) setReportsLoading(false);
      });

    const unsubscribe = subscribeToLiftReports(activeMountain.name, (newRow) => {
      setReports((prev) => [newRow, ...prev.filter((r) => r.id !== newRow.id)]);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [open, subTab, activeMountain.name]);

  // Load saved runs (cloud if signed in, localStorage if guest — 0 fake runs) only when Runs sub-tab is active
  useEffect(() => {
    if (!open || subTab !== 'runs') return;
    if (!profile) {
      const local = loadGuestRuns();
      setSavedRuns(local);
      if (local.length > 0 && !selectedRunId) setSelectedRunId(local[0].id);
      return;
    }
    let cancelled = false;
    void listRuns()
      .then((rows) => {
        if (cancelled) return;
        const mapped: RecordedRunItem[] = rows.map((r) => ({
          id: r.id,
          mountainName: r.mountain_name,
          startedAtMs: r.started_at ? Date.parse(r.started_at) : Date.parse(r.created_at),
          endedAtMs: r.ended_at ? Date.parse(r.ended_at) : Date.parse(r.created_at),
          verticalM: r.vertical_m ?? 0,
          distanceM: r.distance_m ?? 0,
          topSpeedKmh: r.top_speed_kmh ?? 0,
          runsCount: r.runs_count ?? 0,
          liftsCount: r.lifts_count ?? 0,
          track: Array.isArray(r.track_json) ? (r.track_json as TrackPoint[]) : [],
          source: 'cloud',
        }));
        setSavedRuns(mapped);
        if (mapped.length > 0) setSelectedRunId((prev) => prev ?? mapped[0].id);
      })
      .catch(() => {
        if (!cancelled) setSavedRuns(loadGuestRuns());
      });
    return () => {
      cancelled = true;
    };
  }, [open, subTab, profile?.id]);

  // Cleanup geolocation watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const selectedRun = useMemo(
    () => savedRuns.find((r) => r.id === selectedRunId) ?? savedRuns[0] ?? null,
    [savedRuns, selectedRunId],
  );

  const densifiedSelectedTrack = useMemo(
    () => (selectedRun ? densifyReplayTrack(selectedRun.track, 120) : null),
    [selectedRun],
  );

  const activeReplayTrack = recording ? liveTrack : densifiedSelectedTrack;

  useEffect(() => {
    onReplayTrackChange?.(activeReplayTrack, scrubIndex);
  }, [activeReplayTrack, scrubIndex]);

  useEffect(() => {
    if (!open || recording) {
      setFlyoverPlaying(false);
    }
  }, [open, recording]);

  useEffect(() => {
    if (!flyoverPlaying || recording || !densifiedSelectedTrack || densifiedSelectedTrack.length < 2) {
      return;
    }
    const intervalMs = flyoverSpeed === 2 ? 40 : 80;
    const timer = window.setInterval(() => {
      setScrubIndex((prev) => {
        const lastIdx = densifiedSelectedTrack.length - 1;
        if (prev >= lastIdx) {
          setFlyoverPlaying(false);
          return lastIdx;
        }
        const next = prev + 1;
        if (next >= lastIdx) {
          setFlyoverPlaying(false);
        }
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [flyoverPlaying, flyoverSpeed, recording, densifiedSelectedTrack]);

  useEffect(() => {
    if (!flyoverPlaying || recording || !densifiedSelectedTrack || densifiedSelectedTrack.length < 2) {
      return;
    }
    if (scrubIndex % 12 === 0 || scrubIndex === densifiedSelectedTrack.length - 1) {
      const pt = densifiedSelectedTrack[scrubIndex];
      if (pt) {
        onFocusLocation?.({ lng: pt.lng, lat: pt.lat, zoom: 14.4 });
      }
    }
  }, [flyoverPlaying, recording, scrubIndex, densifiedSelectedTrack, onFocusLocation]);

  const passportStats = useMemo(() => {
    if (savedRuns.length === 0) {
      return {
        runs: 0,
        totalVerticalM: 0,
        totalDistanceM: 0,
        topSpeedKmh: 0,
        mountains: 0,
      };
    }
    let totalVerticalM = 0;
    let totalDistanceM = 0;
    let topSpeedKmh = 0;
    const mountains = new Set<string>();
    for (const run of savedRuns) {
      totalVerticalM += run.verticalM || 0;
      totalDistanceM += run.distanceM || 0;
      if ((run.topSpeedKmh || 0) > topSpeedKmh) topSpeedKmh = run.topSpeedKmh || 0;
      const name = run.mountainName.trim();
      if (name) mountains.add(name);
    }
    return {
      runs: savedRuns.length,
      totalVerticalM,
      totalDistanceM,
      topSpeedKmh,
      mountains: mountains.size,
    };
  }, [savedRuns]);

  const liveSummary = useMemo(() => summarizeRunTrack(liveTrack), [liveTrack]);

  const startRecording = () => {
    if (!navigator.geolocation) {
      setGpsError('GPS geolocation is not available in this browser.');
      return;
    }
    setGpsError(null);
    setLiveTrack([]);
    setRecording(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        setLiveTrack((prev) => {
          const prevPt = prev[prev.length - 1];
          const elev =
            typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
              ? Math.round(pos.coords.altitude)
              : prevPt?.elevationM ?? activeMountain.baseElevationM;
          let speedKmh =
            typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
              ? Math.max(0, Math.round(pos.coords.speed * 3.6))
              : 0;
          if (!speedKmh && prevPt) {
            const dtSec = Math.max(1, (now - prevPt.timestampMs) / 1000);
            const dist = haversineM(prevPt.lng, prevPt.lat, pos.coords.longitude, pos.coords.latitude);
            speedKmh = Math.round((dist / dtSec) * 3.6);
          }
          const elevDelta = prevPt ? elev - prevPt.elevationM : 0;
          const state = classifyActivityState(speedKmh, elevDelta, false);
          const nextPt: TrackPoint = {
            lng: pos.coords.longitude,
            lat: pos.coords.latitude,
            elevationM: elev,
            speedKmh,
            bearingDeg:
              typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
                ? Math.round(pos.coords.heading)
                : prevPt?.bearingDeg ?? 0,
            state,
            timestampMs: now,
          };
          return [...prev, nextPt];
        });
      },
      (err) => {
        setGpsError(err.message || 'Unable to acquire GPS fix.');
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 },
    );
  };

  const stopAndSaveRecording = async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setRecording(false);
    if (liveTrack.length === 0) return;

    const summary = summarizeRunTrack(liveTrack);
    const startedAtMs = liveTrack[0].timestampMs;
    const endedAtMs = liveTrack[liveTrack.length - 1].timestampMs;

    if (profile) {
      try {
        const saved = await saveRun({
          mountainName: activeMountain.name,
          startedAt: new Date(startedAtMs).toISOString(),
          endedAt: new Date(endedAtMs).toISOString(),
          verticalM: summary.verticalM,
          distanceM: summary.distanceM,
          topSpeedKmh: summary.topSpeedKmh,
          runsCount: summary.runsCount,
          liftsCount: summary.liftsCount,
          trackJson: liveTrack,
        });
        const item: RecordedRunItem = {
          id: saved.id,
          mountainName: saved.mountain_name,
          startedAtMs,
          endedAtMs,
          verticalM: summary.verticalM,
          distanceM: summary.distanceM,
          topSpeedKmh: summary.topSpeedKmh,
          runsCount: summary.runsCount,
          liftsCount: summary.liftsCount,
          track: liveTrack,
          source: 'cloud',
        };
        setSavedRuns((prev) => [item, ...prev]);
        setSelectedRunId(item.id);
        setScrubIndex(0);
        return;
      } catch {
        // Fallback to local save if offline
      }
    }

    const localItem: RecordedRunItem = {
      id: `local-${Date.now()}`,
      mountainName: activeMountain.name,
      startedAtMs,
      endedAtMs,
      verticalM: summary.verticalM,
      distanceM: summary.distanceM,
      topSpeedKmh: summary.topSpeedKmh,
      runsCount: summary.runsCount,
      liftsCount: summary.liftsCount,
      track: liveTrack,
      source: 'local',
    };
    const nextLocal = [localItem, ...loadGuestRuns()];
    saveGuestRuns(nextLocal);
    setSavedRuns((prev) => [localItem, ...prev]);
    setSelectedRunId(localItem.id);
    setScrubIndex(0);
  };

  const handleDeleteRun = async (run: RecordedRunItem) => {
    if (run.source === 'cloud' && profile) {
      await deleteRun(run.id).catch(() => false);
    } else {
      const next = loadGuestRuns().filter((r) => r.id !== run.id);
      saveGuestRuns(next);
    }
    setSavedRuns((prev) => prev.filter((r) => r.id !== run.id));
    if (selectedRunId === run.id) {
      setFlyoverPlaying(false);
      setSelectedRunId(null);
    }
  };

  const handleImportGpxFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setGpsError(null);
    try {
      const xmlText = await file.text();
      const parsed = parseGpxXml(xmlText);
      const summary = summarizeRunTrack(parsed.track);
      const mountainName = parsed.name || activeMountain.name;
      const verticalM = parsed.verticalDropM || summary.verticalM;
      const distanceM = parsed.distanceM || summary.distanceM;
      const topSpeedKmh = parsed.topSpeedKmh || summary.topSpeedKmh;
      const runsCount = Math.max(1, summary.runsCount);
      const liftsCount = summary.liftsCount;

      if (profile) {
        try {
          const saved = await saveRun({
            mountainName,
            startedAt: new Date(parsed.startedAtMs).toISOString(),
            endedAt: new Date(parsed.endedAtMs).toISOString(),
            verticalM,
            distanceM,
            topSpeedKmh,
            runsCount,
            liftsCount,
            trackJson: parsed.track,
          });
          const item: RecordedRunItem = {
            id: saved.id,
            mountainName: saved.mountain_name,
            startedAtMs: parsed.startedAtMs,
            endedAtMs: parsed.endedAtMs,
            verticalM,
            distanceM,
            topSpeedKmh,
            runsCount,
            liftsCount,
            track: parsed.track,
            source: 'cloud',
          };
          setSavedRuns((prev) => [item, ...prev]);
          setSelectedRunId(item.id);
          setScrubIndex(0);
          setFlyoverPlaying(false);
          const focusTarget = computeTrackFocusTarget(parsed.track);
          if (focusTarget) onFocusLocation?.(focusTarget);
          return;
        } catch {
          // Fallback to local save if offline
        }
      }

      const localItem: RecordedRunItem = {
        id: `gpx-${Date.now()}`,
        mountainName,
        startedAtMs: parsed.startedAtMs,
        endedAtMs: parsed.endedAtMs,
        verticalM,
        distanceM,
        topSpeedKmh,
        runsCount,
        liftsCount,
        track: parsed.track,
        source: 'local',
      };
      const nextLocal = [localItem, ...loadGuestRuns()];
      saveGuestRuns(nextLocal);
      setSavedRuns((prev) => [localItem, ...prev]);
      setSelectedRunId(localItem.id);
      setScrubIndex(0);
      setFlyoverPlaying(false);
      const focusTarget = computeTrackFocusTarget(parsed.track);
      if (focusTarget) onFocusLocation?.(focusTarget);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Unable to parse GPX file.');
    }
  };

  const handleToggleFlyover = () => {
    const trackForFlyover = densifiedSelectedTrack ?? selectedRun?.track ?? null;
    if (!trackForFlyover || trackForFlyover.length < 2) return;
    if (flyoverPlaying) {
      setFlyoverPlaying(false);
      return;
    }
    if (scrubIndex >= trackForFlyover.length - 1) {
      setScrubIndex(0);
    }
    const focusTarget = computeTrackFocusTarget(trackForFlyover);
    if (focusTarget) onFocusLocation?.(focusTarget);
    setFlyoverPlaying(true);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = reportFeatureName.trim() || osmEdges[0]?.name || `${activeMountain.name} Base Lift`;
    setSubmittingReport(true);
    setReportFeedback(null);
    try {
      const matched = osmEdges.find((edge) => edge.name === name);
      const created = await postLiftReport({
        mountainArea: activeMountain.name,
        featureId: matched?.featureId ?? name.toLowerCase().replace(/\s+/g, '-'),
        featureName: name,
        status: reportStatus,
        waitMinutes: reportWaitMin,
      });
      setReports((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setReportFeatureName('');
      setReportFeedback('Report published live.');
    } catch (err) {
      setReportFeedback(err instanceof Error ? err.message : 'Unable to post report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (!open) return null;

  const uniqueFeatureNames = Array.from(
    new Set(osmEdges.map((e) => e.name).filter((n) => n && n !== 'Unnamed')),
  ).slice(0, 40);

  const currentReplayPoint =
    activeReplayTrack && activeReplayTrack.length > 0
      ? activeReplayTrack[Math.min(Math.max(0, scrubIndex), activeReplayTrack.length - 1)]
      : null;

  return (
    <ExpandableSheet
      ariaLabel="Mountain live weather, GPS run log, and offline apps"
      title={activeMountain.name}
      subtitle={`${formatElevation(activeMountain.baseElevationM, unitSystem)} to ${formatElevation(activeMountain.summitElevationM, unitSystem)}`}
      icon={<Mountain className="h-5 w-5 text-[var(--color-ink-muted)]" />}
      headerExtra={
        <button
          type="button"
          onClick={onToggleUnits}
          className="min-h-[44px] rounded-xl bg-[var(--color-bg-surface)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
        >
          {unitSystem === 'metric' ? 'm / km/h' : 'ft / mph'}
        </button>
      }
      size={sheetSize}
      onChangeSize={(next) => onChangeSheetSize?.(next)}
      onClose={onClose}
      closeAriaLabel="Close mountain drawer"
      sheetTestId="mountain-drawer-sheet"
    >

      {/* 4 Calm Tabs */}
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1">
        {(
          [
            { id: 'weather', label: 'Conditions' },
            { id: 'peaks', label: 'Explore' },
            { id: 'runs', label: 'Run Log' },
            { id: 'offline', label: 'Offline' },
          ] as const
        ).map((tab) => {
          const selected = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[44px] rounded-lg px-1.5 text-xs font-semibold transition-colors duration-150 ${
                selected
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'weather' && (
        <div className="space-y-3">
          {weatherLoading && !weather && (
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
              Fetching live Open-Meteo mountain forecast...
            </div>
          )}

          {weatherError && !weather && (
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
              {weatherError}
            </div>
          )}

          {weather && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs">
                <span className="font-semibold text-[var(--color-ink-primary)]">
                  {weather.summit.condition}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                    weather.windHoldRisk === 'high'
                      ? 'bg-[#B91C1C] text-white'
                      : weather.windHoldRisk === 'moderate'
                        ? 'bg-[#D97706] text-white'
                        : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                  }`}
                >
                  Wind Hold: {weather.windHoldRisk}
                </span>
              </div>

              {/* Summit vs Base Dual-Elevation Cards */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                  <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    Summit ({formatElevation(weather.summit.elevationM, unitSystem)})
                  </div>
                  <div className="tabular-nums mt-0.5 text-lg font-bold text-[var(--color-ink-primary)]">
                    {formatTemp(weather.summit.temperatureC, unitSystem)}
                  </div>
                  <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                    Feels {formatTemp(weather.summit.apparentTemperatureC, unitSystem)}
                  </div>
                  <div className="tabular-nums mt-1 flex items-center gap-1 text-[11px] text-[var(--color-ink-muted)]">
                    <Wind className="h-3 w-3 shrink-0" />
                    <span>
                      {formatSpeed(weather.summit.windSpeedKmh, unitSystem)} (gusts{' '}
                      {formatSpeed(weather.summit.windGustsKmh, unitSystem)})
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                  <div className="text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    Base ({formatElevation(weather.base.elevationM, unitSystem)})
                  </div>
                  <div className="tabular-nums mt-0.5 text-lg font-bold text-[var(--color-ink-primary)]">
                    {formatTemp(weather.base.temperatureC, unitSystem)}
                  </div>
                  <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                    Feels {formatTemp(weather.base.apparentTemperatureC, unitSystem)}
                  </div>
                  <div className="tabular-nums mt-1 flex items-center gap-1 text-[11px] text-[var(--color-ink-muted)]">
                    <CloudSnow className="h-3 w-3 shrink-0" />
                    <span>24h snow {formatSnow(weather.snowfall24hCm, unitSystem)}</span>
                  </div>
                </div>
              </div>

              {/* Alpine Telemetry Strip */}
              <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2 text-center">
                <div>
                  <div className="text-[10px] text-[var(--color-ink-muted)]">Freezing</div>
                  <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                    {weather.freezingLevelM !== null
                      ? formatElevation(weather.freezingLevelM, unitSystem)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--color-ink-muted)]">Snow Depth</div>
                  <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                    {weather.summit.snowDepthCm !== undefined
                      ? formatSnow(weather.summit.snowDepthCm, unitSystem)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--color-ink-muted)]">Visibility</div>
                  <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                    {weather.summit.visibilityM !== undefined
                      ? formatDistance(weather.summit.visibilityM, unitSystem)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--color-ink-muted)]">UV Index</div>
                  <div className="tabular-nums text-xs font-bold text-[var(--color-ink-primary)]">
                    {weather.summit.uvIndex !== undefined ? weather.summit.uvIndex.toFixed(1) : '—'}
                  </div>
                </div>
              </div>

              {/* Swiss Snow-Line Elevation Ruler */}
              {(() => {
                const snowLine = computeSnowLineMetrics(
                  weather.base.elevationM,
                  weather.summit.elevationM,
                  weather.freezingLevelM,
                  unitSystem,
                );
                return (
                  <div
                    data-testid="weather-snow-line-ruler"
                    className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[var(--color-ink-muted)]">
                        Snow-Line &amp; Dry Zone
                      </span>
                      <span className="font-bold text-[var(--color-ink-primary)]">
                        {snowLine.zoneLabel}
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--color-bg-elevated)]">
                      <div
                        className="absolute inset-y-0 right-0 rounded-full bg-[var(--color-action-primary-bg)]"
                        style={{ width: `${snowLine.drySnowSharePct}%` }}
                      />
                    </div>
                    <div className="tabular-nums mt-1 flex items-center justify-between text-[10px] text-[var(--color-ink-muted)]">
                      <span>Base {formatElevation(weather.base.elevationM, unitSystem)}</span>
                      <span>{snowLine.drySnowSharePct}% dry snowpack</span>
                      <span>Summit {formatElevation(weather.summit.elevationM, unitSystem)}</span>
                    </div>
                  </div>
                );
              })()}

              {/* Light & Goggle Lens Strip */}
              {weather.goggleAdvice && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink-muted)]">
                      <Glasses className="h-3.5 w-3.5 shrink-0" />
                      <span>Light &amp; Goggle Lens</span>
                    </div>
                    <span className="tabular-nums rounded-md bg-[var(--color-bg-elevated)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-ink-primary)]">
                      {weather.goggleAdvice.vltRange}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-bold text-[var(--color-ink-primary)]">
                    {weather.goggleAdvice.lensLabel}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                    {weather.goggleAdvice.reason}
                  </p>
                </div>
              )}

              {/* Next 12 Hours Forecast Strip */}
              {weather.hourly12h && weather.hourly12h.length > 0 && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    Next 12 Hours
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {weather.hourly12h.slice(0, 12).map((hour) => (
                      <div
                        key={hour.time}
                        className="min-w-[68px] shrink-0 rounded-lg bg-[var(--color-bg-elevated)] px-2 py-1.5 text-center"
                      >
                        <div className="tabular-nums text-[10px] font-semibold text-[var(--color-ink-muted)]">
                          {hour.hourLabel}
                        </div>
                        <div className="tabular-nums mt-0.5 text-xs font-bold text-[var(--color-ink-primary)]">
                          {formatTemp(hour.temperatureC, unitSystem)}
                        </div>
                        {hour.snowfallCm > 0 && (
                          <div className="tabular-nums mt-0.5 rounded bg-[var(--color-bg-surface)] px-1 py-0.5 text-[10px] font-semibold text-[var(--color-ink-primary)]">
                            {formatSnow(hour.snowfallCm, unitSystem)}
                          </div>
                        )}
                        <div className="tabular-nums mt-0.5 text-[10px] text-[var(--color-ink-muted)]">
                          {formatSpeed(hour.windGustsKmh, unitSystem)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 7-Day Forecast Strip */}
              {weather.dailyForecast.length > 0 && (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    <span>7-Day Snowfall &amp; Temp</span>
                    <span className="tabular-nums">
                      7d total: {formatSnow(weather.snowfall7dCm, unitSystem)}
                    </span>
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {weather.dailyForecast.slice(0, 7).map((day) => {
                      const label = new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {
                        weekday: 'short',
                      });
                      return (
                        <div
                          key={day.date}
                          className="rounded-lg bg-[var(--color-bg-elevated)] px-1 py-1.5"
                        >
                          <div className="text-[10px] font-semibold text-[var(--color-ink-muted)]">
                            {label}
                          </div>
                          <div className="tabular-nums mt-0.5 text-[11px] font-bold text-[var(--color-ink-primary)]">
                            {formatTemp(day.tempMaxC, unitSystem)}
                          </div>
                          <div className="tabular-nums text-[10px] text-[var(--color-ink-muted)]">
                            {formatSnow(day.snowfallCm, unitSystem)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {activeMountain.websites && activeMountain.websites.length > 0 && (
            <a
              href={activeMountain.websites[0]}
              target="_blank"
              rel="noopener noreferrer"
              className="touch-target flex items-center justify-between rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink-primary)] hover:opacity-90"
            >
              <span>Official Resort Website</span>
              <ExternalLink className="h-3.5 w-3.5 text-[var(--color-ink-muted)]" />
            </a>
          )}

          {/* Live Crowdsourced Trail & Queue Reports */}
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink-primary)]">
                <Radio className="h-3.5 w-3.5 text-[var(--color-ops-open)]" />
                <span>Live Trail &amp; Queue Reports (24h)</span>
              </div>
              <span className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                {reports.length}
              </span>
            </div>

            {reportsLoading ? (
              <p className="text-xs text-[var(--color-ink-muted)]">Loading reports...</p>
            ) : reports.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-muted)]">
                No trail or lift queue reports in the last 24h.
              </p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {reports.slice(0, 12).map((rep) => (
                  <div
                    key={rep.id}
                    className="flex items-center justify-between rounded-lg bg-[var(--color-bg-elevated)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                        {rep.feature_name}
                      </div>
                      <div className="text-[11px] text-[var(--color-ink-muted)]">
                        {rep.reporter_handle ? `@${rep.reporter_handle}` : 'Rider'} ·{' '}
                        {new Date(rep.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="ml-2 shrink-0 text-right">
                      <div className="font-semibold capitalize text-[var(--color-ink-primary)]">
                        {rep.status.replace('_', ' ')}
                      </div>
                      {rep.wait_minutes !== null && (
                        <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                          {rep.wait_minutes}m wait
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {profile ? (
              <form onSubmit={handleSubmitReport} className="mt-2.5 space-y-2 border-t border-[var(--color-border-whisper)] pt-2.5">
                <input
                  type="text"
                  list="osm-feature-names"
                  value={reportFeatureName}
                  onChange={(e) => setReportFeatureName(e.target.value)}
                  placeholder="Lift or run name..."
                  aria-label="Lift or run name"
                  className="w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-3 py-2 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-sm"
                />
                {uniqueFeatureNames.length > 0 && (
                  <datalist id="osm-feature-names">
                    {uniqueFeatureNames.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={reportStatus}
                    onChange={(e) =>
                      setReportStatus(
                        e.target.value as 'open' | 'wind_hold' | 'closed' | 'grooming',
                      )
                    }
                    aria-label="Trail or lift status"
                    className="min-h-[44px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
                  >
                    <option value="open">Open</option>
                    <option value="wind_hold">Wind Hold</option>
                    <option value="closed">Closed</option>
                    <option value="grooming">Grooming</option>
                  </select>

                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={reportWaitMin}
                    onChange={(e) => setReportWaitMin(Number(e.target.value) || 0)}
                    aria-label="Queue wait minutes"
                    className="tabular-nums min-h-[44px] rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] px-2.5 text-base text-[var(--color-ink-primary)] sm:text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingReport}
                  className="touch-target w-full rounded-xl bg-[var(--color-action-primary-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-action-primary-fg)] disabled:opacity-60"
                >
                  {submittingReport ? 'Publishing...' : 'Post Live Report'}
                </button>

                {reportFeedback && (
                  <p className="text-[11px] text-[var(--color-ink-muted)]">{reportFeedback}</p>
                )}
              </form>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="touch-target mt-2.5 w-full rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Sign in to post trail or lift queue reports
              </button>
            )}
          </div>
        </div>
      )}

      {subTab === 'peaks' && (
        <div className="space-y-3">
          {/* 3 Explore Segments: Powder | Attractions | Peaks */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-bg-surface)] p-1">
            {(
              [
                { id: 'powder', label: `Powder (${powderRuns.length})` },
                { id: 'attractions', label: `Attractions (${attractions.length})` },
                { id: 'peaks', label: `Peaks (${viewportPeaks.length})` },
              ] as const
            ).map((seg) => {
              const selected = exploreSegment === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => setExploreSegment(seg.id)}
                  className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                    selected
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                  }`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>

          {exploreSegment === 'powder' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink-primary)]">
                    <Snowflake className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                    <span>Potential Powder Runs</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                    5-factor terrain, aspect, freezing level & snowfall ranking.
                  </p>
                </div>
                {onTogglePowderRuns && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showPowderRuns}
                    aria-label="Toggle powder runs overlay"
                    onClick={onTogglePowderRuns}
                    className={`hud-press min-h-[44px] shrink-0 rounded-xl px-3 text-xs font-semibold ${
                      showPowderRuns
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                    }`}
                  >
                    {showPowderRuns ? 'Map ON' : 'Map OFF'}
                  </button>
                )}
              </div>

              {powderRuns.length === 0 ? (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
                  No scored runs in the current terrain view yet. Zoom into a resort or backcountry face to rank powder potential.
                </div>
              ) : (
                <div className="space-y-2">
                  {powderRuns.map((run) => (
                    <div
                      key={run.edgeId}
                      className="alpine-lazy-row rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[var(--color-ink-primary)]">
                              {run.name}
                            </span>
                            <span className="rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--color-action-primary-bg)]">
                              {run.tier}
                            </span>
                          </div>
                          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                            {run.aspectCardinal} · {Math.round(run.slopeDeg)}° pitch · Top{' '}
                            {formatElevation(run.topElevationM, unitSystem)}
                          </div>
                        </div>
                        <span className="tabular-nums shrink-0 rounded-lg bg-[var(--color-action-primary-bg)]/15 px-2 py-1 text-xs font-bold text-[var(--color-action-primary-bg)]">
                          {run.score}/100
                        </span>
                      </div>

                      {run.reasons.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {run.reasons.slice(0, 3).map((reason) => (
                            <span
                              key={reason}
                              className="rounded-md bg-[var(--color-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--color-ink-muted)]"
                            >
                              {reason}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onFocusLocation?.({ lng: run.center[0], lat: run.center[1], zoom: 14.6 })
                          }
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                        >
                          <Compass className="h-3.5 w-3.5" />
                          <span>Fly</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRouteToPowderRun?.(run)}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>Route</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {exploreSegment === 'attractions' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink-primary)]">
                    <Sparkles className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                    <span>Kickers, Stashes & Spots</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                    Community and squad-pinned spots on {activeMountain.name}.
                  </p>
                </div>
                {onOpenAddAttraction && (
                  <button
                    type="button"
                    data-testid="open-add-attraction-btn"
                    onClick={onOpenAddAttraction}
                    className="hud-press flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Attraction</span>
                  </button>
                )}
              </div>

              {/* Visibility filter pills */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Visibility' },
                    { id: 'public', label: 'Public' },
                    { id: 'group', label: 'Squad' },
                    { id: 'private', label: 'Private' },
                  ] as const
                ).map((vis) => {
                  const selected = attractionVisibilityFilter === vis.id;
                  return (
                    <button
                      key={vis.id}
                      type="button"
                      onClick={() => setAttractionVisibilityFilter(vis.id)}
                      className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                        selected
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                      }`}
                    >
                      {vis.label}
                    </button>
                  );
                })}
              </div>

              {/* Category filter pills */}
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setAttractionCategoryFilter('all')}
                  className={`min-h-[44px] shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    attractionCategoryFilter === 'all'
                      ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                      : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                  }`}
                >
                  All Types
                </button>
                {(Object.keys(ATTRACTION_CATEGORY_META) as AttractionCategory[]).map((cat) => {
                  const meta = ATTRACTION_CATEGORY_META[cat];
                  const selected = attractionCategoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setAttractionCategoryFilter(cat)}
                      className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                        selected
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>

              {attractionsLoading ? (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
                  Loading mountain spots...
                </div>
              ) : (() => {
                const filteredAttractions = attractions.filter((attr) => {
                  if (
                    attractionCategoryFilter !== 'all' &&
                    attr.category !== attractionCategoryFilter
                  ) {
                    return false;
                  }
                  if (
                    attractionVisibilityFilter !== 'all' &&
                    attr.visibility !== attractionVisibilityFilter
                  ) {
                    return false;
                  }
                  return true;
                });

                if (filteredAttractions.length === 0) {
                  return (
                    <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
                      No spots match these filters yet. Tap + Add Attraction to pin a kicker, powder stash, or cliff drop.
                    </div>
                  );
                }

                return (
                  <div className="space-y-2">
                    {filteredAttractions.map((attr) => {
                      const meta = ATTRACTION_CATEGORY_META[attr.category] ?? {
                        label: attr.category,
                        color: '#475569',
                      };
                      return (
                        <div
                          key={attr.id}
                          className="alpine-lazy-row rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-primary)]">
                                  <span
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: meta.color }}
                                  />
                                  {meta.label}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-muted)]">
                                  {attr.visibility === 'public' ? (
                                    <Globe className="h-2.5 w-2.5" />
                                  ) : attr.visibility === 'group' ? (
                                    <Users className="h-2.5 w-2.5" />
                                  ) : (
                                    <Lock className="h-2.5 w-2.5" />
                                  )}
                                  {attr.visibility === 'group'
                                    ? 'Squad'
                                    : attr.visibility === 'private'
                                      ? 'Private'
                                      : 'Public'}
                                </span>
                              </div>

                              <div className="mt-1 truncate text-sm font-bold text-[var(--color-ink-primary)]">
                                {attr.title}
                              </div>

                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--color-ink-muted)]">
                                {attr.kicker_size && <span>Size: {attr.kicker_size}</span>}
                                {attr.snow_condition && <span>Snow: {attr.snow_condition}</span>}
                                {attr.chat_enabled ? (
                                  <span className="inline-flex items-center gap-1">
                                    <MessageSquare className="h-3 w-3" />
                                    <span className="tabular-nums">{attr.comment_count ?? 0}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1">
                                    <MessageSquareOff className="h-3 w-3" />
                                    <span>No Chat</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="mt-2 grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectAttraction?.(attr)}
                              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Inspect</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRouteToAttraction?.(attr)}
                              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                              <span>Route</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {exploreSegment === 'peaks' && (
            <>
              <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink-primary)]">
                    <Compass className="h-4 w-4 text-[var(--color-ink-muted)]" />
                    <span>360° Horizon Peaks Radar</span>
                  </div>
                  <span className="tabular-nums text-[11px] font-semibold text-[var(--color-ink-muted)]">
                    {viewportPeaks.length} peaks
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                  Named summits within 35 km with compass bearing and distance from map center.
                </p>
              </div>

              {viewportPeaks.length === 0 ? (
                <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
                  No named alpine peaks detected in the current map view yet. Pan or zoom out on the 3D terrain to scan the 360° horizon.
                </div>
              ) : (
                <div className="space-y-2">
                  {viewportPeaks.map((peak) => (
                    <div
                      key={peak.id}
                      className="alpine-lazy-row rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-[var(--color-ink-primary)]">
                            {peak.name}
                          </div>
                          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                            {formatElevation(peak.elevationM, unitSystem)} · {peak.cardinal}{' '}
                            {Math.round(peak.bearingDeg)}° ·{' '}
                            {formatDistance(peak.distanceKm * 1000, unitSystem)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onFocusLocation?.({ lng: peak.lng, lat: peak.lat, zoom: 14.4 })
                          }
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                        >
                          <Compass className="h-3.5 w-3.5" />
                          <span>Fly to Peak</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRouteToPeak?.(peak)}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-2.5 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>Route</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {subTab === 'runs' && (
        <div className="space-y-3">
          {/* Unboxed Season Ski Passport Typographic Summary */}
          <div className="border-b border-[var(--color-border-whisper)] pb-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
              Season Ski Passport
            </div>
            <div className="mt-2 grid grid-cols-5 gap-2">
              <div>
                <div className="text-[10px] text-[var(--color-ink-muted)]">Runs</div>
                <div className="tabular-nums font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)]">
                  {passportStats.runs}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--color-ink-muted)]">Vertical</div>
                <div className="tabular-nums font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)]">
                  {passportStats.runs > 0
                    ? formatElevation(passportStats.totalVerticalM, unitSystem)
                    : '0'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--color-ink-muted)]">Distance</div>
                <div className="tabular-nums font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)]">
                  {passportStats.runs > 0
                    ? formatDistance(passportStats.totalDistanceM, unitSystem)
                    : '0'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--color-ink-muted)]">Top Speed</div>
                <div className="tabular-nums font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)]">
                  {passportStats.runs > 0
                    ? formatSpeed(passportStats.topSpeedKmh, unitSystem)
                    : '0'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--color-ink-muted)]">Mountains</div>
                <div className="tabular-nums font-[var(--font-display)] text-base font-bold text-[var(--color-ink-primary)]">
                  {passportStats.mountains}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[var(--color-ink-primary)]">
                  Live GPS Tracker
                </div>
                <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                  {recording
                    ? `${liveTrack.length} pts · ${formatElevation(liveSummary.verticalM, unitSystem)} vert · ${formatSpeed(liveSummary.topSpeedKmh, unitSystem)} max`
                    : 'Records real GPS coordinates, vertical, and speed'}
                </div>
              </div>
              {recording ? (
                <button
                  type="button"
                  onClick={() => void stopAndSaveRecording()}
                  className="touch-target flex items-center gap-1.5 rounded-xl bg-[#B91C1C] px-3 py-2 text-xs font-semibold text-white"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop &amp; Save</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  className="touch-target flex items-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-action-primary-fg)]"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Start GPS Recording</span>
                </button>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-[var(--color-border-whisper)] pt-2">
              <span className="text-[11px] text-[var(--color-ink-muted)]">
                Have a GPX track from watch or ski tracker?
              </span>
              <input
                ref={gpxInputRef}
                type="file"
                accept=".gpx,application/gpx+xml,text/xml"
                onChange={(e) => void handleImportGpxFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => gpxInputRef.current?.click()}
                className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[var(--color-bg-elevated)] px-2.5 text-[11px] font-semibold text-[var(--color-ink-primary)]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import .GPX</span>
              </button>
            </div>
            {gpsError && <p className="mt-2 text-xs text-[#B91C1C]">{gpsError}</p>}
          </div>

          {activeReplayTrack && activeReplayTrack.length > 0 && (
            <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                <span>
                  {recording ? 'Live Track' : selectedRun?.mountainName ?? 'Run Profile'}
                </span>
                {!recording && selectedRun && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeReplayTrack.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={handleToggleFlyover}
                          className={`flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold ${
                            flyoverPlaying
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                          }`}
                        >
                          {flyoverPlaying ? (
                            <Pause className="h-3 w-3" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                          <span>{flyoverPlaying ? 'Pause Flyover' : 'Play 3D Flyover'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlyoverSpeed((s) => (s === 1 ? 2 : 1))}
                          aria-label={`Flyover speed ${flyoverSpeed}x`}
                          aria-pressed={flyoverSpeed === 2}
                          className={`tabular-nums flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-2 text-[11px] font-semibold ${
                            flyoverSpeed === 2
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'bg-[var(--color-bg-elevated)] text-[var(--color-ink-primary)]'
                          }`}
                        >
                          {flyoverSpeed}x
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        downloadGpxFile(
                          `${selectedRun.mountainName} Run`,
                          selectedRun.track,
                        )
                      }
                      className="flex min-h-[44px] items-center gap-1 rounded-lg bg-[var(--color-bg-elevated)] px-2.5 text-[11px] font-semibold text-[var(--color-ink-primary)]"
                    >
                      <Download className="h-3 w-3" />
                      <span>Export .GPX</span>
                    </button>
                  </div>
                )}
              </div>
              {currentReplayPoint && (
                <div className="tabular-nums mb-1 flex items-center justify-between rounded-lg bg-[var(--color-bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--color-ink-muted)]">
                  <span>
                    Elevation:{' '}
                    <strong className="text-[var(--color-ink-primary)]">
                      {formatElevation(currentReplayPoint.elevationM, unitSystem)}
                    </strong>
                  </span>
                  <span>
                    Speed:{' '}
                    <strong className="text-[var(--color-ink-primary)]">
                      {formatSpeed(currentReplayPoint.speedKmh, unitSystem)}
                    </strong>
                  </span>
                </div>
              )}
              <RunProfileSparkline
                track={activeReplayTrack}
                activeIndex={scrubIndex}
                unitSystem={unitSystem}
                onScrubIndex={(idx) => {
                  setFlyoverPlaying(false);
                  setScrubIndex(idx);
                }}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[var(--color-ink-primary)]">
              Saved Runs ({savedRuns.length})
            </div>
            {savedRuns.length === 0 ? (
              <p className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3 text-xs text-[var(--color-ink-muted)]">
                No recorded runs yet. Start GPS recording on the mountain to log real runs and export GPX tracks.
              </p>
            ) : (
              savedRuns.map((run) => {
                const selected = selectedRun?.id === run.id;
                return (
                  <div
                    key={run.id}
                    className={`alpine-lazy-row flex items-center justify-between rounded-xl border p-2.5 text-xs ${
                      selected
                        ? 'border-[var(--color-ink-primary)] bg-[var(--color-bg-surface)]'
                        : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFlyoverPlaying(false);
                        setSelectedRunId(run.id);
                        setScrubIndex(0);
                        const focusTarget = computeTrackFocusTarget(run.track);
                        if (focusTarget) onFocusLocation?.(focusTarget);
                      }}
                      className="min-h-[44px] min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-semibold text-[var(--color-ink-primary)]">
                        {run.mountainName}
                      </div>
                      <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                        {formatElevation(run.verticalM, unitSystem)} vert ·{' '}
                        {formatDistance(run.distanceM, unitSystem)} ·{' '}
                        {formatSpeed(run.topSpeedKmh, unitSystem)} max
                      </div>
                    </button>
                    <div className="ml-2 flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => downloadGpxFile(`${run.mountainName} Run`, run.track)}
                        aria-label="Export GPX"
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRun(run)}
                        aria-label="Delete run"
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-[var(--color-bg-surface)] text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab === 'offline' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[var(--color-ink-muted)]" />
                <div>
                  <div className="text-xs font-bold text-[var(--color-ink-primary)]">
                    Current Mountain Snapshot
                  </div>
                  <div className="text-[11px] text-[var(--color-ink-muted)]">
                    {weather
                      ? `Weather cached (${new Date(weather.fetchedAtMs).toLocaleTimeString()})`
                      : 'Cache weather for offline mountain use'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadWeather()}
                className="min-h-[44px] rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Cache Now
              </button>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={offlineMode}
              onClick={onToggleOfflineMode}
              className="mt-3 flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              <span>Offline Basemap Mode</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                  offlineMode
                    ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                    : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                }`}
              >
                {offlineMode ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[var(--color-ink-primary)]">
                  Render Quality
                </div>
                <div className="text-[11px] text-[var(--color-ink-muted)]">
                  Tune 3D buildings, fine contours &amp; GPU resolution
                </div>
                {engineInfo && (
                  <div
                    data-testid="render-engine-readout"
                    className="tabular-nums mt-0.5 truncate text-[10px] font-semibold text-[var(--color-ink-muted)]"
                  >
                    {engineInfo.engine} · {engineInfo.workerCount}W · {engineInfo.refreshHz}Hz ·{' '}
                    {engineInfo.gpuRenderer}
                  </div>
                )}
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Render quality profile"
              className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-bg-elevated)] p-1"
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'ultra', label: 'Ultra 3D' },
                  { id: 'battery', label: 'Battery' },
                ] as const
              ).map((opt) => {
                const selected = renderProfile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`render-profile-${opt.id}`}
                    onClick={() => onChangeRenderProfile?.(opt.id)}
                    className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                      selected
                        ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-elevated)] px-3 py-2">
              <div>
                <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Lazy Map Tile Cache
                </div>
                <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                  {tileCacheStats
                    ? `${tileCacheStats.entries} tiles · ${(tileCacheStats.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                    : 'Loading cache stats...'}
                </div>
              </div>
              <button
                type="button"
                disabled={clearingTileCache}
                data-testid="clear-tile-cache-btn"
                onClick={() => {
                  setClearingTileCache(true);
                  void clearLazyTileCache()
                    .then(() => getLazyTileCacheStats())
                    .then((stats) => setTileCacheStats(stats))
                    .finally(() => setClearingTileCache(false));
                }}
                className="min-h-[44px] rounded-lg bg-[var(--color-bg-surface)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] disabled:opacity-50"
              >
                {clearingTileCache ? 'Clearing...' : 'Clear Cache'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[var(--color-ink-primary)]">
                  Offline Mountain Packs
                </div>
                <div className="text-[11px] text-[var(--color-ink-muted)]">
                  IndexedDB cache of runs, lifts, peaks, and elevation
                </div>
              </div>
              <span className="tabular-nums text-[11px] font-semibold text-[var(--color-ink-muted)]">
                {offlinePacks.length} saved
              </span>
            </div>

            <button
              type="button"
              disabled={!canSaveOfflinePack || savingOfflinePack}
              onClick={() => void onSaveOfflinePack?.()}
              className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--color-action-primary-bg)] px-3 text-xs font-semibold text-[var(--color-action-primary-fg)] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {savingOfflinePack ? 'Saving Offline Pack...' : 'Save Offline Mountain Pack'}
              </span>
            </button>

            {offlinePacks.length === 0 ? (
              <p className="mt-2.5 text-xs text-[var(--color-ink-muted)]">
                No offline mountain packs saved yet. Save the current mountain while online for full offline trail routing.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {offlinePacks.map((pack) => {
                  const isActive = pack.id === activeOfflinePackId;
                  const sizeKb = Math.max(1, Math.round(pack.sizeBytes / 1024));
                  return (
                    <div
                      key={pack.id}
                      className={`rounded-xl border p-2.5 text-xs ${
                        isActive
                          ? 'border-[var(--color-ink-primary)] bg-[var(--color-bg-elevated)]'
                          : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-[var(--color-ink-primary)]">
                              {pack.name}
                            </span>
                            {isActive && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--color-control-selected-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-control-selected-fg)]">
                                <Check className="h-2.5 w-2.5" />
                                <span>Active</span>
                              </span>
                            )}
                          </div>
                          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
                            {pack.runsCount} runs · {pack.liftsCount} lifts · {sizeKb} KB
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onActivateOfflinePack?.(pack.id)}
                          className={`flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-2.5 text-xs font-semibold ${
                            isActive
                              ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                              : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                          }`}
                        >
                          {isActive ? 'Loaded Offline' : 'Load Offline'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteOfflinePack?.(pack.id)}
                          aria-label={`Delete ${pack.name} offline pack`}
                          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[#B91C1C]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {onOpenAutoSafety && (
            <div
              data-testid="mountain-auto-safety-card"
              className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[#B91C1C]" />
                  <div>
                    <div className="text-xs font-bold text-[var(--color-ink-primary)]">
                      Automatic Safety Guards
                    </div>
                    <div className="tabular-nums text-[11px] text-[var(--color-ink-muted)]">
                      {autoSafetyArmedCount}/5 guards armed (Fall, Last-Lift, Battery, Squad)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenAutoSafety}
                  className="min-h-[44px] rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                >
                  Configure &amp; Test
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {onToggleCrashDetection && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={crashDetectionEnabled}
                    onClick={onToggleCrashDetection}
                    className="flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <span>Fall Detect</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        crashDetectionEnabled
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {crashDetectionEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}
                {onToggleLastLiftGuard && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lastLiftGuardEnabled}
                    onClick={onToggleLastLiftGuard}
                    className="flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--color-bg-elevated)] px-2.5 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <span>Last-Lift</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        lastLiftGuardEnabled
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-muted)]'
                      }`}
                    >
                      {lastLiftGuardEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenDownloads}
            className="touch-target flex w-full items-center justify-between rounded-xl bg-[var(--color-action-primary-bg)] px-4 py-3 text-xs font-semibold text-[var(--color-action-primary-fg)]"
          >
            <span className="flex items-center gap-2">
              <Smartphone className="h-4 w-4" />
              <span>Get Android &amp; iOS Apps</span>
            </span>
            <span>v{RELEASE_VERSION}</span>
          </button>
        </div>
      )}
    </ExpandableSheet>
  );
}
