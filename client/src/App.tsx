import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildSosPayload,
  predictHeadingIntent,
  type GroupMember,
  type MeetupPin,
  type ResortGraph,
  type RoutePreferences,
  type SosPayload,
  type TrackPoint,
} from '@alpinesync/core';
import type { AddAttractionSaveInput } from './components/AddAttractionDialog';
import { AlpineLegendBar } from './components/AlpineLegendBar';
import { BottomDock, type NavTab } from './components/BottomDock';
import { CompassControl } from './components/CompassControl';
import { CopilotLauncherButton } from './components/CopilotLauncherButton';
import type { BeforeInstallPromptEvent } from './components/DownloadAppsDialog';
import { MeetupToast } from './components/MeetupToast';
import type { RoutePointSelection } from './components/RouteDrawer';
import { TopBar, type ActiveMountainInfo, type BasemapMode } from './components/TopBar';
import { TurnByTurnBanner } from './components/TurnByTurnBanner';
import { useAttractions } from './hooks/useAttractions';
import { useAutoEmergency } from './hooks/useAutoEmergency';
import { useCommunityChannels } from './hooks/useCommunityChannels';
import { useDeviceCompass } from './hooks/useDeviceCompass';
import { useSquadRealtime } from './hooks/useSquadRealtime';
import { useUserLocation } from './hooks/useUserLocation';
import { useVoiceGuidance } from './hooks/useVoiceGuidance';
import { useWalkieTalkie } from './hooks/useWalkieTalkie';
import { useAlpineCopilot } from './hooks/useAlpineCopilot';
import { createShareSession } from './lib/api';
import { type MountainAttraction } from './lib/communityService';
import type {
  CopilotAction as CopilotToolAction,
  CopilotContextSnapshot,
} from './lib/copilotTools';
import { findNearestOsmTrailName } from './lib/emergencyEngine';
import { rankPotentialPowderRuns, type AttractionMapItem } from './lib/powderEngine';
import { computeLiveRouteProgress } from './lib/routeProgress';
import type { TrailDifficultyFilter } from './lib/alpineEnhancements';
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
  hapticImpact,
  hapticNotification,
  hapticSelection,
  hideNativeSplashScreen,
  subscribeNativeAppLifecycle,
  subscribeNativeNetwork,
  syncNativeStatusBar,
  type NativeNetworkState,
} from './lib/nativeBridge';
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
  searchGlobalMountains,
  WORLD_SKI_DESTINATIONS,
  type GlobalMountainSearchResult,
  type WorldSkiDestination,
} from './lib/openSkiMapService';
import {
  loadRenderProfile,
  saveRenderProfile,
  type RenderQualityProfile,
} from './lib/renderProfile';
import type { RenderEngineTelemetry } from './lib/frameMonitor';
import { computeSheetMapPadding, type SheetSize } from './lib/sheetDetents';
import { getSupabase, hasLikelyAuthSession } from './lib/supabase';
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

const SpectatorView = lazy(() =>
  import('./pages/SpectatorView').then((m) => ({ default: m.SpectatorView })),
);
const RouteDrawer = lazy(() =>
  import('./components/RouteDrawer').then((m) => ({ default: m.RouteDrawer })),
);
const SquadDrawer = lazy(() =>
  import('./components/SquadDrawer').then((m) => ({ default: m.SquadDrawer })),
);
const MountainDrawer = lazy(() =>
  import('./components/MountainDrawer').then((m) => ({ default: m.MountainDrawer })),
);
const MapInspectCard = lazy(() =>
  import('./components/MapInspectCard').then((m) => ({ default: m.MapInspectCard })),
);
const AuthDialog = lazy(() =>
  import('./components/AuthDialog').then((m) => ({ default: m.AuthDialog })),
);
const AccountReferralsModal = lazy(() =>
  import('./components/AccountReferralsModal').then((m) => ({
    default: m.AccountReferralsModal,
  })),
);
const SosDialog = lazy(() =>
  import('./components/SosDialog').then((m) => ({ default: m.SosDialog })),
);
const DownloadAppsDialog = lazy(() =>
  import('./components/DownloadAppsDialog').then((m) => ({
    default: m.DownloadAppsDialog,
  })),
);
const TweaksBar = lazy(() =>
  import('./components/TweaksBar').then((m) => ({ default: m.TweaksBar })),
);
const WalkieTalkieBar = lazy(() =>
  import('./components/WalkieTalkieBar').then((m) => ({ default: m.WalkieTalkieBar })),
);
const AutoEmergencyBannerCard = lazy(() =>
  import('./components/AutoEmergencyBanner').then((m) => ({
    default: m.AutoEmergencyBannerCard,
  })),
);
const AutoEmergencyOverlay = lazy(() =>
  import('./components/AutoEmergencyBanner').then((m) => ({
    default: m.AutoEmergencyOverlay,
  })),
);
const AddAttractionDialog = lazy(() =>
  import('./components/AddAttractionDialog').then((m) => ({
    default: m.AddAttractionDialog,
  })),
);
const AlpineCopilotPanel = lazy(() =>
  import('./components/AlpineCopilotPanel').then((m) => ({
    default: m.AlpineCopilotPanel,
  })),
);
const LiveSkiCockpitPill = lazy(() =>
  import('./components/LiveSkiCockpitPill').then((m) => ({
    default: m.LiveSkiCockpitPill,
  })),
);

const PENDING_REFERRAL_KEY = 'alpinesync:pending_referral';
const SQUAD_ROUTES_KEY = 'alpinesync:squad_auto_routes_v1';
const SQUAD_HEATMAP_KEY = 'alpinesync:squad_heatmap_v1';
const POWDER_RUNS_KEY = 'alpinesync:show_powder_runs';
const ATTRACTIONS_KEY = 'alpinesync:show_attractions';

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

function buildPlaceholderMountainGraph(mountain: ActiveMountainInfo): ResortGraph {
  const [lng, lat] = mountain.center;
  return {
    summary: {
      id: mountain.id,
      name: mountain.name,
      region: mountain.region,
      country: mountain.country,
      continent: 'EU',
      center: mountain.center,
      bounds: [lng - 0.055, lat - 0.04, lng + 0.055, lat + 0.04],
      baseElevationM: mountain.baseElevationM,
      summitElevationM: mountain.summitElevationM,
      patrolPhone: '',
      timezone: mountain.timezone ?? 'Europe/Zurich',
      liftCount: 0,
      pisteCount: 0,
      packSizeKb: 0,
    },
    nodes: [],
    edges: [],
    pois: [],
    webcams: [],
    weather: [],
    peaks: [],
  };
}

export function App() {
  const shareMatch =
    typeof window !== 'undefined' ? window.location.pathname.match(/^\/share\/([^/]+)$/) : null;
  if (shareMatch && shareMatch[1]) {
    return (
      <Suspense fallback={null}>
        <SpectatorView token={decodeURIComponent(shareMatch[1])} />
      </Suspense>
    );
  }

  return <MainExperience />;
}

