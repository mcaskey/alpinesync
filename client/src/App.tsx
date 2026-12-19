import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  findNearestNode,
  getResortGraph,
  listResortSummaries,
  type InterceptResult,
  type MeetupPin,
  type MountainPoi,
  type OpsStatus,
  type ResortGraph,
  type ResortSummary,
  type RoutePreferences,
  type RouteResult,
  type SosPayload,
} from '@alpinesync/core';
import { AlpineMapStage } from './map/AlpineMapStage';
import { packStore, type InstalledPackMeta } from './offline/packStore';
import { BottomDock, type NavTab } from './components/BottomDock';
import { DownloadAppsDialog } from './components/DownloadAppsDialog';
import { GroupDrawer, type GpsSourceMode } from './components/GroupDrawer';
import { LastLiftPill } from './components/LastLiftPill';
import { MapInspectCard } from './components/MapInspectCard';
import { MeetupToast } from './components/MeetupToast';
import { MountainDrawer } from './components/MountainDrawer';
import { RouteDrawer } from './components/RouteDrawer';
import { SosDialog } from './components/SosDialog';
import { TopBar } from './components/TopBar';
import { TurnByTurnBanner } from './components/TurnByTurnBanner';
import { TweaksBar } from './components/TweaksBar';
import { useGroupSync } from './hooks/useGroupSync';
import { useRunRecorder } from './hooks/useRunRecorder';
import { useVoiceGuidance } from './hooks/useVoiceGuidance';
import {
  computeIntercept,
  computeRoute,
  createMeetupPin,
  createShareSession,
  deleteMeetupPin,
  fetchResortPack,
  fetchResorts,
  fetchSosPayload,
  joinOrCreateGroup,
  submitWaitSample,
  updateLocationOptIn,
  updateOpsStatus,
} from './lib/api';
import { loadUnitSystem, saveUnitSystem, type UnitSystem } from './lib/units';
import { SpectatorView } from './pages/SpectatorView';

const DEFAULT_RESORT_ID = 'zermatt-cervinia';
const DEFAULT_GROUP_CODE = 'ALPINE-2026';
const SELF_MEMBER_ID = 'user-self';
const TEST_RETURN_CLOCK_MIN = 14 * 60 + 45; // 14:45 afternoon cross-border return window

export function App() {
  const shareMatch =
    typeof window !== 'undefined' ? window.location.pathname.match(/^\/share\/([^/]+)$/) : null;
  if (shareMatch && shareMatch[1]) {
    return <SpectatorView token={decodeURIComponent(shareMatch[1])} />;
  }

  return <MainExperience />;
}

