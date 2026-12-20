import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildSosPayload,
  getResortGraph,
  predictHeadingIntent,
  type GroupMember,
  type MeetupPin,
  type RoutePreferences,
  type SosPayload,
  type TrackPoint,
} from '@alpinesync/core';
import { AccountReferralsModal } from './components/AccountReferralsModal';
import { AlpineLegendBar } from './components/AlpineLegendBar';
import { AuthDialog } from './components/AuthDialog';
import { BottomDock, type NavTab } from './components/BottomDock';
import { CompassControl } from './components/CompassControl';
import { DownloadAppsDialog } from './components/DownloadAppsDialog';
import { MapInspectCard } from './components/MapInspectCard';
import { MeetupToast } from './components/MeetupToast';
import { MountainDrawer } from './components/MountainDrawer';
import { RouteDrawer, type RoutePointSelection } from './components/RouteDrawer';
import { SosDialog } from './components/SosDialog';
import { SquadDrawer } from './components/SquadDrawer';
import { TopBar, type ActiveMountainInfo, type BasemapMode } from './components/TopBar';
import { TurnByTurnBanner } from './components/TurnByTurnBanner';
import { TweaksBar } from './components/TweaksBar';
import { WalkieTalkieBar } from './components/WalkieTalkieBar';
import { useDeviceCompass } from './hooks/useDeviceCompass';
import { useSquadRealtime } from './hooks/useSquadRealtime';
import { useUserLocation } from './hooks/useUserLocation';
import { useVoiceGuidance } from './hooks/useVoiceGuidance';
import { useWalkieTalkie } from './hooks/useWalkieTalkie';
import { createShareSession } from './lib/api';
import {
  restoreSession,
  syncOAuthSession,
  type AlpineProfile,
  type AuthSession,
} from './lib/authService';
import {
  cycleCompassMode,
  loadCompassMode,
  saveCompassMode,
  type CompassMode,
} from './lib/compassService';
import {
  buildOfflineMountainPack,
  computeCompassBearing,
  deleteOfflineMountainPack,
  listOfflineMountainPacks,
  loadOfflineMountainPack,
  saveOfflineMountainPack,
  type AlpinePeakInfo,
  type OfflineMountainPack,
  type OfflineMountainPackMeta,
} from './lib/offlinePackService';
import {
  fetchMountainWeatherWithStatus,
  type MountainWeatherReport,
} from './lib/openMeteoService';
import {
  WORLD_SKI_DESTINATIONS,
  type GlobalMountainSearchResult,
  type WorldSkiDestination,
} from './lib/openSkiMapService';
import { supabase } from './lib/supabase';
import { sendMessage } from './lib/socialService';
import { loadUnitSystem, saveUnitSystem, type UnitSystem } from './lib/units';
import { AlpineMapStage, type OsmInspectFeature } from './map/AlpineMapStage';
import {
  buildLiveOsmGraph,
  findLiveOsmIntercept,
  findLiveOsmRoute,
  findMultiStopOsmRoute,
  type LiveOsmInterceptResult,
  type LiveOsmRouteResult,
  type OsmTopologyGraph,
  type RoutePreset,
} from './map/liveOsmRouter';
import {
  computeSquadMemberRoutes,
  type SquadMemberRoute,
} from './map/squadRoutesEngine';
import { SpectatorView } from './pages/SpectatorView';

const PENDING_REFERRAL_KEY = 'alpinesync:pending_referral';
const SQUAD_ROUTES_KEY = 'alpinesync:squad_auto_routes_v1';
const SQUAD_HEATMAP_KEY = 'alpinesync:squad_heatmap_v1';