function MainExperience() {
  const [basemapMode, setBasemapMode] = useState<BasemapMode>('topo');
  const [is3D, setIs3D] = useState(true);
  const [showSlopeAngle, setShowSlopeAngle] = useState(false);
  const [sunHourLocal, setSunHourLocal] = useState<number | null>(null);
  const [trailDifficultyFilter, setTrailDifficultyFilter] = useState<TrailDifficultyFilter>('all');
  const [cameraPitchDeg, setCameraPitchDeg] = useState(54);
  const [pitchOverride, setPitchOverride] = useState<{ pitch: number; seq: number } | null>(null);
  const [flyoverFeature, setFlyoverFeature] = useState<{
    id: string;
    coordinates: [number, number][];
  } | null>(null);
  const [isFlyingOver, setIsFlyingOver] = useState(false);
  const [demUserElevationM, setDemUserElevationM] = useState<number | null>(null);
  const [mountainInitialSubTab, setMountainInitialSubTab] = useState<
    'weather' | 'peaks' | 'runs' | 'offline'
  >('weather');
  const [compassMode, setCompassMode] = useState<CompassMode>(() => loadCompassMode());
  const [mapBearingDeg, setMapBearingDeg] = useState(0);
  const [compassPanelOpen, setCompassPanelOpen] = useState(false);
  const [searchTrigger, setSearchTrigger] = useState(0);
  const [offlineMode, setOfflineMode] = useState(false);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => loadUnitSystem());
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [renderProfile, setRenderProfile] = useState<RenderQualityProfile>(() => loadRenderProfile());
  const [engineInfo, setEngineInfo] = useState<RenderEngineTelemetry | null>(null);
  const [isAppActive, setIsAppActive] = useState(true);
  const [networkState, setNetworkState] = useState<NativeNetworkState>({
    connected: true,
    connectionType: 'wifi',
    saveData: false,
  });
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [tweaksVisible, setTweaksVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('tweaks') === '1';
  });

  // Active mountain (defaults to Zermatt-Cervinia, dynamically updates anywhere on Earth)
  const [activeMountain, setActiveMountain] = useState<ActiveMountainInfo>(() =>
    destinationToMountain(WORLD_SKI_DESTINATIONS[0]),
  );
  const fallbackGraph = useMemo(
    () => buildPlaceholderMountainGraph(activeMountain),
    [activeMountain],
  );

  // Auth & Referral Boot
  const [session, setSession] = useState<AuthSession | null>(null);
  const [pendingRefCode, setPendingRefCode] = useState<string | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' && /^\/downloads?\/?$/i.test(window.location.pathname),
  );
  const [sosOpen, setSosOpen] = useState(false);
  const [sosSafetyFocusOpen, setSosSafetyFocusOpen] = useState(false);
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
    if (!hasLikelyAuthSession()) return;
    let active = true;
    let oauthSyncInFlight = false;
    let lastSyncedUid: string | null = null;
    let authUnsub: (() => void) | null = null;

    void restoreSession().then((restored) => {
      if (active && restored) {
        lastSyncedUid = restored.profile.supabase_auth_uid;
        setSession(restored);
      }
    });

    void getSupabase()
      .then((sb) => {
        if (!active) return;
        const { data: authSub } = sb.auth.onAuthStateChange((event, sbSession) => {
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
        authUnsub = () => authSub.subscription.unsubscribe();
      })
      .catch(() => undefined);

    return () => {
      active = false;
      authUnsub?.();
    };
  }, []);

  // Sync theme attribute & native StatusBar
  const theme: 'light' | 'dark' = basemapMode === 'night' ? 'dark' : 'light';
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    syncNativeStatusBar(theme, basemapMode === 'satellite');
  }, [theme, basemapMode]);

  // Capture PWA beforeinstallprompt early & fallback-hide native SplashScreen
  useEffect(() => {
    const onBeforeInstall = (ev: Event) => {
      ev.preventDefault();
      setDeferredInstallPrompt(ev as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    const splashTimer = window.setTimeout(() => {
      hideNativeSplashScreen();
    }, 1800);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.clearTimeout(splashTimer);
    };
  }, []);

  // Subscribe to native Capacitor network status
  useEffect(() => subscribeNativeNetwork(setNetworkState), []);

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Navigation & Map State
  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [sheetSize, setSheetSize] = useState<SheetSize>('default');

  const handleSelectTab = useCallback((nextTab: NavTab) => {
    setActiveTab(nextTab);
    setSheetSize('default');
    setCompassPanelOpen(false);
    if (nextTab !== 'map') {
      setCopilotOpen(false);
    }
  }, []);

  // Squad Realtime & Walkie-Talkie PTT
  const squad = useSquadRealtime(session, {
    isActiveForeground: isAppActive,
    isDrawerOpen: activeTab === 'group',
  });
  const walkie = useWalkieTalkie({
    groupId: squad.activeGroupId,
    session,
    onPersistVoice: squad.sendVoiceMessage,
  });

  // Always-On Personal GPS Position (independent of squad sharing)
  const userLocation = useUserLocation({
    fallbackElevationM: activeMountain.baseElevationM,
    onLocateFocus: (pos) => {
      hapticImpact('light');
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

  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(
    null,
  );
  const [pickMode, setPickMode] = useState<'origin' | 'via' | 'destination' | 'meetup' | 'attraction' | null>(null);
  const [selectedOsmFeature, setSelectedOsmFeature] = useState<OsmInspectFeature | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedMeetupPinId, setSelectedMeetupPinId] = useState<string | null>(null);
  const [selectedAttractionId, setSelectedAttractionId] = useState<string | null>(null);
  const [addAttractionOpen, setAddAttractionOpen] = useState(false);
  const [editingAttraction, setEditingAttraction] = useState<MountainAttraction | null>(null);
  const [addAttractionCoords, setAddAttractionCoords] = useState<{
    lat: number;
    lng: number;
    elevationM: number;
  } | null>(null);
  const [showPowderRuns, setShowPowderRuns] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(POWDER_RUNS_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [showAttractions, setShowAttractions] = useState<boolean>(() => {
    try {
      const v = window.localStorage.getItem(ATTRACTIONS_KEY);
      return v === null ? true : v !== 'false';
    } catch {
      return true;
    }
  });
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotAutoStartVoice, setCopilotAutoStartVoice] = useState(false);
  const [copilotSheetSize, setCopilotSheetSize] = useState<SheetSize>('default');
  const pendingCopilotRouteRef = useRef(false);

  const [mountainWeather, setMountainWeather] = useState<MountainWeatherReport | null>(null);
  const [dismissedPinId, setDismissedPinId] = useState<string | null>(null);
  const [unreadGroupCount, setUnreadGroupCount] = useState(0);
  const lastSeenMsgCountRef = useRef<number>(0);
  const backSafetyActionRef = useRef<(() => boolean) | null>(null);

  // Native App Lifecycle, Android Back Button & alpinesync:// Deep Links
  useEffect(() => {
    return subscribeNativeAppLifecycle({
      onStateChange: setIsAppActive,
      onBackButton: () => {
        if (backSafetyActionRef.current?.()) {
          return;
        }
        if (sosOpen) {
          setSosOpen(false);
          return;
        }
        if (downloadsOpen) {
          setDownloadsOpen(false);
          return;
        }
        if (accountModalOpen) {
          setAccountModalOpen(false);
          return;
        }
        if (authDialogOpen) {
          setAuthDialogOpen(false);
          return;
        }
        if (compassPanelOpen) {
          setCompassPanelOpen(false);
          return;
        }
        if (selectedOsmFeature || selectedMemberId || selectedMeetupPinId || selectedAttractionId) {
          setSelectedOsmFeature(null);
          setSelectedMemberId(null);
          setSelectedMeetupPinId(null);
          setSelectedAttractionId(null);
          return;
        }
        if (activeTab !== 'map') {
          setActiveTab('map');
        }
      },
      onUrlOpen: (url) => {
        try {
          const parsed = new URL(url);
          const ref = parsed.searchParams.get('ref')?.trim();
          if (ref) {
            window.localStorage.setItem(PENDING_REFERRAL_KEY, ref);
            setPendingRefCode(ref);
            if (!session) setAuthDialogOpen(true);
            return;
          }
          const shareSeg = parsed.pathname.match(/\/share\/([^/]+)/);
          if (shareSeg?.[1]) {
            window.history.pushState({}, '', `/share/${shareSeg[1]}`);
            window.location.reload();
          }
        } catch {
          // Ignore malformed deep link
        }
      },
    });
  }, [
    sosOpen,
    downloadsOpen,
    accountModalOpen,
    authDialogOpen,
    compassPanelOpen,
    selectedOsmFeature,
    selectedMemberId,
    selectedMeetupPinId,
    activeTab,
    session,
  ]);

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
  const [viewportRailStations, setViewportRailStations] = useState<
    Array<{
      id: string;
      name: string;
      subclass: string;
      lng: number;
      lat: number;
      elevationM?: number;
    }>
  >([]);
  const [offlinePacks, setOfflinePacks] = useState<OfflineMountainPackMeta[]>([]);
  const [activeOfflinePack, setActiveOfflinePack] = useState<OfflineMountainPack | null>(null);
  const [savingOfflinePack, setSavingOfflinePack] = useState(false);
  const latestWeatherRef = useRef<MountainWeatherReport | null>(null);

  useEffect(() => {
    setMountainWeather(null);
    latestWeatherRef.current = null;
  }, [activeMountain.id]);

  useEffect(() => {
    if (!(showPowderRuns || activeTab === 'mountain') || mountainWeather) {
      return;
    }
    let cancelled = false;
    void fetchMountainWeatherWithStatus(
      activeMountain.center[1],
      activeMountain.center[0],
      activeMountain.baseElevationM,
      activeMountain.summitElevationM,
    )
      .then((outcome) => {
        if (!cancelled && outcome.data) {
          latestWeatherRef.current = outcome.data;
          setMountainWeather(outcome.data);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    showPowderRuns,
    activeTab,
    mountainWeather,
    activeMountain.center,
    activeMountain.baseElevationM,
    activeMountain.summitElevationM,
  ]);

  const attractionsState = useAttractions(activeMountain.name, {
    enabled:
      showAttractions ||
      activeTab === 'mountain' ||
      addAttractionOpen ||
      Boolean(selectedAttractionId),
    realtimeEnabled:
      Boolean(session?.profile) ||
      activeTab === 'mountain' ||
      addAttractionOpen ||
      Boolean(selectedAttractionId),
    selectedAttractionId,
    sessionToken: session?.token ?? null,
  });

  const channelsState = useCommunityChannels(activeMountain.name, {
    enabled: activeTab === 'group',
    sessionToken: session?.token ?? null,
  });

  const powderRuns = useMemo(
    () => rankPotentialPowderRuns(osmGraph, mountainWeather, activeMountain.center[1], 25),
    [osmGraph, mountainWeather, activeMountain.center],
  );

  const attractionMapItems = useMemo<AttractionMapItem[]>(
    () =>
      attractionsState.attractions.map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        visibility: a.visibility,
        lat: a.lat,
        lng: a.lng,
        elevation_m: a.elevation_m ?? activeMountain.baseElevationM,
        kicker_size: a.kicker_size,
        snow_condition: a.snow_condition,
        chat_enabled: a.chat_enabled,
      })),
    [attractionsState.attractions, activeMountain.baseElevationM],
  );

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
            elevationM:
              demUserElevationM !== null &&
              Math.abs(userPosition.elevationM - activeMountain.baseElevationM) <= 1
                ? demUserElevationM
                : userPosition.elevationM,
            bearingDeg:
              userPosition.speedKmh >= 4
                ? userPosition.bearingDeg
                : (compass.magnetometerHeadingDeg ?? userPosition.bearingDeg),
          }
        : null,
    [userPosition, compass.magnetometerHeadingDeg, demUserElevationM, activeMountain.baseElevationM],
  );

  const liveRouteProgress = useMemo(() => {
    if (!activeRoute?.found || activeRoute.steps.length === 0 || !fusedUserPosition) {
      return null;
    }
    return computeLiveRouteProgress(activeRoute, activeStepIndex, [
      fusedUserPosition.lng,
      fusedUserPosition.lat,
    ]);
  }, [activeRoute, activeStepIndex, fusedUserPosition]);

  useEffect(() => {
    if (!liveRouteProgress || liveRouteProgress.shouldAdvanceToStep === null) return;
    const nextIdx = liveRouteProgress.shouldAdvanceToStep;
    setActiveStepIndex(nextIdx);
    const nextStep = activeRoute?.steps[nextIdx];
    if (nextStep) {
      const spoken = nextStep.nextHint
        ? `${nextStep.instruction}. ${nextStep.nextHint}`
        : nextStep.instruction;
      voice.speak(spoken);
    }
  }, [liveRouteProgress, activeRoute, voice]);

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

  const handleToggleUnits = useCallback(() => {
    setUnitSystem((prev) => {
      const next = prev === 'metric' ? 'imperial' : 'metric';
      saveUnitSystem(next);
      return next;
    });
  }, []);

  const handleSelectDestination = useCallback((dest: WorldSkiDestination) => {
    setActiveMountain(destinationToMountain(dest));
    setFocusTarget({ lng: dest.center[0], lat: dest.center[1], zoom: 13.4 });
    setSelectedOsmFeature(null);
    setActiveRoute(null);
    setInterceptResult(null);
  }, []);

  const handleSelectGlobalResult = useCallback((res: GlobalMountainSearchResult) => {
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
  }, []);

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
    hapticNotification('success');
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
      } else if (pickMode === 'attraction') {
        setAddAttractionCoords({ lat: loc.lat, lng: loc.lng, elevationM: loc.elevationM });
        setAddAttractionOpen(true);
      }
      setPickMode(null);
      setSheetSize('default');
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

  const handleChangeRenderProfile = useCallback((next: RenderQualityProfile) => {
    hapticSelection();
    setRenderProfile(next);
    saveRenderProfile(next);
  }, []);

  const autoEmergency = useAutoEmergency({
    activeMountain,
    userPosition,
    osmGraph,
    squadGroupState: squad.groupState,
    selfUserId: session?.profile.id ?? null,
    hasActiveSquad: Boolean(session && squad.activeGroupId),
    renderProfile,
    onChangeRenderProfile: handleChangeRenderProfile,
    onOpenSosWithPayload: (payload) => {
      setSosPayload(payload);
      setSosSafetyFocusOpen(false);
      setSosOpen(true);
    },
    onShareSosPinToSquad: (payload) => {
      if (!squad.activeGroupId) return;
      void squad.sendPinMessage({
        label: `SOS: ${payload.resortName}`,
        lat: payload.lat,
        lng: payload.lng,
        elev: payload.elevationM,
        note: `Automatic SOS check-in expired: ${payload.formattedCoords}`,
      });
    },
    onShareLowBatteryPinToSquad: (lat, lng, elev, levelPct) => {
      if (!squad.activeGroupId) return;
      void squad.sendPinMessage({
        label: `Low Battery (${levelPct}%): ${activeMountain.name}`,
        lat,
        lng,
        elev,
        note: 'Automated last-known position beacon before power reserve.',
      });
    },
  });

  backSafetyActionRef.current = () => {
    if (autoEmergency.strobeActive) {
      autoEmergency.stopStrobe();
      return true;
    }
    if (autoEmergency.activeCheckIn) {
      autoEmergency.acknowledgeOk();
      return true;
    }
    return false;
  };

  const handleOpenSos = useCallback(
    (focusSafety = false) => {
      hapticNotification('warning');
      const lng = userPosition?.lng ?? activeMountain.center[0];
      const lat = userPosition?.lat ?? activeMountain.center[1];
      const elev = userPosition?.elevationM ?? activeMountain.baseElevationM;
      const nearestTrailName = findNearestOsmTrailName(osmGraph, lng, lat);
      const payload = buildSosPayload(null, lng, lat, elev, {
        countryCode: activeMountain.countryCode,
        stationName: activeMountain.name,
        nearestTrailName,
      });
      setSosPayload({ ...payload, resortName: activeMountain.name });
      setSosSafetyFocusOpen(focusSafety);
      setSosOpen(true);
    },
    [
      userPosition?.lng,
      userPosition?.lat,
      userPosition?.elevationM,
      activeMountain.center,
      activeMountain.baseElevationM,
      activeMountain.countryCode,
      activeMountain.name,
      osmGraph,
    ],
  );

  // PWA & deep-link shortcut handling (?copilot=1, ?copilot=voice, ?sos=1)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const copilotParam = params.get('copilot');
    const sosParam = params.get('sos');
    if (!copilotParam && !sosParam) return;

    if (copilotParam === 'voice') {
      setCopilotAutoStartVoice(true);
      setCopilotOpen(true);
      params.delete('copilot');
    } else if (copilotParam === '1' || copilotParam === 'true') {
      setCopilotAutoStartVoice(false);
      setCopilotOpen(true);
      params.delete('copilot');
    }
    if (sosParam === '1' || sosParam === 'true') {
      handleOpenSos(false);
      params.delete('sos');
    }
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, [handleOpenSos]);

  const prefetchedChunksRef = useRef(false);
  const handleMapReady = useCallback(() => {
    hideNativeSplashScreen();
    if (prefetchedChunksRef.current || typeof window === 'undefined') return;
    prefetchedChunksRef.current = true;
    const warmChunks = () => {
      void import('./components/RouteDrawer');
      void import('./components/SquadDrawer');
      void import('./components/MountainDrawer');
      void import('./components/MapInspectCard');
      void import('./components/SosDialog');
    };
    const ric = (
      window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    if (typeof ric === 'function') {
      ric(warmChunks, { timeout: 1500 });
    } else {
      window.setTimeout(warmChunks, 600);
    }
  }, []);

  const handleUserManualRotate = useCallback(() => {
    setCompassMode('free');
    saveCompassMode('free');
  }, []);

  const handleSelectOsmFeature = useCallback((feat: OsmInspectFeature) => {
    setSelectedOsmFeature(feat);
    setSelectedMemberId(null);
    setSelectedMeetupPinId(null);
    setSelectedAttractionId(null);
    setCompassPanelOpen(false);
  }, []);

  const handleLongPressMapLocation = useCallback(
    (loc: { lng: number; lat: number; elevationM: number }) => {
      setSelectedOsmFeature({
        id: `dropped-pin-${Date.now()}`,
        kind: 'spot',
        name: 'Dropped Pin',
        minElevationM: loc.elevationM,
        maxElevationM: loc.elevationM,
        coordinates: [[loc.lng, loc.lat]],
        center: [loc.lng, loc.lat],
        properties: { subclass: 'viewpoint', droppedPin: true },
      });
      setSelectedMemberId(null);
      setSelectedMeetupPinId(null);
      setSelectedAttractionId(null);
      setCompassPanelOpen(false);
    },
    [],
  );

  const handleSelectMember = useCallback((memberId: string) => {
    setSelectedMemberId(memberId);
    setSelectedOsmFeature(null);
    setSelectedMeetupPinId(null);
    setSelectedAttractionId(null);
    setCompassPanelOpen(false);
  }, []);

  const handleSelectAttraction = useCallback(
    (attractionId: string) => {
      const attr = attractionsState.attractions.find((a) => a.id === attractionId);
      setSelectedAttractionId(attractionId);
      setSelectedOsmFeature(null);
      setSelectedMemberId(null);
      setSelectedMeetupPinId(null);
      setCompassPanelOpen(false);
      setActiveTab('map');
      if (attr) {
        setFocusTarget({ lng: attr.lng, lat: attr.lat, zoom: 15 });
      }
    },
    [attractionsState.attractions],
  );

  const handleSelectPowderRun = useCallback(
    (edgeId: string) => {
      const run = powderRuns.find((r) => r.edgeId === edgeId);
      if (!run) return;
      setSelectedOsmFeature({
        id: run.edgeId,
        kind: 'run',
        name: run.name,
        difficulty: run.difficulty,
        minElevationM: Math.round(run.topElevationM - run.verticalDropM),
        maxElevationM: Math.round(run.topElevationM),
        coordinates: run.coordinates,
        center: run.center,
        properties: {},
      });
      setSelectedMemberId(null);
      setSelectedMeetupPinId(null);
      setSelectedAttractionId(null);
      setCompassPanelOpen(false);
      setActiveTab('map');
      setFocusTarget({ lng: run.center[0], lat: run.center[1], zoom: 14.5 });
    },
    [powderRuns],
  );

  const handleTogglePowderRuns = useCallback(() => {
    setShowPowderRuns((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(POWDER_RUNS_KEY, String(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleToggleAttractions = useCallback(() => {
    setShowAttractions((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(ATTRACTIONS_KEY, String(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const localMountainFeatures = useMemo(() => {
    const items: Array<{
      id: string;
      name: string;
      kind: 'run' | 'lift' | 'peak' | 'spot' | 'attraction';
      subtitle?: string;
      difficulty?: string;
      lngLat: [number, number];
      elevationM?: number;
    }> = [];
    const seen = new Set<string>();
    for (const edge of osmGraph.edges) {
      if (items.length >= 180) break;
      const cleanName = edge.name?.trim();
      if (!cleanName) continue;
      const key = `${edge.kind}:${cleanName.toLowerCase()}`;
      if (seen.has(key)) continue;
      if (!edge.coordinates || edge.coordinates.length === 0) continue;
      seen.add(key);
      const midpoint = edge.coordinates[Math.floor(edge.coordinates.length / 2)];
      const fromNode = osmGraph.nodeMap.get(edge.fromNodeId);
      const toNode = osmGraph.nodeMap.get(edge.toNodeId);
      const topElev =
        fromNode && toNode
          ? Math.round(Math.max(fromNode.elevationM, toNode.elevationM))
          : undefined;
      items.push({
        id: edge.featureId || edge.id,
        name: cleanName,
        kind: edge.kind === 'lift' ? 'lift' : 'run',
        subtitle:
          edge.kind === 'lift'
            ? edge.liftType || 'Lift'
            : edge.difficulty
              ? `${edge.difficulty} run`
              : 'Ski run',
        difficulty: edge.difficulty,
        lngLat: midpoint,
        elevationM: edge.elevationDeltaM && topElev && topElev > 0 ? topElev : undefined,
      });
    }
    for (const peak of viewportPeaks) {
      const cleanName = peak.name?.trim();
      if (!cleanName) continue;
      const key = `peak:${cleanName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: peak.id,
        name: cleanName,
        kind: 'peak',
        subtitle: `${peak.cardinal} · ${peak.distanceKm.toFixed(1)} km`,
        lngLat: [peak.lng, peak.lat],
        elevationM: peak.elevationM,
      });
    }
    for (const station of viewportRailStations) {
      const cleanName = station.name.trim();
      if (!cleanName) continue;
      const key = `station:${cleanName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: station.id,
        name: cleanName,
        kind: 'spot',
        subtitle: station.subclass === 'halt' ? 'Cog Rail Stop' : 'Rail Station',
        lngLat: [station.lng, station.lat],
        elevationM: station.elevationM,
      });
    }
    for (const attr of attractionsState.attractions) {
      if (items.length >= 220) break;
      const cleanTitle = attr.title.trim();
      if (!cleanTitle) continue;
      items.push({
        id: attr.id,
        name: cleanTitle,
        kind: 'attraction',
        subtitle: attr.snow_condition || attr.kicker_size || attr.category.replace(/_/g, ' '),
        difficulty: attr.difficulty ?? undefined,
        lngLat: [attr.lng, attr.lat],
        elevationM: attr.elevation_m ?? undefined,
      });
    }
    return items;
  }, [osmGraph, viewportPeaks, viewportRailStations, attractionsState.attractions]);

  const handleSelectLocalFeature = useCallback(
    (feat: {
      id: string;
      name: string;
      kind: 'run' | 'lift' | 'peak' | 'spot' | 'attraction';
      subtitle?: string;
      difficulty?: string;
      lngLat: [number, number];
      elevationM?: number;
    }) => {
      setFocusTarget({ lng: feat.lngLat[0], lat: feat.lngLat[1], zoom: 14.5 });
      setActiveTab('map');
      setCompassPanelOpen(false);
      setSelectedMemberId(null);
      setSelectedMeetupPinId(null);
      setSelectedAttractionId(null);

      if (feat.kind === 'attraction') {
        setSelectedAttractionId(feat.id);
        setSelectedOsmFeature(null);
      } else if (feat.kind === 'run' || feat.kind === 'lift') {
        const edge = osmGraph.edges.find(
          (e) =>
            (e.featureId || e.id) === feat.id &&
            (e.kind === 'lift' ? 'lift' : 'run') === feat.kind,
        );
        const fromNode = edge ? osmGraph.nodeMap.get(edge.fromNodeId) : undefined;
        const toNode = edge ? osmGraph.nodeMap.get(edge.toNodeId) : undefined;
        const minElev =
          fromNode && toNode
            ? Math.round(Math.min(fromNode.elevationM, toNode.elevationM))
            : feat.elevationM;
        const maxElev =
          fromNode && toNode
            ? Math.round(Math.max(fromNode.elevationM, toNode.elevationM))
            : feat.elevationM;
        setSelectedOsmFeature({
          id: feat.id,
          kind: feat.kind,
          name: feat.name,
          difficulty: edge?.difficulty ?? feat.difficulty,
          liftType: edge?.liftType,
          minElevationM: minElev,
          maxElevationM: maxElev,
          coordinates: edge?.coordinates ?? [feat.lngLat],
          center: feat.lngLat,
          properties: {},
        });
      } else if (feat.kind === 'spot') {
        const stationMatch = viewportRailStations.find((s) => s.id === feat.id);
        setSelectedOsmFeature({
          id: feat.id,
          kind: 'spot',
          name: feat.name,
          minElevationM: feat.elevationM,
          maxElevationM: feat.elevationM,
          coordinates: [feat.lngLat],
          center: feat.lngLat,
          properties: {
            subclass: stationMatch?.subclass || 'rail_station',
            _isRailStation: true,
          },
        });
      } else {
        setSelectedOsmFeature(null);
      }
    },
    [osmGraph, viewportRailStations],
  );

  const handleToggle3D = useCallback(() => setIs3D((v) => !v), []);
  const handleToggleSlopeAngle = useCallback(() => setShowSlopeAngle((v) => !v), []);
  const handleOpenSosDefault = useCallback(() => handleOpenSos(false), [handleOpenSos]);
  const handleOpenAuth = useCallback(() => setAuthDialogOpen(true), []);
  const handleOpenAccount = useCallback(() => setAccountModalOpen(true), []);
  const handleToggleCompassPanel = useCallback(() => setCompassPanelOpen((v) => !v), []);
  const handleCycleCompassWithHaptic = useCallback(() => {
    hapticSelection();
    handleCycleCompassMode();
  }, [handleCycleCompassMode]);
  const handleSelectCompassWithHaptic = useCallback(
    (mode: CompassMode) => {
      hapticSelection();
      handleSelectCompassMode(mode);
    },
    [handleSelectCompassMode],
  );
  const handleResetNorth = useCallback(
    () => handleSelectCompassMode('north-up'),
    [handleSelectCompassMode],
  );
  const handleRecenterMountain = useCallback(
    () =>
      setFocusTarget({
        lng: activeMountain.center[0],
        lat: activeMountain.center[1],
        zoom: 13.3,
      }),
    [activeMountain.center],
  );
  const handleDockSelectTab = useCallback(
    (tab: NavTab) => {
      hapticSelection();
      handleSelectTab(tab);
    },
    [handleSelectTab],
  );

  const selectedMember = useMemo(
    () => mapMembers.find((m) => m.id === selectedMemberId) ?? null,
    [mapMembers, selectedMemberId],
  );

  const selectedMeetupPin = useMemo(
    () => mapMeetupPins.find((p) => p.id === selectedMeetupPinId) ?? null,
    [mapMeetupPins, selectedMeetupPinId],
  );

  const selectedAttraction = useMemo(
    () => attractionsState.attractions.find((a) => a.id === selectedAttractionId) ?? null,
    [attractionsState.attractions, selectedAttractionId],
  );

  const selectedPowderInfo = useMemo(() => {
    if (!selectedOsmFeature || selectedOsmFeature.kind !== 'run') return null;
    return (
      powderRuns.find(
        (r) => r.edgeId === selectedOsmFeature.id || r.name === selectedOsmFeature.name,
      ) ?? null
    );
  }, [selectedOsmFeature, powderRuns]);

  const latestMeetupPin = useMemo(() => {
    if (mapMeetupPins.length === 0) return null;
    const latest = mapMeetupPins[0];
    return latest.id === dismissedPinId ? null : latest;
  }, [mapMeetupPins, dismissedPinId]);

  const mapPadding = useMemo(
    () =>
      computeSheetMapPadding(
        isDesktopViewport,
        activeTab !== 'map',
        Boolean(selectedOsmFeature || selectedMember),
        sheetSize,
      ),
    [isDesktopViewport, activeTab, selectedOsmFeature, selectedMember, sheetSize],
  );

  const hasInspectCard = Boolean(
    selectedOsmFeature || selectedMember || selectedMeetupPin || selectedAttraction,
  );
  const hasMobileOverlay =
    (activeTab !== 'map' && sheetSize !== 'compact') || hasInspectCard;
  const walkieBarVisible = Boolean(
    session &&
      squad.activeGroupId &&
      walkie.radioEnabled &&
      activeTab === 'map' &&
      !hasInspectCard &&
      !autoEmergency.activeCheckIn,
  );

  useEffect(() => {
    if (!pendingCopilotRouteRef.current || !destinationPoint) return;
    pendingCopilotRouteRef.current = false;
    if (osmGraph.edges.length > 0) {
      handleCalculateRoute();
    } else {
      setCopilotOpen(false);
      setActiveTab('route');
    }
  }, [destinationPoint, osmGraph.edges.length, handleCalculateRoute]);

  const copilotContext = useMemo<CopilotContextSnapshot | null>(() => {
    if (!copilotOpen) return null;
    return {
      activeMountain: {
        id: activeMountain.id,
        name: activeMountain.name,
        center: activeMountain.center,
        baseElevationM: activeMountain.baseElevationM,
        summitElevationM: activeMountain.summitElevationM,
      },
      weather: mountainWeather
        ? {
            snowfall24hCm: mountainWeather.snowfall24hCm,
            snowfall7dCm: mountainWeather.snowfall7dCm,
            summitTempC: mountainWeather.summit.temperatureC,
            baseTempC: mountainWeather.base.temperatureC,
            windSpeedKmh: mountainWeather.summit.windSpeedKmh,
            windDirectionDeg: mountainWeather.summit.windDirectionDeg,
            freezingLevelM: mountainWeather.freezingLevelM,
            condition: mountainWeather.summit.condition,
          }
        : null,
      activeLayers: {
        showPowderRuns,
        showAvalancheLayers: showSlopeAngle,
        showAttractions,
        is3D,
        basemapMode,
        compassMode,
        squadHeatmap: showSquadHeatmap,
        autoRoutes: showSquadAutoRoutes,
      },
      powderRuns: powderRuns.slice(0, 12).map((r) => ({
        edgeId: r.edgeId,
        name: r.name,
        difficulty: String(r.difficulty),
        score: r.score,
        tier: r.tier,
        aspectCardinal: r.aspectCardinal,
        slopeDeg: r.slopeDeg,
        topElevationM: r.topElevationM,
        center: r.center,
        reasons: r.reasons,
      })),
      localFeatures: localMountainFeatures.slice(0, 60).map((f) => ({
        id: f.id,
        name: f.name,
        kind: f.kind,
        subtitle: f.subtitle,
        difficulty: f.difficulty,
        lat: f.lngLat[1],
        lng: f.lngLat[0],
        elevationM: f.elevationM,
      })),
      attractions: attractionsState.attractions.slice(0, 30).map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        lat: a.lat,
        lng: a.lng,
        elevation_m: a.elevation_m,
        snow_condition: a.snow_condition,
      })),
      userPosition: fusedUserPosition
        ? {
            lat: fusedUserPosition.lat,
            lng: fusedUserPosition.lng,
            elevationM: fusedUserPosition.elevationM,
          }
        : null,
      squadMembersCount: mapMembers.length,
    };
  }, [
    copilotOpen,
    activeMountain,
    mountainWeather,
    showPowderRuns,
    showSlopeAngle,
    showAttractions,
    is3D,
    basemapMode,
    compassMode,
    showSquadHeatmap,
    showSquadAutoRoutes,
    powderRuns,
    localMountainFeatures,
    attractionsState.attractions,
    fusedUserPosition,
    mapMembers.length,
  ]);

  const executeCopilotAction = useCallback(
    async (action: CopilotToolAction) => {
      switch (action.type) {
        case 'set_map_layers': {
          if (typeof action.showPowderRuns === 'boolean') {
            setShowPowderRuns(action.showPowderRuns);
            try {
              window.localStorage.setItem(POWDER_RUNS_KEY, String(action.showPowderRuns));
            } catch {
              // Ignore storage quota errors
            }
          }
          if (typeof action.showAvalancheLayers === 'boolean') {
            setShowSlopeAngle(action.showAvalancheLayers);
          }
          if (typeof action.showAttractions === 'boolean') {
            setShowAttractions(action.showAttractions);
            try {
              window.localStorage.setItem(ATTRACTIONS_KEY, String(action.showAttractions));
            } catch {
              // Ignore storage quota errors
            }
          }
          if (typeof action.squadHeatmap === 'boolean') {
            setShowSquadHeatmap(action.squadHeatmap);
            writeBoolPref(SQUAD_HEATMAP_KEY, action.squadHeatmap);
          }
          if (typeof action.autoRoutes === 'boolean') {
            setShowSquadAutoRoutes(action.autoRoutes);
            writeBoolPref(SQUAD_ROUTES_KEY, action.autoRoutes);
          }
          if (typeof action.is3D === 'boolean') {
            setIs3D(action.is3D);
          }
          if (action.basemapMode) {
            const mappedBasemap: BasemapMode =
              action.basemapMode === 'winter' ? 'topo' : action.basemapMode;
            setBasemapMode(mappedBasemap);
          }
          if (action.compassMode) {
            const mapped: CompassMode =
              action.compassMode === 'heading'
                ? 'heading-up'
                : action.compassMode === 'north'
                  ? 'north-up'
                  : 'up-mountain';
            handleSelectCompassMode(mapped);
          }
          if (
            (action.showPowderRuns === true || action.showAvalancheLayers === true) &&
            !mountainWeather
          ) {
            void fetchMountainWeatherWithStatus(
              activeMountain.center[1],
              activeMountain.center[0],
              activeMountain.baseElevationM,
              activeMountain.summitElevationM,
            )
              .then((outcome) => {
                if (outcome.data) {
                  latestWeatherRef.current = outcome.data;
                  setMountainWeather(outcome.data);
                }
              })
              .catch(() => undefined);
          }
          break;
        }
        case 'navigate_to': {
          const destElev = activeMountain.baseElevationM;
          setOriginPoint((prev) =>
            prev ?? {
              label: userPosition ? 'My Location' : activeMountain.name,
              lngLat: userPosition
                ? [userPosition.lng, userPosition.lat]
                : activeMountain.center,
              elevationM: userPosition?.elevationM ?? activeMountain.baseElevationM,
            },
          );
          setDestinationPoint({
            label: action.targetName,
            lngLat: [action.lng, action.lat],
            elevationM: destElev,
          });
          setFocusTarget({ lng: action.lng, lat: action.lat, zoom: 14.5 });
          pendingCopilotRouteRef.current = true;
          break;
        }
        case 'fly_to': {
          setFocusTarget({
            lng: action.lng,
            lat: action.lat,
            zoom: action.zoom ?? 14.6,
          });
          break;
        }
        case 'switch_mountain': {
          const q = action.mountainQuery.trim().toLowerCase();
          const localMatch = WORLD_SKI_DESTINATIONS.find(
            (d) =>
              d.id.toLowerCase() === q ||
              d.name.toLowerCase().includes(q) ||
              (d.region && d.region.toLowerCase().includes(q)),
          );
          if (localMatch) {
            handleSelectDestination(localMatch);
          } else {
            const results = await searchGlobalMountains(action.mountainQuery).catch(
              () => [],
            );
            if (results[0]) {
              handleSelectGlobalResult(results[0]);
            }
          }
          break;
        }
        case 'open_panel': {
          if (action.panel === 'sos') {
            handleOpenSos(false);
          } else if (action.panel === 'channels') {
            setCopilotOpen(false);
            setActiveTab('group');
          } else if (action.panel === 'add_attraction') {
            setAddAttractionCoords({
              lat: userPosition?.lat ?? activeMountain.center[1],
              lng: userPosition?.lng ?? activeMountain.center[0],
              elevationM: userPosition?.elevationM ?? activeMountain.baseElevationM,
            });
            setAddAttractionOpen(true);
          } else if (action.panel === 'downloads') {
            setDownloadsOpen(true);
          } else if (action.panel === 'explore' || action.panel === 'weather') {
            setCopilotOpen(false);
            setActiveTab('mountain');
          }
          break;
        }
        case 'clear_route': {
          setActiveRoute(null);
          setInterceptResult(null);
          setIsTourPlaying(false);
          break;
        }
        case 'highlight_powder': {
          setShowPowderRuns(true);
          try {
            window.localStorage.setItem(POWDER_RUNS_KEY, 'true');
          } catch {
            // Ignore storage quota errors
          }
          const targetRun = powderRuns.find((r) => action.runIds.includes(r.edgeId));
          if (targetRun) {
            setFocusTarget({
              lng: targetRun.center[0],
              lat: targetRun.center[1],
              zoom: 14.4,
            });
          }
          break;
        }
      }
    },
    [
      activeMountain,
      handleOpenSos,
      handleSelectCompassMode,
      handleSelectDestination,
      handleSelectGlobalResult,
      mountainWeather,
      powderRuns,
      userPosition,
    ],
  );

  const copilot = useAlpineCopilot({
    open: copilotOpen,
    online: networkState.connected && !offlineMode,
    context: copilotContext,
    onExecuteAction: executeCopilotAction,
  });

  const handleOpenCopilotChat = useCallback(() => {
    setActiveTab('map');
    setCopilotAutoStartVoice(false);
    setCopilotOpen(true);
  }, []);

  const handleStartCopilotVoice = useCallback(() => {
    setActiveTab('map');
    setCopilotAutoStartVoice(true);
    setCopilotOpen(true);
  }, []);

  return (
    <main
      data-mobile-overlay={activeTab !== 'map' || hasInspectCard ? 'true' : undefined}
      className="relative h-full w-full overflow-hidden bg-[var(--color-bg-canvas)]"
    >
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
          renderProfile={renderProfile}
          saveData={networkState.saveData}
          selectedOsmFeature={selectedOsmFeature}
          trailDifficultyFilter={trailDifficultyFilter}
          pitchOverride={pitchOverride}
          flyoverFeatureCoords={flyoverFeature}
          onFlyoverStateChange={(active) => {
            setIsFlyingOver(active);
            if (!active) setFlyoverFeature(null);
          }}
          onSampledUserElevationM={setDemUserElevationM}
          compassPanelOpen={compassPanelOpen}
          needsTopology={activeTab === 'route' || activeTab === 'mountain' || showSquadAutoRoutes || sosOpen}
          onMapReady={handleMapReady}
          onMapBearingChange={setMapBearingDeg}
          onUserManualRotate={handleUserManualRotate}
          onUserManualPan={userLocation.stopFollowing}
          onSelectSquadRoute={handleSelectSquadRoute}
          onSelectOsmFeature={handleSelectOsmFeature}
          onLongPressMapLocation={handleLongPressMapLocation}
          onSelectSkiArea={handleSelectSkiArea}
          onPickMapLocation={handlePickMapLocation}
          onViewportNetworkChange={handleViewportNetworkChange}
          onViewportPeaksChange={setViewportPeaks}
          onViewportRailStationsChange={setViewportRailStations}
          onEngineInfoChange={setEngineInfo}
          onSelectMember={handleSelectMember}
          powderRuns={powderRuns}
          showPowderRuns={showPowderRuns}
          attractions={attractionMapItems}
          showAttractions={showAttractions}
          onSelectAttraction={handleSelectAttraction}
          onSelectPowderRun={handleSelectPowderRun}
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
        showPowderRuns={showPowderRuns}
        showAttractions={showAttractions}
        trailDifficultyFilter={trailDifficultyFilter}
        sunHourLocal={sunHourLocal}
        profile={session?.profile ?? null}
        emergencyActive={Boolean(
          autoEmergency.activeCheckIn ||
            autoEmergency.whistleActive ||
            autoEmergency.strobeActive ||
            autoEmergency.bannerAlert?.severity === 'urgent',
        )}
        localFeatures={localMountainFeatures}
        onSelectLocalFeature={handleSelectLocalFeature}
        searchOpenExternal={searchTrigger}
        onSelectDestination={handleSelectDestination}
        onSelectGlobalResult={handleSelectGlobalResult}
        onChangeBasemapMode={setBasemapMode}
        onToggle3D={handleToggle3D}
        onToggleSlopeAngle={handleToggleSlopeAngle}
        onToggleUnitSystem={handleToggleUnits}
        onChangeCompassMode={handleSelectCompassMode}
        onToggleSquadAutoRoutes={handleToggleSquadAutoRoutes}
        onToggleSquadHeatmap={handleToggleSquadHeatmap}
        onTogglePowderRuns={handleTogglePowderRuns}
        onToggleAttractions={handleToggleAttractions}
        onChangeTrailDifficultyFilter={setTrailDifficultyFilter}
        onChangeSunHour={setSunHourLocal}
        onOpenDownloads={() => setDownloadsOpen(true)}
        onOpenSos={handleOpenSosDefault}
        onOpenAuth={handleOpenAuth}
        onOpenAccount={handleOpenAccount}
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
        hiddenOnMobile={hasMobileOverlay}
        cameraPitchDeg={cameraPitchDeg}
        onSelectCameraPitch={(nextPitch) => {
          setCameraPitchDeg(nextPitch);
          if (nextPitch === 0 && is3D) {
            setIs3D(false);
          } else if (nextPitch > 0 && !is3D) {
            setIs3D(true);
          }
          setPitchOverride((prev) => ({ pitch: nextPitch, seq: (prev?.seq ?? 0) + 1 }));
        }}
        onToggleOpen={handleToggleCompassPanel}
        onCycleMode={handleCycleCompassWithHaptic}
        onSelectMode={handleSelectCompassWithHaptic}
        onResetNorth={handleResetNorth}
        onRecenterMountain={handleRecenterMountain}
        onLocateMe={userLocation.locateMe}
      />

      {/* Desktop Trail Key & Solar Aspect Pill moved into unified bottom-left stack below */}

      {/* Active Safety Alert + Turn-By-Turn Banner + Live Meetup Toast */}
      <div className="pointer-events-none fixed inset-x-2 top-[var(--hud-top-clearance)] z-20 flex flex-col gap-2 lg:inset-x-auto lg:right-4 lg:w-[372px]">
        {autoEmergency.bannerAlert && (
          <Suspense fallback={null}>
            <AutoEmergencyBannerCard
              alert={autoEmergency.bannerAlert}
              onAction={(alert) => {
                if (alert.kind === 'teammate_sos' && alert.coords) {
                  setDestinationPoint({
                    label: alert.memberName ? `SOS: ${alert.memberName}` : 'Teammate SOS',
                    lngLat: alert.coords,
                    elevationM: alert.elevationM,
                  });
                  setFocusTarget({ lng: alert.coords[0], lat: alert.coords[1], zoom: 15.2 });
                  setActiveTab('route');
                  return;
                }
                if (alert.kind === 'stale_teammate' && alert.coords) {
                  setFocusTarget({ lng: alert.coords[0], lat: alert.coords[1], zoom: 15 });
                  return;
                }
                if (alert.kind === 'last_lift') {
                  setDestinationPoint({
                    label: `${activeMountain.name} Base`,
                    lngLat: activeMountain.center,
                    elevationM: activeMountain.baseElevationM,
                  });
                  setActiveTab('route');
                  return;
                }
                handleOpenSos(false);
              }}
              onDismiss={autoEmergency.dismissBannerAlert}
            />
          </Suspense>
        )}

        {activeRoute && (
          <TurnByTurnBanner
            route={activeRoute}
            stepIndex={activeStepIndex}
            unitSystem={unitSystem}
            voiceEnabled={voice.enabled}
            isTourPlaying={isTourPlaying}
            liveProgress={liveRouteProgress}
            onRecalculateFromGps={() => {
              if (!fusedUserPosition) return;
              setOriginPoint({
                label: 'My GPS Position',
                lngLat: [fusedUserPosition.lng, fusedUserPosition.lat],
                elevationM: fusedUserPosition.elevationM,
              });
              setActiveTab('route');
            }}
            compact={
              !isDesktopViewport &&
              (Boolean(selectedOsmFeature) ||
                activeTab !== 'map' ||
                Boolean(autoEmergency.bannerAlert))
            }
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

        {latestMeetupPin && activeTab === 'map' && !autoEmergency.bannerAlert && (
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

      {/* Left-Rail Drawers (lazily loaded & mounted on demand) */}
      <Suspense fallback={null}>
        {activeTab === 'route' && (
          <RouteDrawer
            open
            sheetSize={sheetSize}
            onChangeSheetSize={setSheetSize}
            osmGraph={osmGraph}
            unitSystem={unitSystem}
            members={mapMembers}
            originPoint={originPoint}
            viaPoint={viaPoint}
            destinationPoint={destinationPoint}
            pickMode={pickMode === 'attraction' ? null : pickMode}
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
            onSetPickMode={(mode) => {
              setPickMode(mode);
              if (mode !== null) {
                setSheetSize('compact');
              }
            }}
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
        )}

        {activeTab === 'group' && (
          <SquadDrawer
            open
            sheetSize={sheetSize}
            onChangeSheetSize={setSheetSize}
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
            onStartTalking={() => {
              hapticImpact('medium');
              void walkie.startTalking();
            }}
            onStopTalking={() => {
              hapticImpact('light');
              walkie.stopTalking();
            }}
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
            channels={channelsState.channels}
            activeChannelId={channelsState.activeChannelId}
            channelMessages={channelsState.messages}
            channelsLoading={channelsState.loading}
            onSelectChannel={channelsState.setActiveChannelId}
            onCreateChannel={channelsState.addChannel}
            onSendChannelMessage={channelsState.sendMessage}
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
        )}

        {activeTab === 'mountain' && (
          <MountainDrawer
            open
            sheetSize={sheetSize}
            initialSubTab={mountainInitialSubTab}
            onChangeSheetSize={setSheetSize}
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
            renderProfile={renderProfile}
            engineInfo={engineInfo}
            autoSafetyArmedCount={autoEmergency.armedCount}
            crashDetectionEnabled={autoEmergency.settings.crashDetection}
            lastLiftGuardEnabled={autoEmergency.settings.lastLiftGuard}
            onToggleCrashDetection={() =>
              autoEmergency.updateSettings({
                crashDetection: !autoEmergency.settings.crashDetection,
              })
            }
            onToggleLastLiftGuard={() =>
              autoEmergency.updateSettings({
                lastLiftGuard: !autoEmergency.settings.lastLiftGuard,
              })
            }
            onOpenAutoSafety={() => handleOpenSos(true)}
            onChangeRenderProfile={handleChangeRenderProfile}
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
              setMountainWeather(w);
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
            powderRuns={powderRuns}
            showPowderRuns={showPowderRuns}
            onTogglePowderRuns={handleTogglePowderRuns}
            onRouteToPowderRun={(run) => {
              setDestinationPoint({
                label: run.name,
                lngLat: run.center,
                elevationM: Math.round(run.topElevationM),
              });
              setActiveTab('route');
            }}
            attractions={attractionsState.attractions}
            attractionsLoading={attractionsState.loading}
            onOpenAddAttraction={() => {
              if (!session) {
                setAuthDialogOpen(true);
                return;
              }
              setEditingAttraction(null);
              setAddAttractionCoords({
                lat: userPosition?.lat ?? activeMountain.center[1],
                lng: userPosition?.lng ?? activeMountain.center[0],
                elevationM: userPosition?.elevationM ?? activeMountain.baseElevationM,
              });
              setAddAttractionOpen(true);
            }}
            onInspectAttraction={(attr) => {
              handleSelectAttraction(attr.id);
            }}
            onRouteToAttraction={(attr) => {
              setDestinationPoint({
                label: attr.title,
                lngLat: [attr.lng, attr.lat],
                elevationM: attr.elevation_m ?? undefined,
              });
              setActiveTab('route');
            }}
          />
        )}

        {/* Map Inspection Card (OpenSkiMap Runs/Lifts/Spots, Squad Riders, Meetup Pins, Attractions) */}
        {activeTab === 'map' &&
          Boolean(
            selectedOsmFeature || selectedMember || selectedMeetupPin || selectedAttraction,
          ) && (
          <MapInspectCard
            mountainName={activeMountain.name}
            unitSystem={unitSystem}
            isSignedIn={Boolean(session)}
            selectedOsmFeature={selectedOsmFeature}
            selectedMember={selectedMember}
            selectedMeetupPin={selectedMeetupPin}
            selectedAttraction={selectedAttraction}
            attractionComments={attractionsState.comments}
            commentsLoading={attractionsState.commentsLoading}
            currentUserId={session?.profile.id ?? null}
            powderInfo={selectedPowderInfo}
            isFlyingOver={isFlyingOver}
            onToggleFlyover={(feat) => {
              if (isFlyingOver) {
                setFlyoverFeature(null);
                setIsFlyingOver(false);
              } else if (feat.coordinates.length >= 2) {
                setFlyoverFeature({ id: feat.id, coordinates: feat.coordinates });
              }
            }}
            onClose={() => {
              setFlyoverFeature(null);
              setIsFlyingOver(false);
              setSelectedOsmFeature(null);
              setSelectedMemberId(null);
              setSelectedMeetupPinId(null);
              setSelectedAttractionId(null);
            }}
            onPostAttractionComment={async (attractionId, body, tag) => {
              await attractionsState.postComment(attractionId, body, tag);
            }}
            onEditAttraction={(attr) => {
              setEditingAttraction(attr);
              setAddAttractionCoords({
                lat: attr.lat,
                lng: attr.lng,
                elevationM: attr.elevation_m ?? activeMountain.baseElevationM,
              });
              setAddAttractionOpen(true);
            }}
            onDeleteAttraction={async (attractionId) => {
              await attractionsState.removeAttraction(attractionId);
              setSelectedAttractionId(null);
            }}
            onToggleAttractionChat={async (attractionId, nextEnabled) => {
              await attractionsState.toggleChatEnabled(attractionId, nextEnabled);
            }}
            onAddAttractionAtCoords={(coords) => {
              if (!session) {
                setAuthDialogOpen(true);
                return;
              }
              setEditingAttraction(null);
              setAddAttractionCoords({
                lat: coords.lat,
                lng: coords.lng,
                elevationM: coords.elevationM,
              });
              setAddAttractionOpen(true);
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

        {tweaksVisible && (
          <TweaksBar
            visible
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
        )}

        {copilotOpen && (
          <AlpineCopilotPanel
            context={{
              mountainName: activeMountain.name,
              mountainId: activeMountain.id,
              is3d: is3D,
              powderOverlay: showPowderRuns,
              avalancheOverlay: showSlopeAngle,
              summitWindKmh: mountainWeather?.summit.windSpeedKmh ?? null,
              snowfall24hCm: mountainWeather?.snowfall24hCm ?? null,
              online: networkState.connected && !offlineMode,
            }}
            messages={copilot.messages}
            isSending={copilot.isSending}
            engineMode={copilot.engineMode}
            voiceState={copilot.voiceState}
            metalUrl={copilot.metalUrl}
            sheetSize={copilotSheetSize}
            initialAutoStartVoice={copilotAutoStartVoice}
            onChangeSheetSize={setCopilotSheetSize}
            onClose={() => {
              setCopilotOpen(false);
              setCopilotAutoStartVoice(false);
            }}
            onSendMessage={(text) => void copilot.sendMessage(text)}
            onClearMessages={copilot.clearMessages}
            onExecuteActions={copilot.executePanelActions}
            onStartVoice={copilot.startVoice}
            onStopVoice={copilot.stopVoice}
            onToggleMute={copilot.toggleMute}
            onVoiceNameChange={copilot.setVoiceName}
            onMetalUrlChange={copilot.setMetalUrl}
            onVoiceStateChange={copilot.setVoiceState}
          />
        )}
      </Suspense>

      {/* Unified Bottom-Left Floating HUD Stack (zero-overlap across 320px-1920px) */}
      <div
        data-testid="hud-bottom-left-stack"
        className="pointer-events-none fixed bottom-[var(--dock-clearance)] left-2 right-[4.25rem] z-20 flex flex-col items-start gap-2 lg:bottom-4 lg:left-4 lg:right-auto lg:max-w-[264px] xl:max-w-[310px]"
      >
        <Suspense fallback={null}>
          {activeTab === 'map' &&
            !hasInspectCard &&
            !copilotOpen &&
            !autoEmergency.activeCheckIn &&
            fusedUserPosition && (
              <LiveSkiCockpitPill
                visible
                userPosition={fusedUserPosition}
                unitSystem={unitSystem}
                onOpenRunLog={() => {
                  setMountainInitialSubTab('runs');
                  setActiveTab('mountain');
                }}
              />
            )}
        </Suspense>

        <CopilotLauncherButton
          visible={
            activeTab === 'map' &&
            !hasInspectCard &&
            !copilotOpen &&
            !autoEmergency.activeCheckIn
          }
          voiceActive={copilot.voiceState.active}
          stackedAboveWalkie={walkieBarVisible}
          onOpenChat={handleOpenCopilotChat}
          onStartVoice={handleStartCopilotVoice}
        />

        <Suspense fallback={null}>
          {walkieBarVisible && (
            <WalkieTalkieBar
              visible
              squadName={squad.groupState?.group.name}
              isTalking={walkie.isTalking}
              micLevel={walkie.micLevel}
              incomingSpeaker={walkie.incomingSpeaker}
              onStartTalking={() => {
                hapticImpact('medium');
                void walkie.startTalking();
              }}
              onStopTalking={() => {
                hapticImpact('light');
                walkie.stopTalking();
              }}
              onToggleRadio={walkie.toggleRadio}
            />
          )}
        </Suspense>

        <AlpineLegendBar
          visible={Boolean(
            activeTab === 'map' &&
              !copilotOpen &&
              !selectedOsmFeature &&
              !selectedMember &&
              !selectedMeetupPin &&
              !selectedAttraction,
          )}
          showSlopeAngle={showSlopeAngle}
          sunHourLocal={sunHourLocal}
          mountainLat={activeMountain.center[1]}
          mountainLng={activeMountain.center[0]}
          trailDifficultyFilter={trailDifficultyFilter}
          onChangeSunHour={setSunHourLocal}
          onChangeTrailDifficultyFilter={setTrailDifficultyFilter}
        />
      </div>

      {/* Bottom 4-Pillar Dock */}
      <BottomDock
        activeTab={activeTab}
        onSelectTab={handleDockSelectTab}
        unreadGroupCount={unreadGroupCount}
      />

      {/* Native <dialog> Modals (lazily loaded on open) */}
      <Suspense fallback={null}>
        {authDialogOpen && (
          <AuthDialog
            open
            initialReferralCode={pendingRefCode}
            onClose={() => setAuthDialogOpen(false)}
            onAuthenticated={(newSession) => {
              setSession(newSession);
              setAuthDialogOpen(false);
              window.localStorage.removeItem(PENDING_REFERRAL_KEY);
              setPendingRefCode(null);
            }}
          />
        )}

        {session && accountModalOpen && (
          <AccountReferralsModal
            open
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

        {sosOpen && (
          <SosDialog
            open
            payload={sosPayload}
            unitSystem={unitSystem}
            countryCode={activeMountain.countryCode}
            emergencyContact={session?.profile.emergency_contact}
            hasActiveSquad={Boolean(session && squad.activeGroupId)}
            autoSafetySettings={autoEmergency.settings}
            onUpdateAutoSafety={autoEmergency.updateSettings}
            motionPermission={autoEmergency.motionPermission}
            onRequestMotionAccess={() => void autoEmergency.requestMotionAccess()}
            batteryState={autoEmergency.batteryState}
            whistleActive={autoEmergency.whistleActive}
            onToggleWhistle={autoEmergency.toggleWhistle}
            onActivateStrobe={autoEmergency.toggleStrobe}
            onTriggerTestFallCheckIn={autoEmergency.triggerTestFallCheckIn}
            initialShowSafetySettings={sosSafetyFocusOpen}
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
            onClose={() => {
              setSosOpen(false);
              setSosSafetyFocusOpen(false);
            }}
          />
        )}

        {(autoEmergency.activeCheckIn ||
          autoEmergency.strobeActive ||
          autoEmergency.testCompletedNotice) && (
          <AutoEmergencyOverlay
            activeCheckIn={autoEmergency.activeCheckIn}
            strobeActive={autoEmergency.strobeActive}
            testCompletedNotice={autoEmergency.testCompletedNotice}
            resortName={activeMountain.name}
            coords={{
              lat: userPosition?.lat ?? activeMountain.center[1],
              lng: userPosition?.lng ?? activeMountain.center[0],
              elevationM: userPosition?.elevationM ?? activeMountain.baseElevationM,
            }}
            unitSystem={unitSystem}
            onAcknowledgeOk={autoEmergency.acknowledgeOk}
            onSnoozeImmobility={autoEmergency.snoozeImmobility}
            onEscalateNow={autoEmergency.escalateNow}
            onStopStrobe={autoEmergency.stopStrobe}
            onClearTestNotice={autoEmergency.clearTestCompletedNotice}
          />
        )}

        {downloadsOpen && (
          <DownloadAppsDialog
            open
            deferredInstallPrompt={deferredInstallPrompt}
            onConsumedInstallPrompt={() => setDeferredInstallPrompt(null)}
            onClose={() => {
              setDownloadsOpen(false);
              if (typeof window !== 'undefined' && /^\/downloads?\/?$/i.test(window.location.pathname)) {
                window.history.replaceState({}, '', '/');
              }
            }}
          />
        )}

        {addAttractionOpen && (
          <AddAttractionDialog
            open
            mountainName={activeMountain.name}
            initialCoords={
              addAttractionCoords ?? {
                lat: userPosition?.lat ?? activeMountain.center[1],
                lng: userPosition?.lng ?? activeMountain.center[0],
                elevationM: userPosition?.elevationM ?? activeMountain.baseElevationM,
              }
            }
            groups={squad.groups}
            activeGroupId={squad.activeGroupId}
            editingAttraction={editingAttraction}
            onUseMyGps={async () => {
              if (!userPosition) return null;
              return {
                lat: userPosition.lat,
                lng: userPosition.lng,
                elevationM: userPosition.elevationM,
              };
            }}
            onPickOnMap={() => {
              setAddAttractionOpen(false);
              setPickMode('attraction');
              setActiveTab('map');
            }}
            onSave={async (input: AddAttractionSaveInput) => {
              if (input.id) {
                const updated = await attractionsState.editAttraction(input.id, {
                  title: input.title,
                  category: input.category,
                  visibility: input.visibility,
                  group_id: input.groupId,
                  lat: input.lat,
                  lng: input.lng,
                  elevation_m: input.elevationM,
                  difficulty: input.difficulty || null,
                  description: input.description || null,
                  kicker_size: input.kickerSize || null,
                  landing_steepness: input.landingSteepness || null,
                  snow_condition: input.snowCondition || null,
                  aspect: input.aspect || null,
                  best_time: input.bestTime || null,
                  access_hint: input.accessHint || null,
                  hazards: input.hazards || null,
                  chat_enabled: input.chatEnabled,
                });
                setSelectedAttractionId(updated.id);
              } else {
                const created = await attractionsState.addAttraction({
                  mountainArea: input.mountainArea,
                  title: input.title,
                  category: input.category,
                  visibility: input.visibility,
                  groupId: input.groupId,
                  lat: input.lat,
                  lng: input.lng,
                  elevationM: input.elevationM,
                  difficulty: input.difficulty || null,
                  description: input.description || null,
                  kickerSize: input.kickerSize || null,
                  landingSteepness: input.landingSteepness || null,
                  snowCondition: input.snowCondition || null,
                  aspect: input.aspect || null,
                  bestTime: input.bestTime || null,
                  accessHint: input.accessHint || null,
                  hazards: input.hazards || null,
                  chatEnabled: input.chatEnabled,
                });
                setSelectedAttractionId(created.id);
              }
              setEditingAttraction(null);
              setAddAttractionOpen(false);
            }}
            onClose={() => {
              setAddAttractionOpen(false);
              setEditingAttraction(null);
            }}
          />
        )}
      </Suspense>
    </main>
  );
}
