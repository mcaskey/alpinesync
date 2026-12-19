import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getResortGraph,
  listResortSummaries,
  type InterceptResult,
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
import { GroupDrawer } from './components/GroupDrawer';
import { LastLiftPill } from './components/LastLiftPill';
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
  fetchResortPack,
  fetchResorts,
  fetchSosPayload,
  submitWaitSample,
  updateOpsStatus,
} from './lib/api';
import { SpectatorView } from './pages/SpectatorView';

const DEFAULT_RESORT_ID = 'zermatt-cervinia';
const DEFAULT_GROUP_CODE = 'ALPINE-2026';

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
  const [showOnlineTerrain, setShowOnlineTerrain] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [tweaksVisible, setTweaksVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('tweaks') === '1';
  });

  const [resorts, setResorts] = useState<ResortSummary[]>(() => listResortSummaries());
  const [activeResortId, setActiveResortId] = useState(DEFAULT_RESORT_ID);
  const [graph, setGraph] = useState<ResortGraph>(() => getResortGraph(DEFAULT_RESORT_ID));

  const [activeTab, setActiveTab] = useState<NavTab>('map');
  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);

  // Route & Intercept State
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
  const [routeLoading, setRouteLoading] = useState(false);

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

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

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

  // Load active resort graph
  useEffect(() => {
    let cancelled = false;
    fetchResortPack(activeResortId, offlineMode).then((pack) => {
      if (cancelled) return;
      setGraph(pack.graph);
      const firstNode = pack.graph.nodes[0]?.id ?? '';
      const targetNode =
        pack.graph.nodes[Math.min(3, pack.graph.nodes.length - 1)]?.id ?? firstNode;
      setOriginNodeId(firstNode);
      setDestinationNodeId(targetNode);
      setActiveRoute(null);
      setInterceptResult(null);
      setActiveStepIndex(0);
      setFocusTarget({
        lng: pack.graph.summary.center[0],
        lat: pack.graph.summary.center[1],
        zoom: 13.2,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeResortId, offlineMode]);

  const {
    members,
    meetupPins,
    waitEstimates,
    waitMinutesByLift,
    opsOverrides,
    lastLiftAlerts,
    refresh: refreshGroup,
    setOpsOverrides,
    setMeetupPins,
  } = useGroupSync(DEFAULT_GROUP_CODE, activeResortId, graph, offlineMode, originNodeId);

  useEffect(() => {
    if (members.length > 0 && !selectedFriendId) {
      setSelectedFriendId(members[0].id);
    }
  }, [members, selectedFriendId]);

  const recorder = useRunRecorder(graph, offlineMode);

  const activeResort = useMemo<ResortSummary>(() => {
    return resorts.find((r) => r.id === activeResortId) ?? graph.summary;
  }, [resorts, activeResortId, graph.summary]);

  const userPosition = useMemo(() => {
    const origin = graph.nodes.find((n) => n.id === originNodeId) ?? graph.nodes[0];
    if (!origin) return null;
    return {
      lng: origin.lng,
      lat: origin.lat,
      elevationM: origin.elevationM,
      bearingDeg: 185,
    };
  }, [graph.nodes, originNodeId]);

  // Speak step instruction when active step changes and voice is enabled
  useEffect(() => {
    if (!activeRoute || !activeRoute.found) return;
    const step = activeRoute.steps[activeStepIndex];
    if (step) {
      voice.speak(step.instruction);
    }
  }, [activeRoute, activeStepIndex, voice]);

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

  const handleRouteToNode = useCallback(
    (nodeId: string) => {
      setInterceptMode(false);
      setDestinationNodeId(nodeId);
      setActiveTab('route');
      runRouteCalculation(nodeId, false);
    },
    [runRouteCalculation],
  );

  const handleInterceptFriend = useCallback(
    (friendId: string) => {
      setInterceptMode(true);
      setSelectedFriendId(friendId);
      setActiveTab('route');
      runRouteCalculation(undefined, true, friendId);
    },
    [runRouteCalculation],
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

  const handleCreateMeetupPin = async (nodeId: string, label: string, note: string) => {
    if (!offlineMode && navigator.onLine) {
      const pin = await createMeetupPin(DEFAULT_GROUP_CODE, {
        resortId: graph.summary.id,
        nodeId,
        label,
        note,
        createdBy: 'You',
      });
      setMeetupPins((prev) => [pin, ...prev]);
      setFocusTarget({ lng: pin.lng, lat: pin.lat, zoom: 15 });
    }
  };

  const handleCreateShareLink = async () => {
    if (offlineMode || !navigator.onLine) return null;
    return createShareSession({
      groupCode: DEFAULT_GROUP_CODE,
      resortId: graph.summary.id,
      createdBy: 'You',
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

  const handleSelectPoi = (poi: MountainPoi) => {
    setSelectedPoiId(poi.id);
    setFocusTarget({ lng: poi.lng, lat: poi.lat, zoom: 15 });
  };

  const primaryAlert = lastLiftAlerts[0] ?? null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-bg-canvas)]">
      {/* Full-bleed >= 80% Living Winter Map Stage */}
      <main className="absolute inset-0">
        <AlpineMapStage
          graph={graph}
          theme={theme}
          is3D={is3D}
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
          onSelectNode={(nodeId) => handleRouteToNode(nodeId)}
          onSelectMember={(memberId) => {
            const m = members.find((item) => item.id === memberId);
            if (m) setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 15 });
          }}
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
        onSelectResort={(id) => setActiveResortId(id)}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggle3D={() => setIs3D((v) => !v)}
        onOpenSos={handleOpenSos}
        onOpenDownloads={() => setDownloadsOpen(true)}
        onFocusLocation={(lng, lat, zoom) => setFocusTarget({ lng, lat, zoom })}
        onRouteToNode={handleRouteToNode}
        onSelectPoi={handleSelectPoi}
      />

      {/* Floating Alert & Active Turn-by-Turn Stack */}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex flex-col gap-2 px-3">
        {primaryAlert && (
          <LastLiftPill alert={primaryAlert} onRouteBack={handleRouteToNode} />
        )}

        {activeRoute && activeRoute.found && (
          <TurnByTurnBanner
            route={activeRoute}
            stepIndex={activeStepIndex}
            voiceEnabled={voice.enabled}
            onPrevStep={() => setActiveStepIndex((i) => Math.max(0, i - 1))}
            onNextStep={() =>
              setActiveStepIndex((i) => Math.min(activeRoute.steps.length - 1, i + 1))
            }
            onToggleVoice={voice.toggle}
            onClearRoute={() => {
              setActiveRoute(null);
              setInterceptResult(null);
              setActiveStepIndex(0);
              voice.stop();
            }}
          />
        )}
      </div>

      {/* Progressive Disclosure Drawers */}
      <RouteDrawer
        open={activeTab === 'route'}
        graph={graph}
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
        onChangeOrigin={setOriginNodeId}
        onChangeDestination={setDestinationNodeId}
        onChangePreferences={setPreferences}
        onToggleInterceptMode={setInterceptMode}
        onSelectFriend={setSelectedFriendId}
        onCalculate={() => runRouteCalculation()}
        onSelectStep={setActiveStepIndex}
      />

      <GroupDrawer
        open={activeTab === 'group'}
        graph={graph}
        groupCode={DEFAULT_GROUP_CODE}
        members={members}
        meetupPins={meetupPins}
        isRecording={recorder.isRecording}
        liveSummary={recorder.liveSummary}
        batteryEstimate={recorder.batteryEstimate}
        savedRuns={recorder.savedRuns}
        replayRun={recorder.replayRun}
        replayIndex={recorder.replayIndex}
        isReplaying={recorder.isReplaying}
        onClose={() => setActiveTab('map')}
        onFocusMember={(m) => {
          setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 15 });
          setActiveTab('map');
        }}
        onRouteToNode={handleRouteToNode}
        onInterceptFriend={handleInterceptFriend}
        onCreateMeetupPin={handleCreateMeetupPin}
        onCreateShareLink={handleCreateShareLink}
        onStartRecording={recorder.startRecording}
        onStopRecording={recorder.stopAndSave}
        onSelectReplayRun={recorder.setReplayRun}
        onSetReplayIndex={recorder.setReplayIndex}
        onToggleReplayPlay={() => recorder.setIsReplaying((v) => !v)}
        onDeleteRun={recorder.deleteRun}
      />

      <MountainDrawer
        open={activeTab === 'mountain'}
        graph={graph}
        resorts={resorts}
        waitEstimates={waitEstimates}
        opsOverrides={opsOverrides}
        installedPacks={installedPacks}
        storageBytes={storageBytes}
        offlineMode={offlineMode}
        onClose={() => setActiveTab('map')}
        onSimulateWindHold={handleSimulateWindHold}
        onSubmitWaitSample={handleSubmitWaitSample}
        onRouteToNode={handleRouteToNode}
        onSelectPoi={handleSelectPoi}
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
        showOnlineTerrain={showOnlineTerrain}
        offlineMode={offlineMode}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onToggle3D={() => setIs3D((v) => !v)}
        onToggleOnlineTerrain={() => setShowOnlineTerrain((v) => !v)}
        onToggleOfflineMode={() => setOfflineMode((v) => !v)}
        onClose={() => setTweaksVisible(false)}
      />

      {/* Native <dialog> SOS & Mobile Apps */}
      <SosDialog open={sosOpen} payload={sosPayload} onClose={() => setSosOpen(false)} />
      <DownloadAppsDialog open={downloadsOpen} onClose={() => setDownloadsOpen(false)} />

      {/* 4-Pillar Bottom Dock */}
      <BottomDock activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