function readBoolPref(key: string, fallback = false): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function writeBoolPref(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function destinationToMountain(dest: WorldSkiDestination): ActiveMountainInfo {
  return {
    id: dest.id,
    name: dest.name,
    region: dest.region,
    country: dest.country,
    countryCode: dest.countryCode,
    center: dest.center,
    baseElevationM: dest.baseElevationM,
    summitElevationM: dest.summitElevationM,
    timezone: dest.timezone,
  };
}

export function App() {
  const shareMatch =
    typeof window !== 'undefined' ? window.location.pathname.match(/^\/share\/([^/]+)$/) : null;
  if (shareMatch && shareMatch[1]) {
    return <SpectatorView token={decodeURIComponent(shareMatch[1])} />;
  }

  return <MainExperience />;
}

function MainExperience() {
  const [basemapMode, setBasemapMode] = useState<BasemapMode>('topo');
  const [is3D, setIs3D] = useState(true);
  const [showSlopeAngle, setShowSlopeAngle] = useState(false);
  const [sunHourLocal, setSunHourLocal] = useState<number | null>(null);
  const [compassMode, setCompassMode] = useState<CompassMode>(() => loadCompassMode());
  const [mapBearingDeg, setMapBearingDeg] = useState(0);
  const [compassPanelOpen, setCompassPanelOpen] = useState(false);
  const [searchTrigger, setSearchTrigger] = useState(0);
  const [offlineMode, setOfflineMode] = useState(false);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => loadUnitSystem());
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [tweaksVisible, setTweaksVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('tweaks') === '1';
  });

  // Active mountain (defaults to Zermatt-Cervinia, dynamically updates anywhere on Earth)
  const [activeMountain, setActiveMountain] = useState<ActiveMountainInfo>(() =>
    destinationToMountain(WORLD_SKI_DESTINATIONS[0]),
  );
  const fallbackGraph = useMemo(() => {
    try {
      return getResortGraph('zermatt-cervinia');
    } catch {
      return getResortGraph('chamonix');
    }
  }, []);

  // Auth & Referral Boot
  const [session, setSession] = useState<AuthSession | null>(null);
  const [pendingRefCode, setPendingRefCode] = useState<string | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' && /^\/downloads?\/?$/i.test(window.location.pathname),
  );
  const [sosOpen, setSosOpen] = useState(false);
  const [sosPayload, setSosPayload] = useState<SosPayload | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref')?.trim();
    if (ref) {
      window.localStorage.setItem(PENDING_REFERRAL_KEY, ref);
      setPendingRefCode(ref);
    } else {
      const stored = window.localStorage.getItem(PENDING_REFERRAL_KEY);
      if (stored) setPendingRefCode(stored);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let oauthSyncInFlight = false;
    let lastSyncedUid: string | null = null;

    void restoreSession().then((restored) => {
      if (active && restored) {
        lastSyncedUid = restored.profile.supabase_auth_uid;
        setSession(restored);
      }
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((event, sbSession) => {
      if (!active) return;
      if (
        (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
        sbSession
      ) {
        const uid = sbSession.user?.id ?? null;
        if (oauthSyncInFlight || (event === 'INITIAL_SESSION' && uid && uid === lastSyncedUid)) {
          return;
        }
        oauthSyncInFlight = true;
        const ref = window.localStorage.getItem(PENDING_REFERRAL_KEY) ?? undefined;
        void syncOAuthSession(ref)
          .then((synced) => {
            if (active && synced) {
              lastSyncedUid = synced.profile.supabase_auth_uid;
              setSession(synced);
              window.localStorage.removeItem(PENDING_REFERRAL_KEY);
              setPendingRefCode(null);
            }
          })
          .catch(() => undefined)
          .finally(() => {
            oauthSyncInFlight = false;
          });
      }
    });

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  // Sync theme attribute for CSS tokens
  const theme: 'light' | 'dark' = basemapMode === 'night' ? 'dark' : 'light';
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Squad Realtime & Walkie-Talkie PTT
  const squad = useSquadRealtime(session);
  const walkie = useWalkieTalkie({
    groupId: squad.activeGroupId,
    session,
    onPersistVoice: squad.sendVoiceMessage,
  });

  // Always-On Personal GPS Position (independent of squad sharing)
  const userLocation = useUserLocation({
    fallbackElevationM: activeMountain.baseElevationM,
    onLocateFocus: (pos) => {
      setFocusTarget({ lng: pos.lng, lat: pos.lat, zoom: 14.6 });
    },
  });

  const userPosition = userLocation.position;

  // Keep camera centered when Follow-Me is active
  useEffect(() => {
    if (!userLocation.following || !userPosition) return;
    setFocusTarget({ lng: userPosition.lng, lat: userPosition.lat, zoom: 14.6 });
  }, [userLocation.following, userPosition?.lng, userPosition?.lat]);

  // Throttle live GPS publishing to active squad only when user opts in to sharing
  const lastPublishedRef = useRef<{ lat: number; lng: number; atMs: number } | null>(null);
  useEffect(() => {
    if (!squad.sharingLocation || !squad.activeGroupId || !userPosition) return;
    const now = Date.now();
    const prev = lastPublishedRef.current;
    if (
      prev &&
      now - prev.atMs < 6000 &&
      Math.abs(userPosition.lat - prev.lat) < 0.00014 &&
      Math.abs(userPosition.lng - prev.lng) < 0.00018
    ) {
      return;
    }
    lastPublishedRef.current = { lat: userPosition.lat, lng: userPosition.lng, atMs: now };
    void squad.publishLocation({
      lat: userPosition.lat,
      lng: userPosition.lng,
      elev: userPosition.elevationM,
      speed: userPosition.speedKmh,
      bearing: userPosition.bearingDeg,
      radioEnabled: walkie.radioEnabled,
    });
  }, [
    squad.sharingLocation,
    squad.activeGroupId,
    userPosition?.lat,
    userPosition?.lng,
    userPosition?.elevationM,
    userPosition?.speedKmh,
    userPosition?.bearingDeg,
    walkie.radioEnabled,
  ]);

  // Convert real Supabase squad members -> GroupMember[] for AlpineMapStage & RouteDrawer
  const mapMembers = useMemo<GroupMember[]>(() => {
    const rows = squad.groupState?.members ?? [];
    return rows
      .filter((m) => m.sharing_location && typeof m.lng === 'number' && typeof m.lat === 'number')
      .map((m) => {
        const name = m.display_name || m.handle || 'Rider';
        const initials = name
          .split(/\s+/)
          .slice(0, 2)
          .map((s) => s[0]?.toUpperCase() ?? '')
          .join('');
        const lng = m.lng as number;
        const lat = m.lat as number;
        const elev = m.elevation_m ?? activeMountain.baseElevationM;
        const speedKmh = m.speed_kmh ?? 0;
        const bearingDeg = m.bearing_deg ?? 0;
        return {
          id: m.user_id,
          name,
          initials: initials || 'R',
          color: m.avatar_color || '#1D5FA8',
          resortId: activeMountain.id,
          sharingActive: m.sharing_location,
          lng,
          lat,
          elevationM: elev,
          nearestNodeId: m.user_id,
          runOrLiftLabel: m.activity_label ?? 'On mountain',
          batteryPct: 100,
          updatedAtMs: Date.parse(m.updated_at) || Date.now(),
          heading: predictHeadingIntent(fallbackGraph, lng, lat, speedKmh, bearingDeg),
        };
      });
  }, [squad.groupState?.members, activeMountain.id, activeMountain.baseElevationM, fallbackGraph]);

  // Convert real Supabase meetup pins -> MeetupPin[]
  const mapMeetupPins = useMemo<MeetupPin[]>(() => {
    const rows = squad.groupState?.meetup_pins ?? [];
    return rows.map((p) => ({
      id: p.id,
      groupCode: squad.groupState?.group.code ?? '',
      resortId: activeMountain.id,
      nodeId: p.id,
      label: p.label,
      note: p.note ?? undefined,
      createdBy: p.created_by_name,
      lng: p.lng,
      lat: p.lat,
      elevationM: p.elevation_m,
      createdAtMs: Date.parse(p.created_at) || Date.now(),
    }));
  }, [squad.groupState?.meetup_pins, squad.groupState?.group.code, activeMountain.id]);

  // Navigation & Map State
  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(
    null,
  );
  const [pickMode, setPickMode] = useState<'origin' | 'via' | 'destination' | 'meetup' | null>(null);
  const [selectedOsmFeature, setSelectedOsmFeature] = useState<OsmInspectFeature | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedMeetupPinId, setSelectedMeetupPinId] = useState<string | null>(null);
  const [dismissedPinId, setDismissedPinId] = useState<string | null>(null);
  const [unreadGroupCount, setUnreadGroupCount] = useState(0);
  const lastSeenMsgCountRef = useRef<number>(0);

  useEffect(() => {
    lastSeenMsgCountRef.current = 0;
    setUnreadGroupCount(0);
  }, [squad.activeGroupId]);

  useEffect(() => {
    const count = squad.groupState?.messages.length ?? 0;
    if (activeTab === 'group') {
      setUnreadGroupCount(0);
      lastSeenMsgCountRef.current = count;
      return;
    }
    const delta = count - lastSeenMsgCountRef.current;
    lastSeenMsgCountRef.current = count;
    if (delta > 0) {
      setUnreadGroupCount((prev) => prev + delta);
    }
  }, [activeTab, squad.groupState?.messages.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchTrigger((n) => n + 1);
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/') {
        e.preventDefault();
        setSearchTrigger((n) => n + 1);
        return;
      }
      if (e.key === 'Escape') {
        setActiveTab('map');
        setCompassPanelOpen(false);
        setSelectedOsmFeature(null);
        setSelectedMemberId(null);
        setSelectedMeetupPinId(null);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const lower = e.key.toLowerCase();
      if (e.key === '3') {
        setIs3D((v) => !v);
      } else if (lower === 'l') {
        setBasemapMode((m) => (m === 'topo' ? 'satellite' : m === 'satellite' ? 'night' : 'topo'));
      } else if (lower === 's') {
        setShowSlopeAngle((v) => !v);
      } else if (lower === 'c') {
        setCompassMode((prev) => {
          const next = cycleCompassMode(prev);
          saveCompassMode(next);
          return next;
        });
      } else if (lower === 'n') {
        setCompassMode((prev) => {
          const next: CompassMode = prev === 'north-up' ? 'up-mountain' : 'north-up';
          saveCompassMode(next);
          return next;
        });
      } else if (lower === 'r') {
        setFocusTarget({
          lng: activeMountain.center[0],
          lat: activeMountain.center[1],
          zoom: 13.3,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMountain.center]);

  // Live OpenSkiMap Viewport Topology Graph
  const [osmGraph, setOsmGraph] = useState<OsmTopologyGraph>(() =>
    buildLiveOsmGraph([], []),
  );
  const rawViewportNetworkRef = useRef<{
    runFeatures: GeoJSON.Feature[];
    liftFeatures: GeoJSON.Feature[];
    sampleElevationM: (lng: number, lat: number) => number;
  } | null>(null);
  const [viewportPeaks, setViewportPeaks] = useState<AlpinePeakInfo[]>([]);
  const [offlinePacks, setOfflinePacks] = useState<OfflineMountainPackMeta[]>([]);
  const [activeOfflinePack, setActiveOfflinePack] = useState<OfflineMountainPack | null>(null);
  const [savingOfflinePack, setSavingOfflinePack] = useState(false);
  const latestWeatherRef = useRef<MountainWeatherReport | null>(null);

  useEffect(() => {
    let active = true;
    void listOfflineMountainPacks()
      .then((packs) => {
        if (active) setOfflinePacks(packs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleViewportNetworkChange = useCallback(
    (net: {
      runFeatures: GeoJSON.Feature[];
      liftFeatures: GeoJSON.Feature[];
      sampleElevationM: (lng: number, lat: number) => number;
    }) => {
      rawViewportNetworkRef.current = net;
      const built = buildLiveOsmGraph(net.runFeatures as any[], net.liftFeatures as any[], {
        sampleElevationM: net.sampleElevationM,
      });
      setOsmGraph(built);
    },
    [],
  );

  // Routing State
  const [originPoint, setOriginPoint] = useState<RoutePointSelection | null>(null);
  const [viaPoint, setViaPoint] = useState<RoutePointSelection | null>(null);
  const [destinationPoint, setDestinationPoint] = useState<RoutePointSelection | null>(null);
  const [routePreset, setRoutePreset] = useState<RoutePreset>('fastest');
  const [preferences, setPreferences] = useState<
    RoutePreferences & { groomedOnly?: boolean; patrolledOnly?: boolean }
  >({
    avoidBlack: false,
    avoidDoubleBlack: false,
    avoidDragLifts: false,
    pisteOnly: false,
    groomedOnly: false,
    patrolledOnly: false,
  });
  const [interceptMode, setInterceptMode] = useState(false);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [activeRoute, setActiveRoute] = useState<LiveOsmRouteResult | null>(null);
  const [interceptResult, setInterceptResult] = useState<LiveOsmInterceptResult | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [isTourPlaying, setIsTourPlaying] = useState(false);
  const voice = useVoiceGuidance();

  // GPS Replay State (from MountainDrawer)
  const [replayTrack, setReplayTrack] = useState<TrackPoint[] | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);

  const fallbackBearingDeg = useMemo(() => {
    if (replayTrack && replayTrack.length > 0) {
      const clampedIdx = Math.max(0, Math.min(replayIndex, replayTrack.length - 1));
      const pt = replayTrack[clampedIdx];
      if (pt && Number.isFinite(pt.bearingDeg)) return pt.bearingDeg;
    }
    if (activeRoute?.found && activeRoute.steps.length > 0) {
      const clampedStep = Math.max(0, Math.min(activeStepIndex, activeRoute.steps.length - 1));
      const coords = activeRoute.steps[clampedStep]?.coordinates;
      if (coords && coords.length >= 2) {
        const first = coords[0];
        const last = coords[coords.length - 1];
        return computeCompassBearing(first[0], first[1], last[0], last[1]);
      }
    }
    return null;
  }, [replayTrack, replayIndex, activeRoute, activeStepIndex]);

  const [showSquadAutoRoutes, setShowSquadAutoRoutes] = useState<boolean>(() =>
    readBoolPref(SQUAD_ROUTES_KEY, false),
  );
  const [showSquadHeatmap, setShowSquadHeatmap] = useState<boolean>(() =>
    readBoolPref(SQUAD_HEATMAP_KEY, false),
  );
  const [heatmapFilterUserId, setHeatmapFilterUserId] = useState<string | null>(null);

  const handleToggleSquadAutoRoutes = useCallback(() => {
    setShowSquadAutoRoutes((prev) => {
      const next = !prev;
      writeBoolPref(SQUAD_ROUTES_KEY, next);
      return next;
    });
  }, []);

  const handleToggleSquadHeatmap = useCallback(() => {
    setShowSquadHeatmap((prev) => {
      const next = !prev;
      writeBoolPref(SQUAD_HEATMAP_KEY, next);
      return next;
    });
  }, []);

  const compass = useDeviceCompass({
    enabled: compassMode === 'heading-up' || compassPanelOpen || Boolean(userPosition),
    gpsHeadingDeg: userPosition?.bearingDeg ?? null,
    fallbackBearingDeg,
  });

  const fusedUserPosition = useMemo(
    () =>
      userPosition
        ? {
            ...userPosition,
            bearingDeg:
              userPosition.speedKmh >= 4
                ? userPosition.bearingDeg
                : (compass.magnetometerHeadingDeg ?? userPosition.bearingDeg),
          }
        : null,
    [userPosition, compass.magnetometerHeadingDeg],
  );

  // Quantize origin (~35m) so auto-routes don't recompute on sub-meter GPS jitter
  const originSnapLng =
    Math.round((fusedUserPosition?.lng ?? activeMountain.center[0]) * 2500) / 2500;
  const originSnapLat =
    Math.round((fusedUserPosition?.lat ?? activeMountain.center[1]) * 2500) / 2500;

  const squadRoutes = useMemo<SquadMemberRoute[]>(() => {
    if (!showSquadAutoRoutes) return [];
    return computeSquadMemberRoutes({
      originLngLat: [originSnapLng, originSnapLat],
      members: mapMembers,
      selfUserId: session?.profile.id ?? null,
      osmGraph,
      routePreset,
      preferences,
    });
  }, [
    showSquadAutoRoutes,
    originSnapLng,
    originSnapLat,
    mapMembers,
    session?.profile.id,
    osmGraph,
    routePreset,
    preferences,
  ]);

  const stageMembers = useMemo(
    () =>
      fusedUserPosition && session?.profile.id
        ? mapMembers.filter((m) => m.id !== session.profile.id)
        : mapMembers,
    [mapMembers, fusedUserPosition, session?.profile.id],
  );

  const squadTrackCrumbs = useMemo(
    () => squad.groupState?.track_crumbs ?? [],
    [squad.groupState?.track_crumbs],
  );

  const handleSelectSquadRoute = useCallback(
    (memberId: string) => {
      const match = squadRoutes.find((r) => r.memberId === memberId);
      const member = mapMembers.find((m) => m.id === memberId);
      if (!member) return;

      setOriginPoint({
        label: fusedUserPosition ? 'My GPS Position' : activeMountain.name,
        lngLat: [originSnapLng, originSnapLat],
        elevationM: fusedUserPosition?.elevationM ?? activeMountain.baseElevationM,
      });
      setDestinationPoint({
        label: member.name,
        lngLat: [member.lng, member.lat],
        elevationM: member.elevationM,
      });

      if (match?.route) {
        setInterceptResult(null);
        setActiveRoute(match.route);
        setActiveStepIndex(0);
        setActiveTab('map');
      } else {
        setActiveTab('route');
      }
    },
    [
      squadRoutes,
      mapMembers,
      fusedUserPosition,
      activeMountain.name,
      activeMountain.baseElevationM,
      originSnapLng,
      originSnapLat,
    ],
  );

  const handleSelectCompassMode = useCallback(
    (next: CompassMode) => {
      if (next === 'heading-up') {
        void compass.requestCompassAccess();
      }
      setCompassMode(next);
      saveCompassMode(next);
    },
    [compass],
  );

  const handleCycleCompassMode = useCallback(() => {
    handleSelectCompassMode(cycleCompassMode(compassMode));
  }, [compassMode, handleSelectCompassMode]);

  const handleToggleUnits = () => {
    setUnitSystem((prev) => {
      const next = prev === 'metric' ? 'imperial' : 'metric';
      saveUnitSystem(next);
      return next;
    });
  };

  const handleSelectDestination = (dest: WorldSkiDestination) => {
    setActiveMountain(destinationToMountain(dest));
    setFocusTarget({ lng: dest.center[0], lat: dest.center[1], zoom: 13.4 });
    setSelectedOsmFeature(null);
    setActiveRoute(null);
    setInterceptResult(null);
  };

  const handleSelectGlobalResult = (res: GlobalMountainSearchResult) => {
    setActiveMountain({
      id: res.id,
      name: res.name,
      region: res.region ?? '',
      country: res.country ?? '',
      countryCode: res.countryCode,
      center: res.center,
      baseElevationM: res.minElevationM ?? 1500,
      summitElevationM: res.maxElevationM ?? 2800,
      timezone: res.timezone,
      websites: res.websites,
    });
    setFocusTarget({ lng: res.center[0], lat: res.center[1], zoom: 13.4 });
    setSelectedOsmFeature(null);
    setActiveRoute(null);
    setInterceptResult(null);
  };

  const handleSelectSkiArea = useCallback((area: { name: string; lng: number; lat: number }) => {
    setActiveMountain((prev) => ({
      ...prev,
      id: area.name.toLowerCase().replace(/\s+/g, '-'),
      name: area.name,
      center: [area.lng, area.lat],
    }));
  }, []);

  const handleCalculateRoute = useCallback(() => {
    setRouteError(null);
    if (osmGraph.edges.length === 0) {
      setRouteError('Pan or zoom into a ski area so OpenSkiMap runs and lifts load.');
      return;
    }

    const startLngLat: [number, number] =
      originPoint?.lngLat ??
      (userPosition ? [userPosition.lng, userPosition.lat] : activeMountain.center);

    if (interceptMode) {
      const friend =
        mapMembers.find((m) => m.id === selectedFriendId) ?? mapMembers[0] ?? null;
      if (!friend) {
        setRouteError('No squad rider is currently sharing live GPS location.');
        return;
      }
      const res = findLiveOsmIntercept(osmGraph, {
        selfLngLat: startLngLat,
        friendLngLat: [friend.lng, friend.lat],
        friendBearingDeg: friend.heading.bearingDeg,
        friendSpeedKmh: friend.heading.speedKmh,
        preferences,
      });
      if (!res) {
        setRouteError('No intercept path found on the loaded trail network.');
        return;
      }
      setInterceptResult(res);
      setActiveRoute(res.route);
      setActiveStepIndex(0);
      return;
    }

    if (!destinationPoint) {
      setRouteError('Pick a destination on the map or from the list.');
      return;
    }

    const res =
      viaPoint && destinationPoint
        ? findMultiStopOsmRoute(osmGraph, {
            waypoints: [startLngLat, viaPoint.lngLat, destinationPoint.lngLat],
            preset: routePreset,
            ...preferences,
          })
        : findLiveOsmRoute(osmGraph, {
            fromLngLat: startLngLat,
            toLngLat: destinationPoint.lngLat,
            preset: routePreset,
            ...preferences,
          });
    if (!res || !res.found) {
      setRouteError(res?.reason || 'No connected lift/run route found with current filters.');
      return;
    }
    setInterceptResult(null);
    setActiveRoute(res);
    setActiveStepIndex(0);
  }, [
    osmGraph,
    originPoint,
    viaPoint,
    destinationPoint,
    userPosition,
    activeMountain.center,
    interceptMode,
    mapMembers,
    selectedFriendId,
    routePreset,
    preferences,
  ]);

  const handlePickMapLocation = useCallback(
    (loc: { lng: number; lat: number; elevationM: number }) => {
      const label = `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`;
      if (pickMode === 'origin') {
        setOriginPoint({ label, lngLat: [loc.lng, loc.lat], elevationM: loc.elevationM });
      } else if (pickMode === 'via') {
        setViaPoint({ label, lngLat: [loc.lng, loc.lat], elevationM: loc.elevationM });
      } else if (pickMode === 'destination') {
        setDestinationPoint({ label, lngLat: [loc.lng, loc.lat], elevationM: loc.elevationM });
      } else if (pickMode === 'meetup' && squad.activeGroupId) {
        void squad.dropMeetupPin({
          label: 'Meetup Pin',
          lat: loc.lat,
          lng: loc.lng,
          elev: loc.elevationM,
        });
      }
      setPickMode(null);
    },
    [pickMode, squad],
  );

  const handleSaveOfflinePack = useCallback(async () => {
    const raw = rawViewportNetworkRef.current;
    if (!raw) return;
    setSavingOfflinePack(true);
    try {
      let weather = latestWeatherRef.current;
      if (!weather) {
        try {
          const outcome = await fetchMountainWeatherWithStatus(
            activeMountain.center[1],
            activeMountain.center[0],
            activeMountain.baseElevationM,
            activeMountain.summitElevationM,
          );
          weather = outcome.data;
        } catch {
          weather = null;
        }
      }
      const pack = buildOfflineMountainPack({
        id: activeMountain.id,
        name: activeMountain.name,
        region: activeMountain.region,
        country: activeMountain.country,
        countryCode: activeMountain.countryCode,
        center: activeMountain.center,
        baseElevationM: activeMountain.baseElevationM,
        summitElevationM: activeMountain.summitElevationM,
        timezone: activeMountain.timezone,
        runFeatures: raw.runFeatures,
        liftFeatures: raw.liftFeatures,
        sampleElevationM: raw.sampleElevationM,
        peaks: viewportPeaks,
        weather,
      });
      await saveOfflineMountainPack(pack);
      const updated = await listOfflineMountainPacks();
      setOfflinePacks(updated);
      setActiveOfflinePack(pack);
    } finally {
      setSavingOfflinePack(false);
    }
  }, [activeMountain, viewportPeaks]);

  const handleActivateOfflinePack = useCallback(async (packId: string) => {
    const pack = await loadOfflineMountainPack(packId);
    if (!pack) return;
    setActiveOfflinePack(pack);
    setActiveMountain({
      id: pack.id,
      name: pack.name,
      region: pack.region,
      country: pack.country,
      countryCode: pack.countryCode,
      center: pack.center,
      baseElevationM: pack.baseElevationM,
      summitElevationM: pack.summitElevationM,
      timezone: pack.timezone,
    });
    setFocusTarget({ lng: pack.center[0], lat: pack.center[1], zoom: 13.4 });
    setOfflineMode(true);
  }, []);

  const handleDeleteOfflinePack = useCallback(async (packId: string) => {
    await deleteOfflineMountainPack(packId);
    const updated = await listOfflineMountainPacks();
    setOfflinePacks(updated);
    setActiveOfflinePack((prev) => (prev?.id === packId ? null : prev));
  }, []);

  const handleToggleOfflineMode = useCallback(() => {
    setOfflineMode((prev) => {
      const next = !prev;
      if (next && activeOfflinePack?.id !== activeMountain.id) {
        const match = offlinePacks.find((p) => p.id === activeMountain.id);
        if (match) {
          void loadOfflineMountainPack(match.id)
            .then((loaded) => {
              if (loaded) setActiveOfflinePack(loaded);
            })
            .catch(() => undefined);
        }
      }
      return next;
    });
  }, [activeOfflinePack?.id, activeMountain.id, offlinePacks]);

  // Auto-advance 3D Tour
  useEffect(() => {
    if (!isTourPlaying || !activeRoute || activeRoute.steps.length === 0) return;
    const timer = window.setInterval(() => {
      setActiveStepIndex((prev) => {
        if (prev + 1 >= activeRoute.steps.length) {
          setIsTourPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [isTourPlaying, activeRoute]);

  const handleOpenSos = () => {
    const lng = userPosition?.lng ?? activeMountain.center[0];
    const lat = userPosition?.lat ?? activeMountain.center[1];
    const elev = userPosition?.elevationM ?? activeMountain.baseElevationM;
    const payload = buildSosPayload(null, lng, lat, elev, {
      countryCode: activeMountain.countryCode,
      stationName: activeMountain.name,
    });
    setSosPayload({ ...payload, resortName: activeMountain.name });
    setSosOpen(true);
  };

  const selectedMember = useMemo(
    () => mapMembers.find((m) => m.id === selectedMemberId) ?? null,
    [mapMembers, selectedMemberId],
  );

  const selectedMeetupPin = useMemo(
    () => mapMeetupPins.find((p) => p.id === selectedMeetupPinId) ?? null,
    [mapMeetupPins, selectedMeetupPinId],
  );

  const latestMeetupPin = useMemo(() => {
    if (mapMeetupPins.length === 0) return null;
    const latest = mapMeetupPins[0];
    return latest.id === dismissedPinId ? null : latest;
  }, [mapMeetupPins, dismissedPinId]);

  const mapPadding = useMemo(() => {
    if (isDesktopViewport) {
      return {
        top: 72,
        right: 24,
        bottom: 84,
        left: activeTab !== 'map' || selectedOsmFeature || selectedMember ? 404 : 24,
      };
    }
    return {
      top: 68,
      right: 16,
      bottom: activeTab !== 'map' ? 320 : 88,
      left: 16,
    };
  }, [isDesktopViewport, activeTab, selectedOsmFeature, selectedMember]);

  return (
    <main className="relative h-full w-full overflow-hidden bg-[var(--color-bg-canvas)]">
      {/* Full-Bleed Planet-Wide 3D OpenSkiMap Stage */}
      <div className="absolute inset-0">
        <AlpineMapStage
          graph={fallbackGraph}
          theme={theme}
          basemapMode={basemapMode}
          is3D={is3D}
          showOnlineTerrain={!offlineMode}
          showSlopeAngle={showSlopeAngle}
          sunHourLocal={sunHourLocal}
          offlineMode={offlineMode}
          unitSystem={unitSystem}
          topHudOffsetPx={72}
          mapPadding={mapPadding}
          members={stageMembers}
          meetupPins={mapMeetupPins}
          waitEstimates={{}}
          opsOverrides={{}}
          activeRoute={activeRoute}
          activeStepIndex={activeStepIndex}
          interceptResult={interceptResult}
          replayTrack={replayTrack}
          replayIndex={replayIndex}
          userPosition={fusedUserPosition}
          userAccuracyM={fusedUserPosition?.accuracyM ?? null}
          squadRoutes={squadRoutes}
          squadTrackCrumbs={squadTrackCrumbs}
          showSquadAutoRoutes={showSquadAutoRoutes}
          showSquadHeatmap={showSquadHeatmap}
          heatmapFilterUserId={heatmapFilterUserId}
          focusTarget={focusTarget}
          pickMode={pickMode === 'via' ? 'destination' : pickMode}
          offlinePack={activeOfflinePack}
          compassMode={compassMode}
          liveHeadingDeg={compass.effectiveHeadingDeg}
          onMapBearingChange={setMapBearingDeg}
          onUserManualRotate={() => {
            setCompassMode('free');
            saveCompassMode('free');
          }}
          onUserManualPan={userLocation.stopFollowing}
          onSelectSquadRoute={handleSelectSquadRoute}
          onSelectOsmFeature={(feat) => {
            setSelectedOsmFeature(feat);
            setSelectedMemberId(null);
            setSelectedMeetupPinId(null);
          }}
          onSelectSkiArea={handleSelectSkiArea}
          onPickMapLocation={handlePickMapLocation}
          onViewportNetworkChange={handleViewportNetworkChange}
          onViewportPeaksChange={setViewportPeaks}
          onSelectMember={(memberId) => {
            setSelectedMemberId(memberId);
            setSelectedOsmFeature(null);
            setSelectedMeetupPinId(null);
          }}
        />
      </div>

      {/* Top Peripheral Bar */}
      <TopBar
        activeMountain={activeMountain}
        basemapMode={basemapMode}
        is3D={is3D}
        showSlopeAngle={showSlopeAngle}
        unitSystem={unitSystem}
        compassMode={compassMode}
        showSquadAutoRoutes={showSquadAutoRoutes}
        showSquadHeatmap={showSquadHeatmap}
        profile={session?.profile ?? null}
        searchOpenExternal={searchTrigger}
        onSelectDestination={handleSelectDestination}
        onSelectGlobalResult={handleSelectGlobalResult}
        onChangeBasemapMode={setBasemapMode}
        onToggle3D={() => setIs3D((v) => !v)}
        onToggleSlopeAngle={() => setShowSlopeAngle((v) => !v)}
        onToggleUnitSystem={handleToggleUnits}
        onChangeCompassMode={handleSelectCompassMode}
        onToggleSquadAutoRoutes={handleToggleSquadAutoRoutes}
        onToggleSquadHeatmap={handleToggleSquadHeatmap}
        onOpenSos={handleOpenSos}
        onOpenAuth={() => setAuthDialogOpen(true)}
        onOpenAccount={() => setAccountModalOpen(true)}
      />

      {/* Swiss Precision Compass Modes & Dial Control */}
      <CompassControl
        compassMode={compassMode}
        mapBearingDeg={mapBearingDeg}
        liveHeadingDeg={compass.effectiveHeadingDeg}
        sensorSource={compass.sensorSource}
        permissionState={compass.permissionState}
        gpsStatus={userLocation.status}
        isFollowingGps={userLocation.following}
        open={compassPanelOpen}
        onToggleOpen={() => setCompassPanelOpen((v) => !v)}
        onCycleMode={handleCycleCompassMode}
        onSelectMode={handleSelectCompassMode}
        onResetNorth={() => handleSelectCompassMode('north-up')}
        onRecenterMountain={() =>
          setFocusTarget({
            lng: activeMountain.center[0],
            lat: activeMountain.center[1],
            zoom: 13.3,
          })
        }
        onLocateMe={userLocation.locateMe}
      />

      {/* Desktop Trail Key & Solar Aspect Pill */}
      <AlpineLegendBar
        visible={Boolean(
          activeTab === 'map' &&
            !selectedOsmFeature &&
            !selectedMember &&
            !selectedMeetupPin &&
            !(session && squad.activeGroupId && walkie.radioEnabled),
        )}
        showSlopeAngle={showSlopeAngle}
        sunHourLocal={sunHourLocal}
        mountainLat={activeMountain.center[1]}
        mountainLng={activeMountain.center[0]}
        onChangeSunHour={setSunHourLocal}
      />

      {/* Active Route Turn-By-Turn Banner + Live Meetup Toast */}
      <div className="pointer-events-none fixed inset-x-2 top-[4.5rem] z-20 flex flex-col gap-2 lg:inset-x-auto lg:right-4 lg:w-[372px]">
        {activeRoute && (
          <TurnByTurnBanner
            route={activeRoute}
            stepIndex={activeStepIndex}
            unitSystem={unitSystem}
            voiceEnabled={voice.enabled}
            isTourPlaying={isTourPlaying}
            compact={!isDesktopViewport && (Boolean(selectedOsmFeature) || activeTab !== 'map')}
            onPrevStep={() => setActiveStepIndex((i) => Math.max(0, i - 1))}
            onNextStep={() =>
              setActiveStepIndex((i) => Math.min(activeRoute.steps.length - 1, i + 1))
            }
            onToggleTour={() => setIsTourPlaying((v) => !v)}
            onToggleVoice={voice.toggle}
            onClearRoute={() => {
              setActiveRoute(null);
              setInterceptResult(null);
              setIsTourPlaying(false);
            }}
          />
        )}

        {latestMeetupPin && activeTab === 'map' && (
          <MeetupToast
            pin={latestMeetupPin}
            unitSystem={unitSystem}
            onRouteToPin={(pin) => {
              setDestinationPoint({
                label: pin.label,
                lngLat: [pin.lng, pin.lat],
                elevationM: pin.elevationM,
              });
              setActiveTab('route');
            }}
            onDismiss={() => setDismissedPinId(latestMeetupPin.id)}
          />
        )}
      </div>

      {/* Left-Rail Drawers */}
      <RouteDrawer
        open={activeTab === 'route'}
        osmGraph={osmGraph}
        unitSystem={unitSystem}
        members={mapMembers}
        originPoint={originPoint}
        viaPoint={viaPoint}
        destinationPoint={destinationPoint}
        pickMode={pickMode}
        preferences={preferences}
        interceptMode={interceptMode}
        selectedFriendId={selectedFriendId}
        activeRoute={activeRoute}
        interceptResult={interceptResult}
        activeStepIndex={activeStepIndex}
        routeError={routeError}
        mountainCenter={activeMountain.center}
        preset={routePreset}
        onChangePreset={setRoutePreset}
        onRequestMyGpsOrigin={() => {
          if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setRouteError('GPS is unavailable in this browser.');
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const elev =
                typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
                  ? Math.round(pos.coords.altitude)
                  : activeMountain.baseElevationM;
              setOriginPoint({
                label: 'My GPS Position',
                lngLat: [pos.coords.longitude, pos.coords.latitude],
                elevationM: elev,
              });
              setRouteError(null);
            },
            () => {
              setRouteError('Unable to read GPS location.');
            },
            { enableHighAccuracy: true, timeout: 8000 },
          );
        }}
        onShareRouteToSquad={(route) => {
          if (!session) {
            setAuthDialogOpen(true);
            return;
          }
          if (!squad.activeGroupId) {
            setActiveTab('group');
            return;
          }
          const originLabel = originPoint?.label ?? 'Start';
          const destLabel = destinationPoint?.label ?? 'Finish';
          const title = `${originLabel} to ${destLabel}`;
          const originLngLat: [number, number] =
            originPoint?.lngLat ?? route.coordinates[0] ?? activeMountain.center;
          const destLngLat: [number, number] =
            destinationPoint?.lngLat ??
            route.coordinates[route.coordinates.length - 1] ??
            activeMountain.center;
          void sendMessage(squad.activeGroupId, 'text', `Shared route: ${title}`, {
            sharedRoute: {
              title,
              originLabel,
              destLabel,
              originLngLat,
              destLngLat,
              preset: routePreset,
              totalDurationSec: route.totalDurationSec,
              totalDistanceM: route.totalDistanceM,
              totalVerticalDropM: route.totalVerticalDropM,
            },
          });
          setActiveTab('group');
        }}
        onClose={() => setActiveTab('map')}
        onSetPickMode={(mode) => setPickMode(mode)}
        onChangeOriginPoint={setOriginPoint}
        onChangeViaPoint={setViaPoint}
        onChangeDestinationPoint={setDestinationPoint}
        onSwapEndpoints={() => {
          setOriginPoint(destinationPoint);
          setDestinationPoint(originPoint);
        }}
        onChangePreferences={setPreferences}
        onToggleInterceptMode={setInterceptMode}
        onSelectFriend={setSelectedFriendId}
        onCalculate={handleCalculateRoute}
        onSelectStep={setActiveStepIndex}
      />

      <SquadDrawer
        open={activeTab === 'group'}
        session={session}
        groups={squad.groups}
        activeGroupId={squad.activeGroupId}
        groupState={squad.groupState}
        friends={squad.friends}
        sharingLocation={squad.sharingLocation}
        currentCoords={
          userPosition
            ? {
                lat: userPosition.lat,
                lng: userPosition.lng,
                elev: userPosition.elevationM,
                mountainName: activeMountain.name,
              }
            : {
                lat: activeMountain.center[1],
                lng: activeMountain.center[0],
                elev: activeMountain.baseElevationM,
                mountainName: activeMountain.name,
              }
        }
        radioEnabled={walkie.radioEnabled}
        isTalking={walkie.isTalking}
        micLevel={walkie.micLevel}
        incomingSpeaker={walkie.incomingSpeaker}
        walkieError={walkie.error}
        onClose={() => setActiveTab('map')}
        onOpenAuth={() => setAuthDialogOpen(true)}
        onOpenAccount={() => setAccountModalOpen(true)}
        onSelectGroup={squad.setActiveGroupId}
        onCreateSquad={squad.createSquad}
        onJoinSquad={squad.joinSquad}
        onSendText={squad.sendTextMessage}
        onSendPin={squad.sendPinMessage}
        onToggleSharing={squad.toggleSharingLocation}
        onToggleRadio={walkie.toggleRadio}
        onStartTalking={walkie.startTalking}
        onStopTalking={walkie.stopTalking}
        onFocusMember={(m) => {
          if (typeof m.lng === 'number' && typeof m.lat === 'number') {
            setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 15 });
          }
        }}
        onInterceptMember={(m) => {
          setSelectedFriendId(m.user_id);
          setInterceptMode(true);
          setActiveTab('route');
        }}
        onRouteToPin={(coords) => {
          setDestinationPoint({
            label: coords.label,
            lngLat: [coords.lng, coords.lat],
          });
          setActiveTab('route');
        }}
        onRemoveMeetupPin={squad.removeMeetupPin}
        onSearchRiders={squad.searchRiders}
        onAddFriend={squad.addFriend}
        onRespondFriend={squad.respondToFriend}
        showSquadAutoRoutes={showSquadAutoRoutes}
        showSquadHeatmap={showSquadHeatmap}
        squadRoutes={squadRoutes}
        heatmapFilterUserId={heatmapFilterUserId}
        heatmapCrumbCount={squadTrackCrumbs.length}
        onToggleSquadAutoRoutes={handleToggleSquadAutoRoutes}
        onToggleSquadHeatmap={handleToggleSquadHeatmap}
        onSelectHeatmapFilter={setHeatmapFilterUserId}
        onNavigateSquadRoute={handleSelectSquadRoute}
        onCreateShareLink={async () => {
          const code = squad.groupState?.group.code ?? 'ALPINE-2026';
          const created = await createShareSession({
            groupCode: code,
            resortId: 'zermatt-cervinia',
            createdBy: session?.profile.display_name ?? 'Rider',
          });
          return { url: `${window.location.origin}${created.urlPath}`, token: created.token };
        }}
        onLoadSharedRoute={(shared) => {
          setOriginPoint({
            label: shared.originLabel,
            lngLat: shared.originLngLat,
          });
          setDestinationPoint({
            label: shared.destLabel,
            lngLat: shared.destLngLat,
          });
          if (shared.preset) {
            setRoutePreset(shared.preset);
          }
          setActiveTab('map');
          setFocusTarget({
            lng: (shared.originLngLat[0] + shared.destLngLat[0]) / 2,
            lat: (shared.originLngLat[1] + shared.destLngLat[1]) / 2,
            zoom: 13.6,
          });
        }}
      />

      <MountainDrawer
        open={activeTab === 'mountain'}
        activeMountain={activeMountain}
        unitSystem={unitSystem}
        profile={session?.profile ?? null}
        offlineMode={offlineMode}
        osmEdges={osmGraph.edges}
        viewportPeaks={viewportPeaks}
        offlinePacks={offlinePacks}
        activeOfflinePackId={activeOfflinePack?.id ?? null}
        canSaveOfflinePack={osmGraph.edges.length > 0}
        savingOfflinePack={savingOfflinePack}
        onClose={() => setActiveTab('map')}
        onToggleUnits={handleToggleUnits}
        onToggleOfflineMode={handleToggleOfflineMode}
        onOpenDownloads={() => setDownloadsOpen(true)}
        onOpenAuth={() => setAuthDialogOpen(true)}
        onReplayTrackChange={(track, idx) => {
          setReplayTrack(track);
          setReplayIndex(idx);
        }}
        onWeatherChange={(w) => {
          latestWeatherRef.current = w;
        }}
        onSaveOfflinePack={handleSaveOfflinePack}
        onActivateOfflinePack={handleActivateOfflinePack}
        onDeleteOfflinePack={handleDeleteOfflinePack}
        onFocusLocation={setFocusTarget}
        onRouteToPeak={(peak) => {
          setDestinationPoint({
            label: peak.name,
            lngLat: [peak.lng, peak.lat],
            elevationM: peak.elevationM,
          });
          setActiveTab('route');
        }}
      />

      {/* Map Inspection Card (OpenSkiMap Runs/Lifts/Spots, Squad Riders, Meetup Pins) */}
      {activeTab === 'map' && (
        <MapInspectCard
          mountainName={activeMountain.name}
          unitSystem={unitSystem}
          isSignedIn={Boolean(session)}
          selectedOsmFeature={selectedOsmFeature}
          selectedMember={selectedMember}
          selectedMeetupPin={selectedMeetupPin}
          onClose={() => {
            setSelectedOsmFeature(null);
            setSelectedMemberId(null);
            setSelectedMeetupPinId(null);
          }}
          onRouteHere={(lngLat, label, elev) => {
            setDestinationPoint({ label, lngLat, elevationM: elev });
            setActiveTab('route');
            setSelectedOsmFeature(null);
          }}
          onSetOrigin={(lngLat, label, elev) => {
            setOriginPoint({ label, lngLat, elevationM: elev });
            setActiveTab('route');
            setSelectedOsmFeature(null);
          }}
          onAddViaStop={(lngLat, label, elev) => {
            setViaPoint({ label, lngLat, elevationM: elev });
            setActiveTab('route');
            setSelectedOsmFeature(null);
          }}
          onMeetHere={(lngLat, label, elev) => {
            if (!session) {
              setAuthDialogOpen(true);
              return;
            }
            if (squad.activeGroupId) {
              void squad.sendPinMessage({
                label,
                lat: lngLat[1],
                lng: lngLat[0],
                elev: elev ?? null,
              });
            }
            setSelectedOsmFeature(null);
          }}
          onInterceptFriend={(friendId) => {
            setSelectedFriendId(friendId);
            setInterceptMode(true);
            setActiveTab('route');
            setSelectedMemberId(null);
          }}
          onOpenAuth={() => setAuthDialogOpen(true)}
        />
      )}

      {/* Floating Walkie-Talkie PTT Pill (bottom-left when radio tuned on & on Map) */}
      <WalkieTalkieBar
        visible={Boolean(
          session && squad.activeGroupId && walkie.radioEnabled && activeTab === 'map',
        )}
        squadName={squad.groupState?.group.name}
        isTalking={walkie.isTalking}
        micLevel={walkie.micLevel}
        incomingSpeaker={walkie.incomingSpeaker}
        onStartTalking={walkie.startTalking}
        onStopTalking={walkie.stopTalking}
        onToggleRadio={walkie.toggleRadio}
      />

      <TweaksBar
        visible={tweaksVisible}
        theme={theme}
        is3D={is3D}
        unitSystem={unitSystem}
        showOnlineTerrain={!offlineMode}
        offlineMode={offlineMode}
        onToggleTheme={() =>
          setBasemapMode((m) => (m === 'night' ? 'topo' : 'night'))
        }
        onToggle3D={() => setIs3D((v) => !v)}
        onToggleUnits={handleToggleUnits}
        onToggleOnlineTerrain={() => setOfflineMode((v) => !v)}
        onToggleOfflineMode={handleToggleOfflineMode}
        onClose={() => setTweaksVisible(false)}
      />

      {/* Bottom 4-Pillar Dock */}
      <BottomDock
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadGroupCount={unreadGroupCount}
      />

      {/* Native <dialog> Modals */}
      <AuthDialog
        open={authDialogOpen}
        initialReferralCode={pendingRefCode}
        onClose={() => setAuthDialogOpen(false)}
        onAuthenticated={(newSession) => {
          setSession(newSession);
          setAuthDialogOpen(false);
          window.localStorage.removeItem(PENDING_REFERRAL_KEY);
          setPendingRefCode(null);
        }}
      />

      {session && (
        <AccountReferralsModal
          open={accountModalOpen}
          session={session}
          onClose={() => setAccountModalOpen(false)}
          onUpdated={(updatedProfile: AlpineProfile) => {
            setSession((prev) => (prev ? { ...prev, profile: updatedProfile } : null));
          }}
          onSignedOut={() => {
            setSession(null);
            setAccountModalOpen(false);
          }}
        />
      )}

      <SosDialog
        open={sosOpen}
        payload={sosPayload}
        unitSystem={unitSystem}
        countryCode={activeMountain.countryCode}
        emergencyContact={session?.profile.emergency_contact}
        hasActiveSquad={Boolean(session && squad.activeGroupId)}
        onShareToSquad={() => {
          if (!sosPayload || !squad.activeGroupId) return;
          void squad.sendPinMessage({
            label: `SOS: ${sosPayload.resortName}`,
            lat: sosPayload.lat,
            lng: sosPayload.lng,
            elev: sosPayload.elevationM,
            note: `Emergency coordinates: ${sosPayload.formattedCoords}`,
          });
        }}
        onClose={() => setSosOpen(false)}
      />

      <DownloadAppsDialog
        open={downloadsOpen}
        onClose={() => {
          setDownloadsOpen(false);
          if (typeof window !== 'undefined' && /^\/downloads?\/?$/i.test(window.location.pathname)) {
            window.history.replaceState({}, '', '/');
          }
        }}
      />
    </main>
  );
}