function MainExperience() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [is3D, setIs3D] = useState(true);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => loadUnitSystem());
  const [showOnlineTerrain, setShowOnlineTerrain] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [clockTestActive, setClockTestActive] = useState(false);
  const [dismissedAlertId, setDismissedAlertId] = useState<string | null>(null);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [tweaksVisible, setTweaksVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('tweaks') === '1';
  });

  const [resorts, setResorts] = useState<ResortSummary[]>(() => listResortSummaries());
  const [activeResortId, setActiveResortId] = useState(DEFAULT_RESORT_ID);
  const [graph, setGraph] = useState<ResortGraph>(() => getResortGraph(DEFAULT_RESORT_ID));

  // Group Session & Opt-In Privacy
  const [groupCode, setGroupCode] = useState(DEFAULT_GROUP_CODE);
  const [riderName, setRiderName] = useState('You');
  const [sharingActive, setSharingActive] = useState(false);
  const [gpsSource, setGpsSource] = useState<GpsSourceMode>('node');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [deviceCoords, setDeviceCoords] = useState<{
    lng: number;
    lat: number;
    elevationM: number;
    bearingDeg: number;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(null);

  // Map Contextual Inspection State
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Route, Tour & Intercept State
  const [originNodeId, setOriginNodeId] = useState<string>(() => graph.nodes[0]?.id ?? '');
  const [destinationNodeId, setDestinationNodeId] = useState<string>(
    () => graph.nodes[Math.min(3, graph.nodes.length - 1)]?.id ?? graph.nodes[0]?.id ?? '',
  );
  const [preferences, setPreferences] = useState<RoutePreferences>({
    avoidBlack: false,
    avoidDoubleBlack: false,
    avoidDragLifts: false,
    pisteOnly: false,
  });
  const [interceptMode, setInterceptMode] = useState(false);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [activeRoute, setActiveRoute] = useState<RouteResult | null>(null);
  const [interceptResult, setInterceptResult] = useState<InterceptResult | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isTourPlaying, setIsTourPlaying] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);

  // Smart Meetup Notification Banner
  const [toastMeetupPin, setToastMeetupPin] = useState<MeetupPin | null>(null);
  const seenPinIdsRef = useRef<Set<string>>(new Set());
  const initializedPinsRef = useRef(false);

  // Top HUD Stack Height Measurement
  const topStackRef = useRef<HTMLDivElement | null>(null);
  const [measuredStackBottom, setMeasuredStackBottom] = useState(0);

  // Offline Packs
  const [installedPacks, setInstalledPacks] = useState<InstalledPackMeta[]>([]);
  const [storageBytes, setStorageBytes] = useState(0);

  // SOS & Mobile Downloads Dialogs
  const [sosOpen, setSosOpen] = useState(false);
  const [sosPayload, setSosPayload] = useState<SosPayload | null>(null);
  const [downloadsOpen, setDownloadsOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return /^\/download\/?$/.test(window.location.pathname);
  });

  const voice = useVoiceGuidance();

  const handleToggleUnits = useCallback(() => {
    setUnitSystem((prev) => {
      const next = prev === 'metric' ? 'imperial' : 'metric';
      saveUnitSystem(next);
      return next;
    });
  }, []);

  // Sync theme to document root & track responsive breakpoint for camera padding
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Keyboard shortcut Shift+T for TweaksBar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === 'T' || e.key === 't')) {
        setTweaksVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Watch Live Device GPS when selected
  useEffect(() => {
    if (gpsSource !== 'device') {
      setGpsError(null);
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Device geolocation is not available in this browser. Using Mountain Node Picker.');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lng = pos.coords.longitude;
        const lat = pos.coords.latitude;
        const nearest = findNearestNode(graph, lng, lat);
        const fallbackNode = graph.nodes.find((n) => n.id === nearest.nodeId) ?? graph.nodes[0];
        const elevationM =
          typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
            ? Math.round(pos.coords.altitude)
            : fallbackNode?.elevationM ?? graph.summary.baseElevationM;
        const bearingDeg =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? pos.coords.heading
            : 180;
        setDeviceCoords({ lng, lat, elevationM, bearingDeg });
        setGpsError(null);
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Enable browser location or use Mountain Node Picker.'
            : 'Unable to acquire live GPS signal. Using selected mountain node fallback.',
        );
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsSource, graph]);

  // Load 50 resorts + installed IndexedDB packs
  useEffect(() => {
    fetchResorts(offlineMode).then(setResorts);
    Promise.all([
      packStore.listInstalledPacks().catch(() => [] as InstalledPackMeta[]),
      packStore.estimateStorageBytes().catch(() => ({ usedBytes: 0, quotaBytes: 0, packBytes: 0 })),
    ]).then(([packs, storage]) => {
      setInstalledPacks(packs);
      setStorageBytes(storage.packBytes || storage.usedBytes);
    });
  }, [offlineMode]);

  const handleSelectResort = useCallback((nextId: string) => {
    const immediateGraph = getResortGraph(nextId);
    setActiveResortId(nextId);
    setGraph(immediateGraph);
    const firstNode = immediateGraph.nodes[0]?.id ?? '';
    const targetNode =
      immediateGraph.nodes[Math.min(3, immediateGraph.nodes.length - 1)]?.id ?? firstNode;
    setOriginNodeId(firstNode);
    setDestinationNodeId(targetNode);
    setActiveRoute(null);
    setInterceptResult(null);
    setActiveStepIndex(0);
    setIsTourPlaying(false);
    setSelectedEdgeId(null);
    setSelectedPoiId(null);
    setSelectedMemberId(null);
    setSelectedNodeId(null);
    setDismissedAlertId(null);
    setFocusTarget(null);
  }, []);

  // Refresh active resort pack in background when online or offline pack exists
  useEffect(() => {
    let cancelled = false;
    fetchResortPack(activeResortId, offlineMode).then((pack) => {
      if (cancelled) return;
      setGraph(pack.graph);
    });
    return () => {
      cancelled = true;
    };
  }, [activeResortId, offlineMode]);

  const clockMinOverride = clockTestActive ? TEST_RETURN_CLOCK_MIN : null;

  const {
    members,
    meetupPins,
    waitEstimates,
    waitMinutesByLift,
    opsOverrides,
    lastLiftAlerts,
    hasInitialSync,
    refresh: refreshGroup,
    applySnapshot,
    setMembers,
    setOpsOverrides,
    setMeetupPins,
  } = useGroupSync(
    groupCode,
    activeResortId,
    graph,
    offlineMode,
    originNodeId,
    clockMinOverride,
  );

  // Reset meetup toast baseline on group or resort switch
  useEffect(() => {
    initializedPinsRef.current = false;
    seenPinIdsRef.current = new Set();
    setToastMeetupPin(null);
  }, [groupCode, activeResortId]);

  // Detect newly arrived MeetupPins (e.g. from Spectator or fellow rider)
  useEffect(() => {
    if (!hasInitialSync) return;
    if (!initializedPinsRef.current) {
      seenPinIdsRef.current = new Set(meetupPins.map((p) => p.id));
      initializedPinsRef.current = true;
      return;
    }

    let newestNewPin: MeetupPin | null = null;
    for (const pin of meetupPins) {
      if (!seenPinIdsRef.current.has(pin.id)) {
        seenPinIdsRef.current.add(pin.id);
        if (!newestNewPin || pin.createdAtMs >= newestNewPin.createdAtMs) {
          newestNewPin = pin;
        }
      }
    }
    if (newestNewPin) {
      setToastMeetupPin(newestNewPin);
    }
  }, [meetupPins, hasInitialSync]);

  useEffect(() => {
    const firstFriend = members.find((m) => m.id !== SELF_MEMBER_ID) ?? members[0];
    if (firstFriend && !selectedFriendId) {
      setSelectedFriendId(firstFriend.id);
    }
  }, [members, selectedFriendId]);

  const recorder = useRunRecorder(graph, offlineMode);

  const activeResort = useMemo<ResortSummary>(() => {
    return resorts.find((r) => r.id === activeResortId) ?? graph.summary;
  }, [resorts, activeResortId, graph.summary]);

  const userPosition = useMemo(() => {
    if (gpsSource === 'device' && deviceCoords) {
      return deviceCoords;
    }
    const origin = graph.nodes.find((n) => n.id === originNodeId) ?? graph.nodes[0];
    if (!origin) return null;
    return {
      lng: origin.lng,
      lat: origin.lat,
      elevationM: origin.elevationM,
      bearingDeg: 185,
    };
  }, [gpsSource, deviceCoords, graph.nodes, originNodeId]);

  // Keep server position synced when Opt-In Live Location Sharing is active
  useEffect(() => {
    if (!sharingActive || offlineMode || !navigator.onLine || !userPosition) return;
    updateLocationOptIn(groupCode, {
      memberId: SELF_MEMBER_ID,
      memberName: riderName || 'You',
      resortId: graph.summary.id,
      sharingActive: true,
      lng: userPosition.lng,
      lat: userPosition.lat,
      elevationM: userPosition.elevationM,
    }).catch(() => {
      // Ignore transient sync failures
    });
  }, [sharingActive, offlineMode, groupCode, riderName, graph.summary.id, userPosition]);

  // Speak step instruction when active step changes and voice or tour is active
  useEffect(() => {
    if (!activeRoute || !activeRoute.found) return;
    const step = activeRoute.steps[activeStepIndex];
    if (!step) return;
    if (isTourPlaying) {
      voice.speakImmediate(step.instruction);
    } else {
      voice.speak(step.instruction);
    }
  }, [activeRoute, activeStepIndex, isTourPlaying, voice]);

  // 3D Route Tour auto-advance every 3.5s
  useEffect(() => {
    if (!isTourPlaying || !activeRoute || !activeRoute.found) return;
    const timer = window.setInterval(() => {
      setFocusTarget(null);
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

  const handleToggleTour = useCallback(() => {
    if (!activeRoute || !activeRoute.found) return;
    setFocusTarget(null);
    setIsTourPlaying((prev) => {
      const next = !prev;
      if (next) {
        setActiveStepIndex((idx) => (idx >= activeRoute.steps.length - 1 ? 0 : idx));
      } else {
        voice.stop();
      }
      return next;
    });
  }, [activeRoute, voice]);

  const runRouteCalculation = useCallback(
    async (
      nextDestId?: string,
      nextInterceptMode?: boolean,
      nextFriendId?: string,
      overrideOps?: Record<string, OpsStatus>,
    ) => {
      const useIntercept = nextInterceptMode ?? interceptMode;
      const targetDest = nextDestId ?? destinationNodeId;
      const targetFriendId = nextFriendId ?? selectedFriendId;
      const effectiveOps = overrideOps ?? opsOverrides;

      setRouteLoading(true);
      setIsTourPlaying(false);
      try {
        if (useIntercept) {
          const friend = members.find((m) => m.id === targetFriendId) ?? members[0];
          if (!friend) return;
          const res = await computeIntercept(
            graph,
            {
              resortId: graph.summary.id,
              selfNodeId: originNodeId,
              friendId: friend.id,
              friendNodeId: friend.nearestNodeId,
              friendTargetNodeId: friend.heading.targetNodeId,
              friendEtaSec: friend.heading.etaMin * 60,
              preferences,
              waitEstimates: waitMinutesByLift,
              opsOverrides: effectiveOps,
            },
            offlineMode,
          );
          setInterceptResult(res);
          setActiveRoute(res.route);
          setActiveStepIndex(0);
          setFocusTarget(null);
        } else {
          const res = await computeRoute(
            graph,
            {
              resortId: graph.summary.id,
              fromNodeId: originNodeId,
              toNodeId: targetDest,
              preferences,
              waitEstimates: waitMinutesByLift,
              opsOverrides: effectiveOps,
            },
            offlineMode,
          );
          setInterceptResult(null);
          setActiveRoute(res);
          setActiveStepIndex(0);
          setFocusTarget(null);
        }
      } finally {
        setRouteLoading(false);
      }
    },
    [
      interceptMode,
      destinationNodeId,
      selectedFriendId,
      opsOverrides,
      members,
      graph,
      originNodeId,
      preferences,
      waitMinutesByLift,
      offlineMode,
    ],
  );

  const clearInspection = useCallback(() => {
    setSelectedEdgeId(null);
    setSelectedPoiId(null);
    setSelectedMemberId(null);
    setSelectedNodeId(null);
  }, []);

  const handleRouteToNode = useCallback(
    (nodeId: string) => {
      clearInspection();
      setInterceptMode(false);
      setDestinationNodeId(nodeId);
      setActiveTab('route');
      void runRouteCalculation(nodeId, false);
    },
    [clearInspection, runRouteCalculation],
  );

  const handleInterceptFriend = useCallback(
    (friendId: string) => {
      clearInspection();
      setInterceptMode(true);
      setSelectedFriendId(friendId);
      setActiveTab('route');
      void runRouteCalculation(undefined, true, friendId);
    },
    [clearInspection, runRouteCalculation],
  );

  const handleOpenSos = async () => {
    const pos = userPosition ?? {
      lng: graph.summary.center[0],
      lat: graph.summary.center[1],
      elevationM: graph.summary.summitElevationM,
    };
    const payload = await fetchSosPayload(graph, pos.lng, pos.lat, pos.elevationM, offlineMode);
    setSosPayload(payload);
    setSosOpen(true);
  };

  const handleSimulateWindHold = async (edgeId: string, nextStatus: OpsStatus) => {
    const nextOps = { ...opsOverrides, [edgeId]: nextStatus };
    setOpsOverrides(nextOps);
    if (!offlineMode && navigator.onLine) {
      try {
        await updateOpsStatus({ resortId: graph.summary.id, edgeId, status: nextStatus });
        await refreshGroup();
      } catch {
        // Keep local override
      }
    }
    if (activeRoute) {
      await runRouteCalculation(undefined, undefined, undefined, nextOps);
    }
  };

  const handleSubmitWaitSample = async (liftId: string, dwellSec: number) => {
    if (!offlineMode && navigator.onLine) {
      await submitWaitSample({ resortId: graph.summary.id, liftId, dwellSec });
      await refreshGroup();
    }
  };

  const handleCreateMeetupPin = useCallback(
    async (nodeId: string, label: string, note: string) => {
      const targetNode = graph.nodes.find((n) => n.id === nodeId) ?? graph.nodes[0];
      if (!offlineMode && navigator.onLine) {
        try {
          const pin = await createMeetupPin(groupCode, {
            resortId: graph.summary.id,
            nodeId,
            label,
            note,
            createdBy: riderName || 'You',
          });
          seenPinIdsRef.current.add(pin.id);
          setMeetupPins((prev) => [pin, ...prev.filter((p) => p.id !== pin.id)]);
          setToastMeetupPin(pin);
          setFocusTarget({ lng: pin.lng, lat: pin.lat, zoom: 15 });
          return;
        } catch {
          // Fall back to local offline pin
        }
      }
      if (targetNode) {
        const localPin: MeetupPin = {
          id: `local-pin-${Date.now()}`,
          groupCode,
          resortId: graph.summary.id,
          nodeId: targetNode.id,
          label,
          note,
          createdBy: riderName || 'You',
          lng: targetNode.lng,
          lat: targetNode.lat,
          elevationM: targetNode.elevationM,
          createdAtMs: Date.now(),
        };
        seenPinIdsRef.current.add(localPin.id);
        setMeetupPins((prev) => [localPin, ...prev]);
        setToastMeetupPin(localPin);
        setFocusTarget({ lng: localPin.lng, lat: localPin.lat, zoom: 15 });
      }
    },
    [graph, offlineMode, groupCode, riderName, setMeetupPins],
  );

  const handleDeleteMeetupPin = useCallback(
    async (pinId: string) => {
      setMeetupPins((prev) => prev.filter((p) => p.id !== pinId));
      if (toastMeetupPin?.id === pinId) {
        setToastMeetupPin(null);
      }
      if (!offlineMode && navigator.onLine && !pinId.startsWith('local-pin-')) {
        try {
          await deleteMeetupPin(groupCode, pinId);
        } catch {
          // Ignore network delete errors
        }
      }
    },
    [offlineMode, groupCode, setMeetupPins, toastMeetupPin],
  );

  const handleToggleSharing = useCallback(
    async (nextActive: boolean) => {
      setSharingActive(nextActive);
      if (!offlineMode && navigator.onLine) {
        try {
          const res = await updateLocationOptIn(groupCode, {
            memberId: SELF_MEMBER_ID,
            memberName: riderName || 'You',
            resortId: graph.summary.id,
            sharingActive: nextActive,
            lng: userPosition?.lng,
            lat: userPosition?.lat,
            elevationM: userPosition?.elevationM,
          });
          if (!nextActive) {
            setMembers((prev) => prev.filter((m) => m.id !== SELF_MEMBER_ID));
          } else if (res.member) {
            setMembers((prev) => [
              res.member!,
              ...prev.filter((m) => m.id !== SELF_MEMBER_ID),
            ]);
          }
          await refreshGroup();
        } catch {
          // Keep local privacy preference
        }
      }
    },
    [offlineMode, groupCode, riderName, graph.summary.id, userPosition, setMembers, refreshGroup],
  );

  const handleJoinOrCreateGroup = useCallback(
    async (nextCode: string, nextRiderName: string) => {
      const normalized = nextCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
      if (!normalized) return;
      setRiderName(nextRiderName);
      setGroupCode(normalized);
      if (!offlineMode && navigator.onLine) {
        try {
          const snap = await joinOrCreateGroup({
            groupCode: normalized,
            resortId: graph.summary.id,
            memberName: nextRiderName,
            memberId: SELF_MEMBER_ID,
            sharingActive,
          });
          applySnapshot(snap);
        } catch {
          // useGroupSync poll effect will pick up the new group code
        }
      }
    },
    [offlineMode, graph.summary.id, sharingActive, applySnapshot],
  );

  const handleCreateShareLink = async () => {
    if (offlineMode || !navigator.onLine) return null;
    return createShareSession({
      groupCode,
      resortId: graph.summary.id,
      createdBy: riderName || 'You',
    });
  };

  const handleDownloadPack = async (resortId: string) => {
    const pack = await fetchResortPack(resortId, false);
    await packStore.savePack(pack);
    const [packs, storage] = await Promise.all([
      packStore.listInstalledPacks(),
      packStore.estimateStorageBytes(),
    ]);
    setInstalledPacks(packs);
    setStorageBytes(storage.packBytes || storage.usedBytes);
  };

  const handleDeletePack = async (resortId: string) => {
    await packStore.deletePack(resortId);
    const [packs, storage] = await Promise.all([
      packStore.listInstalledPacks(),
      packStore.estimateStorageBytes(),
    ]);
    setInstalledPacks(packs);
    setStorageBytes(storage.packBytes || storage.usedBytes);
  };

  const handleSelectPoi = useCallback((poi: MountainPoi) => {
    setSelectedPoiId(poi.id);
    setSelectedEdgeId(null);
    setSelectedMemberId(null);
    setSelectedNodeId(null);
    setActiveTab('map');
    setFocusTarget({ lng: poi.lng, lat: poi.lat, zoom: 14.8 });
  }, []);

  const handleSelectEdge = useCallback((edgeId: string) => {
    setSelectedEdgeId(edgeId);
    setSelectedPoiId(null);
    setSelectedMemberId(null);
    setSelectedNodeId(null);
    setActiveTab('map');
  }, []);

  const handleInspectNode = useCallback(
    (nodeId: string) => {
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
      setSelectedPoiId(null);
      setSelectedMemberId(null);
      const n = graph.nodes.find((item) => item.id === nodeId);
      if (n) setFocusTarget({ lng: n.lng, lat: n.lat, zoom: 14.6 });
      setActiveTab('map');
    },
    [graph.nodes],
  );

  const handleSelectMember = useCallback(
    (memberId: string) => {
      setSelectedMemberId(memberId);
      setSelectedEdgeId(null);
      setSelectedPoiId(null);
      setSelectedNodeId(null);
      const m = members.find((item) => item.id === memberId);
      if (m) setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 14.8 });
      setActiveTab('map');
    },
    [members],
  );

  const rawAlert = lastLiftAlerts[0] ?? null;
  const primaryAlert =
    rawAlert && (clockTestActive || rawAlert.id !== dismissedAlertId) ? rawAlert : null;

  // Measure floating top HUD stack height dynamically for MapLibre marker collision clearance
  useEffect(() => {
    const el = topStackRef.current;
    if (!el) {
      setMeasuredStackBottom(0);
      return;
    }
    const update = () => {
      const rect = el.getBoundingClientRect();
      setMeasuredStackBottom(rect.height > 4 ? Math.round(rect.bottom) : 0);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [primaryAlert, toastMeetupPin, activeRoute, activeStepIndex]);

  const topHudOffsetPx = useMemo(() => {
    const hasRouteBanner = Boolean(activeRoute && activeRoute.found);
    const hasAlertOrToast = Boolean(primaryAlert || toastMeetupPin);
    const fallback = hasRouteBanner ? 196 : hasAlertOrToast ? 148 : 72;
    return measuredStackBottom > 0 ? Math.max(fallback, measuredStackBottom + 12) : fallback;
  }, [activeRoute, primaryAlert, toastMeetupPin, measuredStackBottom]);

  const selectedEdge = useMemo(
    () => (selectedEdgeId ? graph.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [selectedEdgeId, graph.edges],
  );
  const selectedPoi = useMemo(
    () => (selectedPoiId ? graph.pois.find((p) => p.id === selectedPoiId) ?? null : null),
    [selectedPoiId, graph.pois],
  );
  const selectedMember = useMemo(
    () => (selectedMemberId ? members.find((m) => m.id === selectedMemberId) ?? null : null),
    [selectedMemberId, members],
  );
  const selectedNode = useMemo(
    () => (selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [selectedNodeId, graph.nodes],
  );
  const hasInspectSelection = Boolean(
    selectedEdge || selectedPoi || selectedMember || selectedNode,
  );

  const mapPadding = useMemo(() => {
    const drawerOpen = activeTab !== 'map';
    if (isDesktopViewport) {
      return {
        top: 64,
        right: 24,
        bottom: 68,
        left: drawerOpen ? 404 : 24,
      };
    }
    return {
      top: Math.min(200, topHudOffsetPx),
      right: 16,
      bottom: drawerOpen ? 340 : hasInspectSelection ? 210 : 72,
      left: 16,
    };
  }, [activeTab, isDesktopViewport, topHudOffsetPx, hasInspectSelection]);

  // On mobile, hide floating top banners while a bottom drawer is open so top & bottom never squeeze the map
  const showFloatingTopCards = isDesktopViewport || activeTab === 'map';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-bg-canvas)]">
      {/* Full-bleed >= 88% Living 3D Winter Map Stage */}
      <main className="absolute inset-0">
        <AlpineMapStage
          graph={graph}
          theme={theme}
          is3D={is3D}
          unitSystem={unitSystem}
          offlineMode={offlineMode}
          mapPadding={mapPadding}
          topHudOffsetPx={topHudOffsetPx}
          showOnlineTerrain={showOnlineTerrain}
          members={members}
          meetupPins={meetupPins}
          waitEstimates={waitEstimates}
          opsOverrides={opsOverrides}
          activeRoute={activeRoute}
          activeStepIndex={activeStepIndex}
          interceptResult={interceptResult}
          replayTrack={recorder.replayRun?.track ?? null}
          replayIndex={recorder.replayIndex}
          userPosition={userPosition}
          focusTarget={focusTarget}
          selectedPoiId={selectedPoiId}
          selectedEdgeId={selectedEdgeId}
          selectedNodeId={selectedNodeId}
          onSelectNode={(nodeId) => handleRouteToNode(nodeId)}
          onInspectNode={handleInspectNode}
          onSelectEdge={handleSelectEdge}
          onSelectMember={handleSelectMember}
          onSelectPoi={handleSelectPoi}
        />
      </main>

      {/* Compact Floating Top Bar */}
      <TopBar
        resorts={resorts}
        activeResort={activeResort}
        graph={graph}
        members={members}
        theme={theme}
        is3D={is3D}
        unitSystem={unitSystem}
        onSelectResort={handleSelectResort}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggle3D={() => setIs3D((v) => !v)}
        onOpenSos={handleOpenSos}
        onOpenDownloads={() => setDownloadsOpen(true)}
        onFocusLocation={(lng, lat, zoom) => setFocusTarget({ lng, lat, zoom })}
        onRouteToNode={handleRouteToNode}
        onSelectPoi={handleSelectPoi}
        onSelectEdge={handleSelectEdge}
        onSelectMember={handleSelectMember}
      />

      {/* Peripheral Floating Alert, Meetup Notification & Turn-by-Turn Stack (Left-Docked on Desktop) */}
      <div
        ref={topStackRef}
        className="pointer-events-none fixed inset-x-0 top-[4.15rem] z-20 flex flex-col gap-1.5 px-3 md:top-[4.45rem] md:px-4 lg:items-start"
      >
        {showFloatingTopCards && activeTab === 'map' && primaryAlert && (
          <LastLiftPill
            alert={primaryAlert}
            onRouteBack={handleRouteToNode}
            onDismiss={() => {
              if (clockTestActive) {
                setClockTestActive(false);
              } else {
                setDismissedAlertId(primaryAlert.id);
              }
            }}
          />
        )}

        {showFloatingTopCards && activeTab === 'map' && toastMeetupPin && (
          <MeetupToast
            pin={toastMeetupPin}
            unitSystem={unitSystem}
            onRouteToPin={(pin) => {
              setToastMeetupPin(null);
              handleRouteToNode(pin.nodeId);
            }}
            onDismiss={() => setToastMeetupPin(null)}
          />
        )}

        {showFloatingTopCards && activeTab === 'map' && activeRoute && activeRoute.found && (
          <TurnByTurnBanner
            route={activeRoute}
            stepIndex={activeStepIndex}
            unitSystem={unitSystem}
            voiceEnabled={voice.enabled}
            isTourPlaying={isTourPlaying}
            compact={!isDesktopViewport && hasInspectSelection}
            onPrevStep={() => {
              setIsTourPlaying(false);
              setFocusTarget(null);
              setActiveStepIndex((i) => Math.max(0, i - 1));
            }}
            onNextStep={() => {
              setIsTourPlaying(false);
              setFocusTarget(null);
              setActiveStepIndex((i) => Math.min(activeRoute.steps.length - 1, i + 1));
            }}
            onToggleTour={handleToggleTour}
            onToggleVoice={voice.toggle}
            onClearRoute={() => {
              setIsTourPlaying(false);
              setActiveRoute(null);
              setInterceptResult(null);
              setActiveStepIndex(0);
              voice.stop();
            }}
          />
        )}
      </div>

      {/* Quiet Desktop Trail & 3D Terrain Key (Bottom-Left when no left panel/inspect card is active) */}
      {activeTab === 'map' && !hasInspectSelection && (
        <div
          aria-label="Trail difficulty legend"
          className="pointer-events-auto fixed bottom-3.5 left-4 z-20 hidden items-center gap-2.5 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/92 px-3 py-1.5 text-[11px] font-semibold text-[var(--color-ink-primary)] shadow-sm backdrop-blur-md xl:inline-flex"
        >
          <span className="inline-flex items-center gap-1">
            <svg className="h-2 w-2 shrink-0" viewBox="0 0 8 8" aria-hidden="true">
              <circle cx="4" cy="4" r="4" fill="#18794E" />
            </svg>
            Green
          </span>
          <span className="inline-flex items-center gap-1">
            <svg className="h-2 w-2 shrink-0" viewBox="0 0 8 8" aria-hidden="true">
              <circle cx="4" cy="4" r="4" fill="#1862B8" />
            </svg>
            Blue
          </span>
          <span className="inline-flex items-center gap-1">
            <svg className="h-2 w-2 shrink-0" viewBox="0 0 8 8" aria-hidden="true">
              <circle cx="4" cy="4" r="4" fill="#CE2D24" />
            </svg>
            Red
          </span>
          <span className="inline-flex items-center gap-1">
            <svg className="h-2 w-2 shrink-0" viewBox="0 0 8 8" aria-hidden="true">
              <circle cx="4" cy="4" r="4" fill="currentColor" />
            </svg>
            Black
          </span>
          <span className="text-[var(--color-ink-muted)]">·</span>
          <span className="text-[var(--color-ink-muted)]">{is3D ? '3D Relief' : '2D Topo'}</span>
        </div>
      )}

      {/* Contextual Map Inspection Glance Card (Map Tab Only) */}
      {activeTab === 'map' && (
        <MapInspectCard
          graph={graph}
          unitSystem={unitSystem}
          originNodeId={originNodeId}
          selectedEdge={selectedEdge}
          selectedPoi={selectedPoi}
          selectedMember={selectedMember}
          selectedNode={selectedNode}
          waitEstimates={waitEstimates}
          opsOverrides={opsOverrides}
          onClose={clearInspection}
          onRouteToNode={handleRouteToNode}
          onSetOriginNode={(nodeId) => {
            setGpsSource('node');
            setOriginNodeId(nodeId);
            clearInspection();
          }}
          onMeetHere={(nodeId, label, note) => {
            clearInspection();
            void handleCreateMeetupPin(nodeId, label, note);
          }}
          onInterceptFriend={handleInterceptFriend}
        />
      )}

      {/* Progressive Disclosure Drawers */}
      <RouteDrawer
        open={activeTab === 'route'}
        graph={graph}
        unitSystem={unitSystem}
        members={members}
        waitEstimates={waitEstimates}
        originNodeId={originNodeId}
        destinationNodeId={destinationNodeId}
        preferences={preferences}
        interceptMode={interceptMode}
        selectedFriendId={selectedFriendId}
        activeRoute={activeRoute}
        interceptResult={interceptResult}
        activeStepIndex={activeStepIndex}
        loading={routeLoading}
        onClose={() => setActiveTab('map')}
        onChangeOrigin={(nodeId) => {
          setGpsSource('node');
          setOriginNodeId(nodeId);
        }}
        onChangeDestination={setDestinationNodeId}
        onChangePreferences={setPreferences}
        onToggleInterceptMode={setInterceptMode}
        onSelectFriend={setSelectedFriendId}
        onCalculate={() => runRouteCalculation()}
        onSelectStep={(idx) => {
          setIsTourPlaying(false);
          setFocusTarget(null);
          setActiveStepIndex(idx);
        }}
      />

      <GroupDrawer
        open={activeTab === 'group'}
        graph={graph}
        unitSystem={unitSystem}
        groupCode={groupCode}
        riderName={riderName}
        sharingActive={sharingActive}
        gpsSource={gpsSource}
        gpsError={gpsError}
        originNodeId={originNodeId}
        members={members}
        meetupPins={meetupPins}
        activeRoute={activeRoute}
        activeStepIndex={activeStepIndex}
        isRecording={recorder.isRecording}
        liveSummary={recorder.liveSummary}
        batteryEstimate={recorder.batteryEstimate}
        savedRuns={recorder.savedRuns}
        replayRun={recorder.replayRun}
        replayIndex={recorder.replayIndex}
        isReplaying={recorder.isReplaying}
        onClose={() => setActiveTab('map')}
        onToggleSharing={handleToggleSharing}
        onJoinOrCreateGroup={handleJoinOrCreateGroup}
        onChangeGpsSource={setGpsSource}
        onChangeOriginNode={(nodeId) => {
          setGpsSource('node');
          setOriginNodeId(nodeId);
        }}
        onFocusMember={(m) => {
          setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 15 });
          setActiveTab('map');
        }}
        onRouteToNode={handleRouteToNode}
        onInterceptFriend={handleInterceptFriend}
        onCreateMeetupPin={handleCreateMeetupPin}
        onDeleteMeetupPin={handleDeleteMeetupPin}
        onCreateShareLink={handleCreateShareLink}
        onStartRecording={recorder.startRecording}
        onStopRecording={recorder.stopAndSave}
        onSelectReplayRun={recorder.setReplayRun}
        onSetReplayIndex={recorder.setReplayIndex}
        onToggleReplayPlay={() => recorder.setIsReplaying((v) => !v)}
        onDeleteRun={recorder.deleteRun}
        onOpenSos={handleOpenSos}
      />

      <MountainDrawer
        open={activeTab === 'mountain'}
        graph={graph}
        unitSystem={unitSystem}
        resorts={resorts}
        waitEstimates={waitEstimates}
        opsOverrides={opsOverrides}
        installedPacks={installedPacks}
        storageBytes={storageBytes}
        offlineMode={offlineMode}
        clockTestActive={clockTestActive}
        activeAlertsCount={lastLiftAlerts.length}
        onClose={() => setActiveTab('map')}
        onToggleUnits={handleToggleUnits}
        onToggleClockTest={() => {
          setDismissedAlertId(null);
          setClockTestActive((v) => !v);
        }}
        onSimulateWindHold={handleSimulateWindHold}
        onSubmitWaitSample={handleSubmitWaitSample}
        onRouteToNode={handleRouteToNode}
        onSelectPoi={handleSelectPoi}
        onMeetAtPoi={(poi) => {
          void handleCreateMeetupPin(
            poi.nodeId,
            `Meet at ${poi.name}`,
            poi.specialtyDish ?? poi.hours,
          );
          setActiveTab('map');
        }}
        onDownloadPack={handleDownloadPack}
        onDeletePack={handleDeletePack}
        onToggleOfflineMode={() => setOfflineMode((v) => !v)}
        onOpenDownloads={() => setDownloadsOpen(true)}
      />

      {/* Hidden Tweaks Bar (?tweaks=1 or Shift+T) */}
      <TweaksBar
        visible={tweaksVisible}
        theme={theme}
        is3D={is3D}
        unitSystem={unitSystem}
        showOnlineTerrain={showOnlineTerrain}
        offlineMode={offlineMode}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggle3D={() => setIs3D((v) => !v)}
        onToggleUnits={handleToggleUnits}
        onToggleOnlineTerrain={() => setShowOnlineTerrain((v) => !v)}
        onToggleOfflineMode={() => setOfflineMode((v) => !v)}
        onClose={() => setTweaksVisible(false)}
      />

      {/* Native <dialog> SOS & Mobile Apps */}
      <SosDialog
        open={sosOpen}
        payload={sosPayload}
        unitSystem={unitSystem}
        onClose={() => setSosOpen(false)}
      />
      <DownloadAppsDialog open={downloadsOpen} onClose={() => setDownloadsOpen(false)} />

      {/* 4-Pillar Bottom Dock */}
      <BottomDock activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
