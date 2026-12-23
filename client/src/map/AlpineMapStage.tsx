import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { AlpineMapStageProps } from '@alpinesync/core';
import { buildHillshadePaint, buildWinterStyle, type BasemapMode } from './winterStyle';
import { computeSolarPosition } from './solarPosition';
import {
  normalizeHeadingDeg,
  shortestAngleDeltaDeg,
  type CompassMode,
} from '../lib/compassService';
import { isNativePlatform } from '../lib/nativeBridge';
import {
  bearingToCardinal,
  computeCompassBearing,
  createOfflineElevationSampler,
  type AlpinePeakInfo,
  type OfflineMountainPack,
} from '../lib/offlinePackService';
import {
  resolveRenderConfig,
  type RenderQualityProfile,
} from '../lib/renderProfile';
import {
  FrameSmoothnessMonitor,
  detectWebGL2Renderer,
  type RenderEngineTelemetry,
} from '../lib/frameMonitor';
import { attachAlpineGestures } from './gestureEngine';
import type { TrackCrumbRow } from '../lib/socialService';
import {
  buildSquadHeatmapGeoJson,
  buildSquadRoutesGeoJson,
  buildSquadTrackLinesGeoJson,
  buildUserAccuracyPointGeoJson,
  type SquadMemberRoute,
} from './squadRoutesEngine';
import {
  buildAttractionsGeoJson,
  buildPowderRunsGeoJson,
  type AttractionMapItem,
  type PowderRunCandidate,
} from '../lib/powderEngine';

import {
  buildTrailDifficultyOpacityExpr,
  type TrailDifficultyFilter,
} from '../lib/alpineEnhancements';
import type { FeatureElevationPoint } from '../components/FeatureElevationSparkline';

export interface OsmInspectFeature {
  id: string;
  kind: 'run' | 'lift' | 'spot';
  name: string;
  difficulty?: string;
  liftType?: string;
  status?: string;
  grooming?: string;
  uses?: string;
  description?: string;
  minElevationM?: number;
  maxElevationM?: number;
  maxPitchDeg?: number;
  elevationProfile?: FeatureElevationPoint[];
  coordinates: [number, number][];
  center: [number, number];
  properties: Record<string, unknown>;
}

export interface ExtendedAlpineMapStageProps extends AlpineMapStageProps {
  basemapMode?: BasemapMode;
  showSlopeAngle?: boolean;
  sunHourLocal?: number | null;
  pickMode?: 'origin' | 'destination' | 'meetup' | 'attraction' | null;
  offlinePack?: OfflineMountainPack | null;
  compassMode?: CompassMode;
  liveHeadingDeg?: number | null;
  upMountainBearingOverride?: number | null;
  userAccuracyM?: number | null;
  renderProfile?: RenderQualityProfile;
  saveData?: boolean;
  selectedOsmFeature?: OsmInspectFeature | null;
  trailDifficultyFilter?: TrailDifficultyFilter;
  pitchOverride?: { pitch: number; seq: number } | null;
  flyoverFeatureCoords?: { id: string; coordinates: [number, number][] } | null;
  onFlyoverStateChange?: (active: boolean) => void;
  onSampledUserElevationM?: (elevM: number) => void;
  needsTopology?: boolean;
  compassPanelOpen?: boolean;
  onLongPressMapLocation?: (loc: { lng: number; lat: number; elevationM: number }) => void;
  squadRoutes?: SquadMemberRoute[];
  squadTrackCrumbs?: TrackCrumbRow[];
  showSquadAutoRoutes?: boolean;
  showSquadHeatmap?: boolean;
  heatmapFilterUserId?: string | null;
  onMapBearingChange?: (bearingDeg: number) => void;
  onUserManualRotate?: () => void;
  onUserManualPan?: () => void;
  onSelectSquadRoute?: (memberId: string) => void;
  powderRuns?: PowderRunCandidate[];
  showPowderRuns?: boolean;
  attractions?: AttractionMapItem[];
  showAttractions?: boolean;
  onSelectAttraction?: (attractionId: string) => void;
  onSelectPowderRun?: (edgeId: string) => void;
  onSelectOsmFeature?: (feat: OsmInspectFeature) => void;
  onSelectSkiArea?: (area: { name: string; lng: number; lat: number }) => void;
  onPickMapLocation?: (loc: { lng: number; lat: number; elevationM: number }) => void;
  onViewportNetworkChange?: (net: {
    runFeatures: GeoJSON.Feature[];
    liftFeatures: GeoJSON.Feature[];
    sampleElevationM: (lng: number, lat: number) => number;
  }) => void;
  onViewportPeaksChange?: (peaks: AlpinePeakInfo[]) => void;
  onViewportRailStationsChange?: (
    stations: Array<{
      id: string;
      name: string;
      subclass: string;
      lng: number;
      lat: number;
      elevationM?: number;
    }>,
  ) => void;
  onEngineInfoChange?: (info: RenderEngineTelemetry) => void;
}
import {
  buildActiveRouteGeoJson,
  buildInterceptGeoJson,
  buildLiftsGeoJson,
  buildLiftTicksGeoJson,
  buildNodesGeoJson,
  buildPeaksGeoJson,
  buildPistesGeoJson,
  buildPoisGeoJson,
  buildReplayGeoJson,
  buildSelectedEdgeGeoJson,
  computeUpMountainBearing,
  getPolylineMidpoint,
} from './geojsonBuilders';
import {
  createInterceptRendezvousElement,
  createMeetupMarkerElement,
  createPeakLabelElement,
  createPoiMarkerElement,
  createReplayCursorElement,
  createUserPuckElement,
  createMemberMarkerElement,
} from './markerElements';

const LazySvgAlpineFallback = lazy(() =>
  import('./SvgAlpineFallback').then((m) => ({ default: m.SvgAlpineFallback })),
);

function isWebGLSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    return Boolean(gl2);
  } catch {
    return false;
  }
}

let engineBootstrapped = false;
function bootstrapMapLibreV6Engine(): number {
  const hw =
    typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : 4;
  const optimalWorkers = Math.min(6, Math.max(2, Math.floor(hw / 2)));
  if (engineBootstrapped) return optimalWorkers;
  engineBootstrapped = true;
  try {
    if (
      typeof maplibreWorkerUrl === 'string' &&
      maplibreWorkerUrl.length > 0 &&
      typeof maplibregl.setWorkerUrl === 'function'
    ) {
      maplibregl.setWorkerUrl(maplibreWorkerUrl);
    }
    if (typeof maplibregl.setWorkerCount === 'function') {
      maplibregl.setWorkerCount(optimalWorkers);
    }
    if (typeof maplibregl.setMaxParallelImageRequests === 'function') {
      maplibregl.setMaxParallelImageRequests(24);
    }
    if (typeof maplibregl.prewarm === 'function') {
      maplibregl.prewarm();
    }
  } catch {
    // Safe fallback if worker prewarm is unavailable in test environment
  }
  return optimalWorkers;
}

interface ManagedMarker {
  key: string;
  marker: Marker;
  element: HTMLElement;
  lngLat: [number, number];
  priority: number;
  baseDisplay: string;
  renderSig: string;
  width?: number;
  height?: number;
}

interface BoxRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function rectsOverlap(a: BoxRect, b: BoxRect): boolean {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

const SOURCE_IDS = {
  pistes: 'alpinesync-pistes',
  lifts: 'alpinesync-lifts',
  liftTicks: 'alpinesync-lift-ticks',
  selectedEdge: 'alpinesync-selected-edge',
  selectedOsm: 'alpinesync-selected-osm',
  nodes: 'alpinesync-nodes',
  peaks: 'alpinesync-peaks',
  pois: 'alpinesync-pois',
  activeRoute: 'alpinesync-active-route',
  intercept: 'alpinesync-intercept',
  replay: 'alpinesync-replay',
  userAccuracy: 'alpinesync-user-accuracy',
  squadRoutes: 'alpinesync-squad-routes',
  squadHeatmap: 'alpinesync-squad-heatmap',
  squadTrackLines: 'alpinesync-squad-track-lines',
  powderRuns: 'alpinesync-powder-runs',
  attractions: 'alpinesync-attractions',
} as const;

const DEFAULT_3D_PITCH = 54;
const DEFAULT_TERRAIN_EXAGGERATION = 1.2;
const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const RTT_LAYER_TYPES = new Set([
  'background',
  'fill',
  'line',
  'raster',
  'hillshade',
  'color-relief',
]);

function findFirstNonRttLayerId(map: MapLibreMap, ignoreLayerId?: string): string | undefined {
  const layers = map.getStyle()?.layers;
  if (!layers) return undefined;
  for (let i = 0; i < layers.length; i += 1) {
    const layer = layers[i];
    if (ignoreLayerId && layer.id === ignoreLayerId) continue;
    if (!RTT_LAYER_TYPES.has(layer.type)) {
      return layer.id;
    }
  }
  return undefined;
}

const OSM_SKIAREA_LAYERS = ['osm-skiareas-circle', 'osm-skiareas-label'] as const;
const OSM_FEATURE_HIT_LAYERS = [
  'osm-rail-stations-circle',
  'osm-rail-stations-label',
  'base-railway-hit',
  'base-railway-casing',
  'base-railway-tunnel',
  'osm-lifts-hit',
  'osm-runs-hit',
  'osm-lifts-line',
  'osm-runs-downhill',
  'osm-runs-ungroomed',
  'osm-runs-skitour',
  'osm-runs-nordic',
  'osm-spots-avalanche',
  'osm-spots-halfpipe',
  'osm-spots-park',
  'osm-spots-jump',
  'osm-mountain-pois-circle',
  'osm-mountain-pois-label',
] as const;

const CLOSED_OSM_STATUSES = new Set([
  'abandoned',
  'disused',
  'razed',
  'proposed',
  'construction',
]);

const EARTH_RADIUS_KM = 6371;
function haversineKm(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function extractCoordinates(geometry: GeoJSON.Geometry | null | undefined): [number, number][] {
  if (!geometry) return [];
  if (geometry.type === 'Point') {
    const [lng, lat] = geometry.coordinates;
    return Number.isFinite(lng) && Number.isFinite(lat) ? [[lng, lat]] : [];
  }
  if (geometry.type === 'LineString') {
    return geometry.coordinates
      .filter((c) => Array.isArray(c) && c.length >= 2)
      .map((c): [number, number] => [Number(c[0]), Number(c[1])]);
  }
  if (geometry.type === 'MultiLineString') {
    const pts: [number, number][] = [];
    for (const line of geometry.coordinates) {
      for (const c of line) {
        if (Array.isArray(c) && c.length >= 2) {
          pts.push([Number(c[0]), Number(c[1])]);
        }
      }
    }
    return pts;
  }
  if (geometry.type === 'Polygon' && geometry.coordinates[0]) {
    return geometry.coordinates[0]
      .filter((c) => Array.isArray(c) && c.length >= 2)
      .map((c): [number, number] => [Number(c[0]), Number(c[1])]);
  }
  return [];
}

function buildOsmInspectFeature(
  raw: maplibregl.MapGeoJSONFeature,
  map: MapLibreMap,
  fallbackLngLat: [number, number],
): OsmInspectFeature {
  const rawProps = (raw.properties ?? {}) as Record<string, unknown>;
  const layerId = raw.layer?.id ?? '';
  const isRailStation = layerId.includes('rail-stations');
  const isRailwayLine = layerId.includes('railway');
  const kind: OsmInspectFeature['kind'] =
    layerId.includes('lift') || isRailwayLine
      ? 'lift'
      : isRailStation || layerId.includes('spot') || layerId.includes('mountain-pois')
        ? 'spot'
        : 'run';

  const props = isRailStation
    ? {
        ...rawProps,
        subclass: rawProps.subclass || 'rail_station',
        _isRailStation: true,
      }
    : rawProps;

  const coordinates = extractCoordinates(raw.geometry as GeoJSON.Geometry);
  const center: [number, number] =
    coordinates.length > 0
      ? coordinates[Math.floor(coordinates.length / 2)]
      : fallbackLngLat;

  let minElevationM: number | undefined;
  let maxElevationM: number | undefined;
  let maxPitchDeg: number | undefined;
  let elevationProfile: FeatureElevationPoint[] | undefined;
  if (coordinates.length > 0) {
    const targetSamples = Math.min(24, coordinates.length);
    const sampleIndices: number[] = [];
    if (targetSamples <= 1) {
      sampleIndices.push(0);
    } else {
      for (let i = 0; i < targetSamples; i += 1) {
        const idx = Math.round((i / (targetSamples - 1)) * (coordinates.length - 1));
        if (sampleIndices[sampleIndices.length - 1] !== idx) {
          sampleIndices.push(idx);
        }
      }
    }

    const sampled: FeatureElevationPoint[] = [];
    let cumDistM = 0;
    let prevPt: [number, number] | null = null;
    let prevElev: number | null = null;

    for (const idx of sampleIndices) {
      const pt = coordinates[idx];
      const segDistM = prevPt ? haversineKm(prevPt[0], prevPt[1], pt[0], pt[1]) * 1000 : 0;
      cumDistM += segDistM;
      const elev = map.queryTerrainElevation(pt);
      if (typeof elev === 'number' && Number.isFinite(elev)) {
        const rounded = Math.round(elev);
        minElevationM = minElevationM === undefined ? rounded : Math.min(minElevationM, rounded);
        maxElevationM = maxElevationM === undefined ? rounded : Math.max(maxElevationM, rounded);
        let slopeDeg = 0;
        if (prevElev !== null && segDistM > 3) {
          slopeDeg = Math.min(
            58,
            Math.round((Math.atan2(Math.abs(rounded - prevElev), segDistM) * 180) / Math.PI),
          );
        }
        maxPitchDeg = maxPitchDeg === undefined ? slopeDeg : Math.max(maxPitchDeg, slopeDeg);
        sampled.push({
          distM: Math.round(cumDistM),
          elevM: rounded,
          slopeDeg,
          lngLat: pt,
        });
        prevElev = rounded;
      }
      prevPt = pt;
    }

    if (sampled.length >= 3) {
      elevationProfile = sampled;
    }
  }

  const rawName = String(
    (isRailStation
      ? (props.name ?? props['name:en'])
      : (props['name:en'] ?? props.name)) ??
      props.name_and_type ??
      props.ref ??
      '',
  ).trim();
  const railwayLiftType = isRailwayLine
    ? String(props.subclass ?? '').toLowerCase() === 'funicular'
      ? 'funicular'
      : 'cog_rail'
    : undefined;
  const fallbackName = isRailStation
    ? 'Rail Station'
    : isRailwayLine
      ? railwayLiftType === 'funicular'
        ? 'Mountain Funicular'
        : 'Cog Rail / Mountain Railway'
      : kind === 'lift'
        ? 'Ski Lift'
        : kind === 'spot'
          ? 'Alpine Spot'
          : 'Ski Run';

  return {
    id: String(raw.id ?? props.id ?? `${kind}-${center[0].toFixed(4)}-${center[1].toFixed(4)}`),
    kind,
    name: rawName || fallbackName,
    difficulty: props.difficulty ? String(props.difficulty) : undefined,
    liftType:
      railwayLiftType ??
      (props.lift_type
        ? String(props.lift_type)
        : props.type
          ? String(props.type)
          : undefined),
    status: props.status ? String(props.status) : undefined,
    grooming: props.grooming ? String(props.grooming) : undefined,
    uses: props.uses ? String(props.uses) : undefined,
    description: props.description ? String(props.description) : undefined,
    minElevationM,
    maxElevationM,
    maxPitchDeg,
    elevationProfile,
    coordinates,
    center,
    properties: props,
  };
}

function dedupeOsmFeatures(
  features: Array<{
    id?: string | number;
    properties?: Record<string, any> | null;
    geometry: GeoJSON.Geometry;
  }>,
): GeoJSON.Feature[] {
  const seen = new Set<string>();
  const out: GeoJSON.Feature[] = [];
  for (const f of features) {
    const coords = extractCoordinates(f.geometry as GeoJSON.Geometry);
    if (coords.length < 2) continue;
    const first = coords[0];
    const last = coords[coords.length - 1];
    const key =
      f.id !== undefined && f.id !== null
        ? `id:${String(f.id)}`
        : `${String(f.properties?.name ?? '')}:${first[0].toFixed(5)},${first[1].toFixed(5)}->${last[0].toFixed(5)},${last[1].toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type: 'Feature',
      id: f.id,
      properties: f.properties ? { ...f.properties } : {},
      geometry: f.geometry as GeoJSON.Geometry,
    });
  }
  return out;
}

function getInitialResortZoom(bounds: [number, number, number, number]): number {
  const span = Math.max(Math.abs(bounds[2] - bounds[0]), Math.abs(bounds[3] - bounds[1]));
  if (span > 0.13) return 12.35;
  if (span > 0.09) return 12.65;
  if (span > 0.06) return 13.0;
  return 13.3;
}

export const AlpineMapStage: React.FC<ExtendedAlpineMapStageProps> = React.memo((props) => {
  const {
    graph,
    theme,
    basemapMode = 'topo',
    is3D,
    showOnlineTerrain = true,
    showSlopeAngle = false,
    sunHourLocal = null,
    offlineMode = false,
    offlinePack = null,
    pickMode = null,
    compassMode,
    liveHeadingDeg = null,
    upMountainBearingOverride = null,
    userAccuracyM = null,
    renderProfile = 'auto',
    saveData = false,
    selectedOsmFeature = null,
    trailDifficultyFilter = 'all',
    pitchOverride = null,
    flyoverFeatureCoords = null,
    onFlyoverStateChange,
    onSampledUserElevationM,
    needsTopology = true,
    compassPanelOpen = false,
    onLongPressMapLocation,
    squadRoutes = [],
    squadTrackCrumbs = [],
    showSquadAutoRoutes = false,
    showSquadHeatmap = false,
    heatmapFilterUserId = null,
    onMapBearingChange,
    onUserManualRotate,
    onUserManualPan,
    onSelectSquadRoute,
    powderRuns = [],
    showPowderRuns = false,
    attractions = [],
    showAttractions = false,
    onSelectAttraction,
    onSelectPowderRun,
    mapPadding,
    members,
    meetupPins,
    waitEstimates,
    opsOverrides,
    activeRoute,
    activeStepIndex,
    interceptResult,
    replayTrack,
    replayIndex,
    userPosition,
    focusTarget,
    selectedPoiId,
    selectedEdgeId,
    selectedNodeId,
    topHudOffsetPx,
    unitSystem = 'metric',
    onSelectNode,
    onInspectNode,
    onSelectEdge,
    onSelectMember,
    onSelectPoi,
    onSelectOsmFeature,
    onSelectSkiArea,
    onPickMapLocation,
    onViewportNetworkChange,
    onViewportPeaksChange,
    onViewportRailStationsChange,
    onEngineInfoChange,
    onMapReady,
  } = props;

  const useOnlineCartography = !offlineMode && showOnlineTerrain !== false;
  const isMobileOrNative =
    isNativePlatform() ||
    (typeof window !== 'undefined' && window.innerWidth < 1024);
  const renderConfig = useMemo(
    () =>
      resolveRenderConfig(renderProfile, {
        isNativeOrMobile: isMobileOrNative,
        saveData,
      }),
    [renderProfile, isMobileOrNative, saveData],
  );
  const renderConfigRef = useRef(renderConfig);
  renderConfigRef.current = renderConfig;

  const [slopeProtocolReady, setSlopeProtocolReady] = useState(false);
  useEffect(() => {
    if (!showSlopeAngle || slopeProtocolReady) return;
    let active = true;
    void import('./slopeShader')
      .then(({ registerSlopeAngleProtocol }) => {
        registerSlopeAngleProtocol(maplibregl);
        if (active) setSlopeProtocolReady(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [showSlopeAngle, slopeProtocolReady]);

  const [webglFailed, setWebglFailed] = useState<boolean>(() => !isWebGLSupported());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<ManagedMarker[]>([]);
  const markerPoolRef = useRef<Map<string, ManagedMarker>>(new Map());
  const declutterRafRef = useRef<number | null>(null);
  const lastDeclutterAtRef = useRef<number>(0);
  const styleReadyRef = useRef(false);
  const lastResortIdRef = useRef<string>(graph.summary.id);
  const lastStyleSigRef = useRef<string>('');
  const focusOverrideAtRef = useRef<number>(0);
  const lastFramedStepKeyRef = useRef<string | null>(null);
  const lastEmittedBearingRef = useRef<number | null>(null);
  const lastHeadingAppliedRef = useRef<number | null>(null);
  const isUserDraggingRef = useRef(false);
  const pendingDprRef = useRef<number | null>(null);
  const dprSettleTimerRef = useRef<number | null>(null);
  const lastDprAppliedAtRef = useRef<number>(0);

  const onSelectNodeRef = useRef(onSelectNode);
  const onInspectNodeRef = useRef(onInspectNode);
  const onSelectEdgeRef = useRef(onSelectEdge);
  const onSelectPoiRef = useRef(onSelectPoi);
  const onSelectOsmFeatureRef = useRef(onSelectOsmFeature);
  const onSelectSkiAreaRef = useRef(onSelectSkiArea);
  const onPickMapLocationRef = useRef(onPickMapLocation);
  const onViewportNetworkChangeRef = useRef(onViewportNetworkChange);
  const onViewportPeaksChangeRef = useRef(onViewportPeaksChange);
  const onViewportRailStationsChangeRef = useRef(onViewportRailStationsChange);
  const onEngineInfoChangeRef = useRef(onEngineInfoChange);
  const onMapReadyRef = useRef(onMapReady);
  const onMapBearingChangeRef = useRef(onMapBearingChange);
  const onLongPressMapLocationRef = useRef(onLongPressMapLocation);
  const onUserManualRotateRef = useRef(onUserManualRotate);
  const onUserManualPanRef = useRef(onUserManualPan);
  const onSelectSquadRouteRef = useRef(onSelectSquadRoute);
  const onSelectAttractionRef = useRef(onSelectAttraction);
  const onSelectPowderRunRef = useRef(onSelectPowderRun);
  const pickModeRef = useRef(pickMode);
  const needsTopologyRef = useRef(needsTopology);
  const compassPanelOpenRef = useRef(compassPanelOpen);
  const trailDifficultyFilterRef = useRef<TrailDifficultyFilter>(trailDifficultyFilter);
  const scaleControlRef = useRef<maplibregl.ScaleControl | null>(null);
  const onFlyoverStateChangeRef = useRef(onFlyoverStateChange);
  const onSampledUserElevationMRef = useRef(onSampledUserElevationM);
  const showSlopeAngleRef = useRef(showSlopeAngle);
  const slopeProtocolReadyRef = useRef(slopeProtocolReady);
  const basemapModeRef = useRef(basemapMode);
  const frameMonitorRef = useRef<FrameSmoothnessMonitor | null>(null);
  const topHudOffsetPxRef = useRef(topHudOffsetPx);
  const mapPaddingRef = useRef(mapPadding);
  const is3DRef = useRef(is3D);
  const graphRef = useRef(graph);
  const useOnlineCartographyRef = useRef(useOnlineCartography);
  const offlinePackRef = useRef(offlinePack);
  const compassModeRef = useRef(compassMode);
  const liveHeadingDegRef = useRef(liveHeadingDeg);
  const upMountainBearingOverrideRef = useRef(upMountainBearingOverride);

  onSelectNodeRef.current = onSelectNode;
  onInspectNodeRef.current = onInspectNode;
  onSelectEdgeRef.current = onSelectEdge;
  onSelectPoiRef.current = onSelectPoi;
  onSelectOsmFeatureRef.current = onSelectOsmFeature;
  onSelectSkiAreaRef.current = onSelectSkiArea;
  onPickMapLocationRef.current = onPickMapLocation;
  onViewportNetworkChangeRef.current = onViewportNetworkChange;
  onViewportPeaksChangeRef.current = onViewportPeaksChange;
  onViewportRailStationsChangeRef.current = onViewportRailStationsChange;
  onEngineInfoChangeRef.current = onEngineInfoChange;
  onMapReadyRef.current = onMapReady;
  onMapBearingChangeRef.current = onMapBearingChange;
  onLongPressMapLocationRef.current = onLongPressMapLocation;
  onUserManualRotateRef.current = onUserManualRotate;
  onUserManualPanRef.current = onUserManualPan;
  onSelectSquadRouteRef.current = onSelectSquadRoute;
  onSelectAttractionRef.current = onSelectAttraction;
  onSelectPowderRunRef.current = onSelectPowderRun;
  pickModeRef.current = pickMode;
  needsTopologyRef.current = needsTopology;
  compassPanelOpenRef.current = compassPanelOpen;
  trailDifficultyFilterRef.current = trailDifficultyFilter;
  onFlyoverStateChangeRef.current = onFlyoverStateChange;
  onSampledUserElevationMRef.current = onSampledUserElevationM;
  showSlopeAngleRef.current = showSlopeAngle;
  slopeProtocolReadyRef.current = slopeProtocolReady;
  basemapModeRef.current = basemapMode;
  topHudOffsetPxRef.current = topHudOffsetPx;
  mapPaddingRef.current = mapPadding;
  is3DRef.current = is3D;
  graphRef.current = graph;
  useOnlineCartographyRef.current = useOnlineCartography;
  offlinePackRef.current = offlinePack;
  compassModeRef.current = compassMode;
  liveHeadingDegRef.current = liveHeadingDeg;
  upMountainBearingOverrideRef.current = upMountainBearingOverride;

  const resortBearing3D = useMemo(() => computeUpMountainBearing(graph), [graph]);
  const resortBearing3DRef = useRef(resortBearing3D);
  resortBearing3DRef.current = resortBearing3D;
  const resortZoom = useMemo(
    () => getInitialResortZoom(graph.summary.bounds),
    [graph.summary.bounds],
  );
  const resortZoomRef = useRef(resortZoom);
  resortZoomRef.current = resortZoom;

  const suppressFallbackGraph = useOnlineCartography || Boolean(offlinePack);
  const staticGraphGeoJson = useMemo(
    () => ({
      pistes: suppressFallbackGraph ? EMPTY_FC : buildPistesGeoJson(graph, opsOverrides),
      lifts: suppressFallbackGraph ? EMPTY_FC : buildLiftsGeoJson(graph, opsOverrides, waitEstimates),
      liftTicks: suppressFallbackGraph ? EMPTY_FC : buildLiftTicksGeoJson(graph, opsOverrides),
      nodes: suppressFallbackGraph ? EMPTY_FC : buildNodesGeoJson(graph, unitSystem, selectedNodeId),
      peaks: suppressFallbackGraph ? EMPTY_FC : buildPeaksGeoJson(graph, unitSystem),
      pois: suppressFallbackGraph ? EMPTY_FC : buildPoisGeoJson(graph, selectedPoiId),
    }),
    [
      suppressFallbackGraph,
      graph,
      opsOverrides,
      waitEstimates,
      selectedNodeId,
      selectedPoiId,
      unitSystem,
    ],
  );
  const selectedEdgeGeoJson = useMemo(
    () => buildSelectedEdgeGeoJson(graph, selectedEdgeId),
    [graph, selectedEdgeId],
  );
  const selectedOsmGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!selectedOsmFeature) return EMPTY_FC;
    const features: GeoJSON.Feature[] = [];
    const coords = selectedOsmFeature.coordinates;
    if (coords.length >= 2) {
      features.push({
        type: 'Feature',
        properties: {
          id: selectedOsmFeature.id,
          kind: selectedOsmFeature.kind,
          difficulty: selectedOsmFeature.difficulty ?? '',
        },
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      });
      features.push(
        {
          type: 'Feature',
          properties: { endpoint: 'start', kind: selectedOsmFeature.kind },
          geometry: { type: 'Point', coordinates: coords[0] },
        },
        {
          type: 'Feature',
          properties: { endpoint: 'end', kind: selectedOsmFeature.kind },
          geometry: { type: 'Point', coordinates: coords[coords.length - 1] },
        },
      );
    } else if (selectedOsmFeature.center) {
      features.push({
        type: 'Feature',
        properties: { endpoint: 'spot', kind: selectedOsmFeature.kind },
        geometry: { type: 'Point', coordinates: selectedOsmFeature.center },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [selectedOsmFeature]);
  const activeRouteGeoJson = useMemo(
    () => buildActiveRouteGeoJson(activeRoute, activeStepIndex),
    [activeRoute, activeStepIndex],
  );
  const interceptGeoJson = useMemo(
    () => buildInterceptGeoJson(interceptResult),
    [interceptResult],
  );
  const replayGeoJson = useMemo(
    () => buildReplayGeoJson(replayTrack, replayIndex),
    [replayTrack, replayIndex],
  );
  const userLng = userPosition?.lng ?? null;
  const userLat = userPosition?.lat ?? null;
  const userAccuracyGeoJson = useMemo(
    () =>
      buildUserAccuracyPointGeoJson(
        userLng !== null && userLat !== null
          ? { lng: userLng, lat: userLat, accuracyM: userAccuracyM ?? 24 }
          : null,
      ),
    [userLng, userLat, userAccuracyM],
  );
  const squadRoutesGeoJson = useMemo(
    () => (showSquadAutoRoutes ? buildSquadRoutesGeoJson(squadRoutes) : EMPTY_FC),
    [showSquadAutoRoutes, squadRoutes],
  );
  const squadHeatmapGeoJson = useMemo(
    () =>
      showSquadHeatmap
        ? buildSquadHeatmapGeoJson(squadTrackCrumbs, members, heatmapFilterUserId)
        : EMPTY_FC,
    [showSquadHeatmap, squadTrackCrumbs, members, heatmapFilterUserId],
  );
  const squadTrackLinesGeoJson = useMemo(
    () =>
      showSquadHeatmap
        ? buildSquadTrackLinesGeoJson(squadTrackCrumbs, members, heatmapFilterUserId)
        : EMPTY_FC,
    [showSquadHeatmap, squadTrackCrumbs, members, heatmapFilterUserId],
  );
  const powderRunsGeoJson = useMemo(
    () => (showPowderRuns ? buildPowderRunsGeoJson(powderRuns) : EMPTY_FC),
    [showPowderRuns, powderRuns],
  );
  const attractionsGeoJson = useMemo(
    () => (showAttractions ? buildAttractionsGeoJson(attractions) : EMPTY_FC),
    [showAttractions, attractions],
  );

  const geojsonRef = useRef({
    ...staticGraphGeoJson,
    selectedEdge: selectedEdgeGeoJson,
    selectedOsm: selectedOsmGeoJson,
    activeRoute: activeRouteGeoJson,
    intercept: interceptGeoJson,
    replay: replayGeoJson,
    userAccuracy: userAccuracyGeoJson,
    squadRoutes: squadRoutesGeoJson,
    squadHeatmap: squadHeatmapGeoJson,
    squadTrackLines: squadTrackLinesGeoJson,
    powderRuns: powderRunsGeoJson,
    attractions: attractionsGeoJson,
  });
  geojsonRef.current = {
    ...staticGraphGeoJson,
    selectedEdge: selectedEdgeGeoJson,
    selectedOsm: selectedOsmGeoJson,
    activeRoute: activeRouteGeoJson,
    intercept: interceptGeoJson,
    replay: replayGeoJson,
    userAccuracy: userAccuracyGeoJson,
    squadRoutes: squadRoutesGeoJson,
    squadHeatmap: squadHeatmapGeoJson,
    squadTrackLines: squadTrackLinesGeoJson,
    powderRuns: powderRunsGeoJson,
    attractions: attractionsGeoJson,
  };

  const themeRef = useRef(theme);
  themeRef.current = theme;

  const syncImperativeLayers = (map: MapLibreMap) => {
    const slopeOn = Boolean(showSlopeAngleRef.current && slopeProtocolReadyRef.current);
    if (slopeOn) {
      if (!map.getSource('slope-angle')) {
        map.addSource('slope-angle', {
          type: 'raster',
          tiles: ['slope-angle://{z}/{x}/{y}'],
          tileSize: 256,
          minzoom: 10,
          maxzoom: 15,
        });
      }
      if (!map.getLayer('slope-angle-overlay')) {
        const beforeLayer =
          map.getLayer('topo-contours-minor')
            ? 'topo-contours-minor'
            : map.getLayer('topo-contours-major')
              ? 'topo-contours-major'
              : map.getLayer('osm-runs-casing')
                ? 'osm-runs-casing'
                : undefined;
        map.addLayer(
          {
            id: 'slope-angle-overlay',
            type: 'raster',
            source: 'slope-angle',
            minzoom: 10,
            maxzoom: 15,
            layout: { visibility: 'visible' },
            paint: {
              'raster-opacity': 0.92,
              'raster-fade-duration': 150,
            },
          },
          beforeLayer,
        );
      } else {
        map.setLayoutProperty('slope-angle-overlay', 'visibility', 'visible');
      }
    } else if (map.getLayer('slope-angle-overlay')) {
      map.setLayoutProperty('slope-angle-overlay', 'visibility', 'none');
    }

    const show3DBuildings = Boolean(
      is3DRef.current &&
        renderConfigRef.current.enable3DBuildings &&
        basemapModeRef.current !== 'satellite' &&
        useOnlineCartographyRef.current,
    );
    if (show3DBuildings) {
      if (map.getLayer('base-buildings-3d')) {
        map.setLayoutProperty('base-buildings-3d', 'visibility', 'visible');
      } else if (map.getSource('openmaptiles')) {
        const isDarkTheme = basemapModeRef.current === 'night' || themeRef.current === 'dark';
        map.addLayer(
          {
            id: 'base-buildings-3d',
            type: 'fill-extrusion',
            source: 'openmaptiles',
            'source-layer': 'building',
            minzoom: 14,
            layout: { visibility: 'visible' },
            paint: {
              'fill-extrusion-color': isDarkTheme ? '#243246' : '#DCE4EE',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, 0.86],
            },
          },
          findFirstNonRttLayerId(map, 'base-buildings-3d'),
        );
      }
    } else if (map.getLayer('base-buildings-3d')) {
      map.setLayoutProperty('base-buildings-3d', 'visibility', 'none');
    }

    // Imperatively align 3D/2D label billboard mode & contour contrast without rebuilding style
    const mode3D = is3DRef.current;
    for (const labelLayer of ['osm-runs-labels', 'osm-lifts-labels', 'base-railway-labels']) {
      if (!map.getLayer(labelLayer)) continue;
      map.setLayoutProperty(labelLayer, 'text-pitch-alignment', mode3D ? 'viewport' : 'auto');
      map.setLayoutProperty(labelLayer, 'text-rotation-alignment', mode3D ? 'viewport' : 'auto');
      map.setLayoutProperty(labelLayer, 'symbol-spacing', mode3D ? 320 : 260);
      map.setLayoutProperty(labelLayer, 'text-padding', mode3D ? 14 : 11);
    }
    if (map.getLayer('topo-contours-minor')) {
      map.setPaintProperty('topo-contours-minor', 'line-opacity', mode3D ? 0.52 : 0.72);
    }
    if (map.getLayer('topo-contours-major')) {
      map.setPaintProperty('topo-contours-major', 'line-opacity', mode3D ? 0.68 : 0.85);
    }

    const diffFilter = trailDifficultyFilterRef.current;
    if (map.getLayer('osm-runs-downhill')) {
      map.setPaintProperty(
        'osm-runs-downhill',
        'line-opacity',
        buildTrailDifficultyOpacityExpr(diffFilter, 0.98),
      );
    }
    if (map.getLayer('osm-runs-ungroomed')) {
      map.setPaintProperty(
        'osm-runs-ungroomed',
        'line-opacity',
        buildTrailDifficultyOpacityExpr(diffFilter, 0.96),
      );
    }
    if (map.getLayer('osm-runs-casing')) {
      map.setPaintProperty(
        'osm-runs-casing',
        'line-opacity',
        buildTrailDifficultyOpacityExpr(diffFilter, 0.94),
      );
    }
    if (map.getLayer('osm-runs-labels')) {
      map.setPaintProperty(
        'osm-runs-labels',
        'text-opacity',
        buildTrailDifficultyOpacityExpr(diffFilter, 1),
      );
    }
  };

  const attachOverlayLayers = (map: MapLibreMap) => {
    const data = geojsonRef.current;
    const isDark = themeRef.current === 'dark';
    const hasGlyphs = useOnlineCartographyRef.current;
    const haloColor = isDark ? 'rgba(11, 18, 30, 0.96)' : 'rgba(255, 255, 255, 0.97)';

    const ensureSource = (id: string, fc: GeoJSON.FeatureCollection) => {
      const existing = map.getSource(id) as GeoJSONSource | undefined;
      if (existing) {
        existing.setData(fc);
      } else {
        map.addSource(id, { type: 'geojson', data: fc });
      }
    };

    ensureSource(SOURCE_IDS.pistes, data.pistes);
    ensureSource(SOURCE_IDS.lifts, data.lifts);
    ensureSource(SOURCE_IDS.liftTicks, data.liftTicks);
    ensureSource(SOURCE_IDS.selectedEdge, data.selectedEdge);
    ensureSource(SOURCE_IDS.selectedOsm, data.selectedOsm);
    ensureSource(SOURCE_IDS.nodes, data.nodes);
    ensureSource(SOURCE_IDS.peaks, data.peaks);
    ensureSource(SOURCE_IDS.pois, data.pois);
    ensureSource(SOURCE_IDS.activeRoute, data.activeRoute);
    ensureSource(SOURCE_IDS.intercept, data.intercept);
    ensureSource(SOURCE_IDS.replay, data.replay);
    ensureSource(SOURCE_IDS.userAccuracy, data.userAccuracy);
    ensureSource(SOURCE_IDS.squadRoutes, data.squadRoutes);
    ensureSource(SOURCE_IDS.squadHeatmap, data.squadHeatmap);
    ensureSource(SOURCE_IDS.squadTrackLines, data.squadTrackLines);
    ensureSource(SOURCE_IDS.powderRuns, data.powderRuns);
    ensureSource(SOURCE_IDS.attractions, data.attractions);

    // Ensure 3D terrain state matches is3D toggle whenever style reloads
    if (map.getSource('terrain-dem')) {
      map.setTerrain(
        is3DRef.current
          ? { source: 'terrain-dem', exaggeration: DEFAULT_TERRAIN_EXAGGERATION }
          : null,
      );
    }

    // Insert ALL draped line overlays before the first non-RTT layer (Block B) so terrain stays in 1 single RTT stack
    const firstNonRttId = findFirstNonRttLayerId(map);

    if (!map.getLayer('selected-edge-halo')) {
      map.addLayer(
        {
          id: 'selected-edge-halo',
          type: 'line',
          source: SOURCE_IDS.selectedEdge,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#F4F6F9' : '#1862B8',
            'line-width': 14,
            'line-blur': 2.5,
            'line-opacity': isDark ? 0.55 : 0.45,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('selected-osm-glow')) {
      map.addLayer(
        {
          id: 'selected-osm-glow',
          type: 'line',
          source: SOURCE_IDS.selectedOsm,
          filter: ['==', ['geometry-type'], 'LineString'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#38BDF8',
            'line-width': 14,
            'line-blur': 4,
            'line-opacity': 0.55,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('selected-osm-core')) {
      map.addLayer(
        {
          id: 'selected-osm-core',
          type: 'line',
          source: SOURCE_IDS.selectedOsm,
          filter: ['==', ['geometry-type'], 'LineString'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#7DD3FC' : '#0284C7',
            'line-width': 4.5,
            'line-opacity': 0.96,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('pistes-casing')) {
      map.addLayer(
        {
          id: 'pistes-casing',
          type: 'line',
          source: SOURCE_IDS.pistes,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? 'rgba(9, 15, 26, 0.92)' : 'rgba(255, 255, 255, 0.96)',
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11.5,
              4.5,
              14.5,
              ['case', ['==', ['get', 'difficulty'], 'double_black'], 7.6, 6.6],
            ],
            'line-opacity': ['case', ['get', 'isClosed'], 0.36, 0.95],
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('pistes-open')) {
      map.addLayer(
        {
          id: 'pistes-open',
          type: 'line',
          source: SOURCE_IDS.pistes,
          filter: ['all', ['==', ['get', 'isClosed'], false], ['==', ['get', 'isYellow'], false]],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'difficulty'],
              'green',
              '#18794E',
              'blue',
              '#1862B8',
              'red',
              '#CE2D24',
              'black',
              isDark ? '#E2E8F0' : '#141618',
              'double_black',
              isDark ? '#F8FAFC' : '#090B0E',
              '#1862B8',
            ],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11.5,
              2.4,
              14.5,
              ['case', ['==', ['get', 'difficulty'], 'double_black'], 4.3, 3.6],
            ],
            'line-opacity': 0.98,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('pistes-yellow')) {
      map.addLayer(
        {
          id: 'pistes-yellow',
          type: 'line',
          source: SOURCE_IDS.pistes,
          filter: ['all', ['==', ['get', 'isClosed'], false], ['==', ['get', 'isYellow'], true]],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#C2850A',
            'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 2.3, 14.5, 3.5],
            'line-dasharray': [2.4, 1.7],
            'line-opacity': 0.96,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('pistes-closed')) {
      map.addLayer(
        {
          id: 'pistes-closed',
          type: 'line',
          source: SOURCE_IDS.pistes,
          filter: ['==', ['get', 'isClosed'], true],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['case', ['==', ['get', 'status'], 'wind_hold'], '#B4690E', '#94A3B8'],
            'line-width': 2.6,
            'line-dasharray': [2, 2],
            'line-opacity': 0.52,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('lifts-casing')) {
      map.addLayer(
        {
          id: 'lifts-casing',
          type: 'line',
          source: SOURCE_IDS.lifts,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? 'rgba(12, 18, 28, 0.88)' : 'rgba(255, 255, 255, 0.94)',
            'line-width': 4.8,
            'line-opacity': ['case', ['==', ['get', 'status'], 'closed'], 0.34, 0.9],
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('lifts-open')) {
      map.addLayer(
        {
          id: 'lifts-open',
          type: 'line',
          source: SOURCE_IDS.lifts,
          filter: ['==', ['get', 'status'], 'open'],
          layout: { 'line-cap': 'butt', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#CBD5E1' : '#1E293B',
            'line-width': 2.5,
            'line-opacity': 0.96,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('lifts-hold-closed')) {
      map.addLayer(
        {
          id: 'lifts-hold-closed',
          type: 'line',
          source: SOURCE_IDS.lifts,
          filter: ['!=', ['get', 'status'], 'open'],
          layout: { 'line-cap': 'butt', 'line-join': 'round' },
          paint: {
            'line-color': ['case', ['==', ['get', 'status'], 'wind_hold'], '#D97706', '#94A3B8'],
            'line-width': 2.5,
            'line-dasharray': [2.4, 2],
            'line-opacity': ['case', ['==', ['get', 'status'], 'wind_hold'], 0.92, 0.45],
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('lifts-ticks')) {
      map.addLayer(
        {
          id: 'lifts-ticks',
          type: 'line',
          source: SOURCE_IDS.liftTicks,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['==', ['get', 'status'], 'wind_hold'],
              '#D97706',
              ['!=', ['get', 'status'], 'open'],
              '#94A3B8',
              isDark ? '#E2E8F0' : '#1E293B',
            ],
            'line-width': ['case', ['==', ['get', 'tickKind'], 'terminal'], 2.8, 1.9],
            'line-opacity': [
              'case',
              ['==', ['get', 'status'], 'open'],
              0.94,
              ['==', ['get', 'status'], 'wind_hold'],
              0.9,
              0.44,
            ],
          },
        },
        firstNonRttId,
      );
    }

    // Wide 18px glove-friendly transparent touch hit corridors for pistes & lifts
    if (!map.getLayer('pistes-hit-area')) {
      map.addLayer(
        {
          id: 'pistes-hit-area',
          type: 'line',
          source: SOURCE_IDS.pistes,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000000',
            'line-width': 18,
            'line-opacity': 0.005,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('lifts-hit-area')) {
      map.addLayer(
        {
          id: 'lifts-hit-area',
          type: 'line',
          source: SOURCE_IDS.lifts,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000000',
            'line-width': 18,
            'line-opacity': 0.005,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('intercept-glow')) {
      map.addLayer(
        {
          id: 'intercept-glow',
          type: 'line',
          source: SOURCE_IDS.intercept,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#18794E',
            'line-width': 10,
            'line-blur': 3,
            'line-opacity': 0.3,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('intercept-line')) {
      map.addLayer(
        {
          id: 'intercept-line',
          type: 'line',
          source: SOURCE_IDS.intercept,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#18794E',
            'line-width': 4.4,
            'line-dasharray': [2.2, 1.5],
            'line-opacity': 0.98,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('active-route-glow')) {
      map.addLayer(
        {
          id: 'active-route-glow',
          type: 'line',
          source: SOURCE_IDS.activeRoute,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#60A5FA' : '#1D5FA8',
            'line-width': ['case', ['get', 'isActiveStep'], 16, 11],
            'line-blur': 4,
            'line-opacity': ['case', ['get', 'isActiveStep'], 0.48, 0.28],
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('active-route-core')) {
      map.addLayer(
        {
          id: 'active-route-core',
          type: 'line',
          source: SOURCE_IDS.activeRoute,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#60A5FA' : '#1D5FA8',
            'line-width': ['case', ['get', 'isActiveStep'], 6, 4.2],
            'line-opacity': 0.98,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('replay-track-full')) {
      map.addLayer(
        {
          id: 'replay-track-full',
          type: 'line',
          source: SOURCE_IDS.replay,
          filter: ['==', ['get', 'segment'], 'full'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? 'rgba(96, 165, 250, 0.36)' : 'rgba(29, 95, 168, 0.3)',
            'line-width': 3.2,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('replay-track-travelled')) {
      map.addLayer(
        {
          id: 'replay-track-travelled',
          type: 'line',
          source: SOURCE_IDS.replay,
          filter: ['==', ['get', 'segment'], 'travelled'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? '#60A5FA' : '#1D5FA8',
            'line-width': 4.8,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('squad-tracks-lines')) {
      map.addLayer(
        {
          id: 'squad-tracks-lines',
          type: 'line',
          source: SOURCE_IDS.squadTrackLines,
          minzoom: 13.4,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#1D5FA8'],
            'line-width': 2.6,
            'line-opacity': 0.68,
          },
        },
        firstNonRttId,
      );
    }

    // Auto-Route to Squad Mode (draped line tiers in Stack 0)
    if (!map.getLayer('squad-routes-casing')) {
      map.addLayer(
        {
          id: 'squad-routes-casing',
          type: 'line',
          source: SOURCE_IDS.squadRoutes,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': isDark ? 'rgba(9, 15, 26, 0.88)' : 'rgba(255, 255, 255, 0.92)',
            'line-width': 7.5,
            'line-opacity': 0.9,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('squad-routes-line')) {
      map.addLayer(
        {
          id: 'squad-routes-line',
          type: 'line',
          source: SOURCE_IDS.squadRoutes,
          filter: ['==', ['get', 'isDirectFallback'], false],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#1D5FA8'],
            'line-width': 4.0,
            'line-opacity': 0.95,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('squad-routes-direct')) {
      map.addLayer(
        {
          id: 'squad-routes-direct',
          type: 'line',
          source: SOURCE_IDS.squadRoutes,
          filter: ['==', ['get', 'isDirectFallback'], true],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#1D5FA8'],
            'line-width': 3.2,
            'line-dasharray': [2.5, 2.0],
            'line-opacity': 0.85,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('squad-routes-hit')) {
      map.addLayer(
        {
          id: 'squad-routes-hit',
          type: 'line',
          source: SOURCE_IDS.squadRoutes,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000000',
            'line-width': 18,
            'line-opacity': 0.005,
          },
        },
        firstNonRttId,
      );
    }

    // Powder potential runs overlay (draped line tiers in Stack 0)
    if (!map.getLayer('powder-runs-glow')) {
      map.addLayer(
        {
          id: 'powder-runs-glow',
          type: 'line',
          source: SOURCE_IDS.powderRuns,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'tier'],
              'prime',
              '#06B6D4',
              'likely',
              '#0EA5E9',
              'stash',
              '#8B5CF6',
              '#64748B',
            ],
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 7, 15, 11],
            'line-opacity': 0.28,
            'line-blur': 2.5,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('powder-runs-line')) {
      map.addLayer(
        {
          id: 'powder-runs-line',
          type: 'line',
          source: SOURCE_IDS.powderRuns,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': [
              'match',
              ['get', 'tier'],
              'prime',
              '#06B6D4',
              'likely',
              '#0EA5E9',
              'stash',
              '#8B5CF6',
              '#64748B',
            ],
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3.0, 15, 4.6],
            'line-opacity': 0.94,
          },
        },
        firstNonRttId,
      );
    }

    if (!map.getLayer('powder-runs-hit')) {
      map.addLayer(
        {
          id: 'powder-runs-hit',
          type: 'line',
          source: SOURCE_IDS.powderRuns,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000000',
            'line-width': 18,
            'line-opacity': 0.005,
          },
        },
        firstNonRttId,
      );
    }

    // Block B (Non-RTT) Overlays: Heatmap, GPS Accuracy Circle, Points & Symbols
    if (!map.getLayer('selected-osm-endpoints')) {
      map.addLayer({
        id: 'selected-osm-endpoints',
        type: 'circle',
        source: SOURCE_IDS.selectedOsm,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#38BDF8',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.2,
          'circle-opacity': 0.98,
        },
      });
    }

    // GPU Squad Track Heatmap (non-RTT layer in Block B)
    if (!map.getLayer('squad-tracks-heatmap')) {
      map.addLayer({
        id: 'squad-tracks-heatmap',
        type: 'heatmap',
        source: SOURCE_IDS.squadHeatmap,
        maxzoom: 17,
        paint: {
          'heatmap-weight': ['coalesce', ['get', 'weight'], 1],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 0.85, 15, 1.8],
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(56, 189, 248, 0)',
            0.2,
            'rgba(56, 189, 248, 0.55)',
            0.45,
            'rgba(245, 158, 11, 0.72)',
            0.75,
            'rgba(239, 68, 68, 0.85)',
            1,
            'rgba(254, 240, 138, 0.95)',
          ],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 14, 15, 28],
          'heatmap-opacity': 0.78,
        },
      });
    }

    // Live self GPS accuracy halo (non-RTT circle layer so 1Hz GPS fixes never invalidate Stack 0 RTT textures)
    if (!map.getLayer('user-accuracy-circle')) {
      map.addLayer({
        id: 'user-accuracy-circle',
        type: 'circle',
        source: SOURCE_IDS.userAccuracy,
        paint: {
          'circle-pitch-alignment': 'map',
          'circle-radius': [
            'interpolate',
            ['exponential', 2],
            ['zoom'],
            10,
            ['coalesce', ['get', 'radiusZ10'], 1],
            18,
            ['coalesce', ['get', 'radiusZ18'], 42],
          ],
          'circle-color': isDark ? '#3B82F6' : '#1D5FA8',
          'circle-opacity': 0.14,
          'circle-stroke-color': isDark ? '#60A5FA' : '#1D5FA8',
          'circle-stroke-width': 1.4,
          'circle-stroke-opacity': 0.45,
        },
      });
    }

    if (hasGlyphs && !map.getLayer('squad-routes-labels')) {
      map.addLayer({
        id: 'squad-routes-labels',
        type: 'symbol',
        source: SOURCE_IDS.squadRoutes,
        layout: {
          'symbol-placement': 'line-center',
          'text-field': ['get', 'etaLabel'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11,
          'text-padding': 6,
        },
        paint: {
          'text-color': isDark ? '#F8FAFC' : '#0F172A',
          'text-halo-color': haloColor,
          'text-halo-width': 2.2,
        },
      });
    }

    if (hasGlyphs && !map.getLayer('powder-runs-labels')) {
      map.addLayer({
        id: 'powder-runs-labels',
        type: 'symbol',
        source: SOURCE_IDS.powderRuns,
        minzoom: 12.2,
        layout: {
          'symbol-placement': 'line-center',
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10.5,
          'text-padding': 6,
        },
        paint: {
          'text-color': isDark ? '#ECFEFF' : '#083344',
          'text-halo-color': haloColor,
          'text-halo-width': 2.2,
        },
      });
    }

    // Community mountain attractions (kickers, powder stashes, viewpoints)
    if (!map.getLayer('attractions-ring')) {
      map.addLayer({
        id: 'attractions-ring',
        type: 'circle',
        source: SOURCE_IDS.attractions,
        paint: {
          'circle-radius': 10.5,
          'circle-color': 'rgba(0, 0, 0, 0)',
          'circle-stroke-color': [
            'match',
            ['get', 'visibility'],
            'private',
            '#9333EA',
            'group',
            '#1D5FA8',
            ['match', ['get', 'category'], 'kicker', '#D97706', '#0D9488'],
          ],
          'circle-stroke-width': 2.4,
          'circle-stroke-opacity': 0.9,
        },
      });
    }

    if (!map.getLayer('attractions-circle')) {
      map.addLayer({
        id: 'attractions-circle',
        type: 'circle',
        source: SOURCE_IDS.attractions,
        paint: {
          'circle-radius': 6.4,
          'circle-color': [
            'match',
            ['get', 'visibility'],
            'private',
            '#9333EA',
            'group',
            '#1D5FA8',
            ['match', ['get', 'category'], 'kicker', '#D97706', '#0D9488'],
          ],
          'circle-stroke-color': isDark ? '#0D141F' : '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
    }

    if (!map.getLayer('attractions-hit')) {
      map.addLayer({
        id: 'attractions-hit',
        type: 'circle',
        source: SOURCE_IDS.attractions,
        paint: {
          'circle-radius': 16,
          'circle-color': '#000000',
          'circle-opacity': 0.005,
        },
      });
    }

    if (hasGlyphs && !map.getLayer('attractions-label')) {
      map.addLayer({
        id: 'attractions-label',
        type: 'symbol',
        source: SOURCE_IDS.attractions,
        minzoom: 12,
        layout: {
          'symbol-sort-key': 15,
          'text-field': ['get', 'title'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11,
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          'text-radial-offset': 0.85,
          'text-padding': 5,
          'text-max-width': 10,
        },
        paint: {
          'text-color': isDark ? '#F8FAFC' : '#0F172A',
          'text-halo-color': haloColor,
          'text-halo-width': 2,
        },
      });
    }

    // POI dots (restaurants, viewpoints, patrol, restrooms)
    if (!map.getLayer('pois-circles')) {
      map.addLayer({
        id: 'pois-circles',
        type: 'circle',
        source: SOURCE_IDS.pois,
        minzoom: 12.1,
        paint: {
          'circle-radius': ['case', ['get', 'isSelected'], 7.2, 5.2],
          'circle-color': [
            'match',
            ['get', 'kind'],
            'restaurant',
            '#18794E',
            'patrol',
            '#B91C1C',
            'viewpoint',
            '#1862B8',
            '#475569',
          ],
          'circle-stroke-color': isDark ? '#0D141F' : '#FFFFFF',
          'circle-stroke-width': 1.8,
        },
      });
    }

    // Station, junction, village & summit circles
    if (!map.getLayer('nodes-circles')) {
      map.addLayer({
        id: 'nodes-circles',
        type: 'circle',
        source: SOURCE_IDS.nodes,
        paint: {
          'circle-radius': [
            'case',
            ['get', 'isSelected'],
            7.8,
            ['match', ['get', 'kind'], 'summit', 6.2, 'village', 6.2, 'hut', 5.2, 4.3],
          ],
          'circle-color': [
            'case',
            ['get', 'isSelected'],
            isDark ? '#60A5FA' : '#1862B8',
            isDark ? '#1E293B' : '#FFFFFF',
          ],
          'circle-stroke-color': isDark ? '#F8FAFC' : '#0F172A',
          'circle-stroke-width': ['case', ['get', 'isSelected'], 2.4, 2.0],
        },
      });
    }

    // GPU Collision-Managed Symbol Layers (when online vector glyphs are active)
    if (hasGlyphs) {
      // 1. Downhill directional flow chevrons along pistes
      if (!map.getLayer('pistes-arrows')) {
        map.addLayer({
          id: 'pistes-arrows',
          type: 'symbol',
          source: SOURCE_IDS.pistes,
          minzoom: 12.2,
          filter: ['==', ['get', 'isClosed'], false],
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 140,
            'symbol-sort-key': 22,
            'text-field': '▸',
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
            'text-keep-upright': false,
            'text-rotation-alignment': 'map',
            'text-padding': 4,
          },
          paint: {
            'text-color': [
              'match',
              ['get', 'difficulty'],
              'green',
              '#14693D',
              'blue',
              '#14539E',
              'red',
              '#B91C1C',
              'yellow',
              '#A16207',
              isDark ? '#F1F5F9' : '#0F172A',
            ],
            'text-halo-color': haloColor,
            'text-halo-width': 1.6,
          },
        });
      }

      // 2. Piste number & trail name labels along slopes
      if (!map.getLayer('pistes-labels')) {
        map.addLayer({
          id: 'pistes-labels',
          type: 'symbol',
          source: SOURCE_IDS.pistes,
          minzoom: 11.8,
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 240,
            'symbol-sort-key': 14,
            'text-field': ['get', 'displayLabel'],
            'text-font': ['Noto Sans Bold'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 11.8, 10.5, 15, 12.5],
            'text-max-angle': 35,
            'text-padding': 8,
          },
          paint: {
            'text-color': [
              'match',
              ['get', 'difficulty'],
              'green',
              isDark ? '#4ADE80' : '#14693D',
              'blue',
              isDark ? '#60A5FA' : '#14539E',
              'red',
              isDark ? '#F87171' : '#B91C1C',
              'yellow',
              isDark ? '#FBBF24' : '#9A6B04',
              isDark ? '#F8FAFC' : '#0F172A',
            ],
            'text-halo-color': haloColor,
            'text-halo-width': 2.2,
          },
        });
      }

      // 3. Lift names & live queue badges along lift cables
      if (!map.getLayer('lifts-labels')) {
        map.addLayer({
          id: 'lifts-labels',
          type: 'symbol',
          source: SOURCE_IDS.lifts,
          minzoom: 11.8,
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 280,
            'symbol-sort-key': 12,
            'text-field': ['get', 'displayLabel'],
            'text-font': ['Noto Sans Bold'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 11.8, 10.5, 15, 12],
            'text-max-angle': 30,
            'text-padding': 10,
          },
          paint: {
            'text-color': [
              'case',
              ['==', ['get', 'status'], 'wind_hold'],
              isDark ? '#FBBF24' : '#B45309',
              isDark ? '#E2E8F0' : '#1E293B',
            ],
            'text-halo-color': haloColor,
            'text-halo-width': 2.2,
          },
        });
      }

      // 4. Mountain Places (restaurants, viewpoints, patrol, restrooms)
      if (!map.getLayer('pois-labels')) {
        map.addLayer({
          id: 'pois-labels',
          type: 'symbol',
          source: SOURCE_IDS.pois,
          minzoom: 12.5,
          layout: {
            'symbol-sort-key': ['get', 'sortKey'],
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 10.5,
            'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
            'text-radial-offset': 0.72,
            'text-padding': 6,
            'text-max-width': 11,
          },
          paint: {
            'text-color': [
              'match',
              ['get', 'kind'],
              'restaurant',
              isDark ? '#86EFAC' : '#14532D',
              'patrol',
              isDark ? '#FCA5A5' : '#991B1B',
              'viewpoint',
              isDark ? '#93C5FD' : '#1E3A8A',
              isDark ? '#CBD5E1' : '#334155',
            ],
            'text-halo-color': haloColor,
            'text-halo-width': 2.0,
          },
        });
      }

      // 5. Named Mountain Hubs, Villages, Lift Tops & Summits
      if (!map.getLayer('nodes-labels')) {
        map.addLayer({
          id: 'nodes-labels',
          type: 'symbol',
          source: SOURCE_IDS.nodes,
          minzoom: 10.8,
          layout: {
            'symbol-sort-key': ['get', 'sortKey'],
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': [
              'case',
              ['get', 'isMajor'],
              ['interpolate', ['linear'], ['zoom'], 11, 11.5, 14.5, 13],
              ['interpolate', ['linear'], ['zoom'], 12, 10.5, 14.5, 11.8],
            ],
            'text-line-height': 1.15,
            'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
            'text-radial-offset': 0.78,
            'text-padding': 8,
            'text-max-width': 11,
          },
          paint: {
            'text-color': isDark ? '#F8FAFC' : '#0F172A',
            'text-halo-color': haloColor,
            'text-halo-width': 2.3,
          },
        });
      }

      // 6. Primary Resort Peaks (highest collision priority on 3D summits)
      if (!map.getLayer('peaks-labels')) {
        map.addLayer({
          id: 'peaks-labels',
          type: 'symbol',
          source: SOURCE_IDS.peaks,
          minzoom: 10.2,
          layout: {
            'symbol-sort-key': 1,
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11.5, 14.5, 13.5],
            'text-line-height': 1.15,
            'text-anchor': 'bottom',
            'text-offset': [0, -0.3],
            'text-padding': 12,
          },
          paint: {
            'text-color': isDark ? '#F8FAFC' : '#0F172A',
            'text-halo-color': haloColor,
            'text-halo-width': 2.5,
          },
        });
      }
    }
  };

  const declutterMarkers = () => {
    const map = mapRef.current;
    const container = containerRef.current;
    const entries = markersRef.current;
    if (!map || !container || entries.length === 0) return;

    if (entries.length === 1) {
      const only = entries[0];
      if (only.element.style.display !== only.baseDisplay) {
        only.element.style.display = only.baseDisplay;
      }
      return;
    }

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width === 0 || containerRect.height === 0) return;

    const pad = mapPaddingRef.current;
    const safeTop =
      containerRect.height > 280
        ? Math.max(60, topHudOffsetPxRef.current ?? 60, pad?.top ?? 0)
        : 8;
    const safeBottom =
      containerRect.height > 280 ? Math.max(76, pad?.bottom ? Math.min(pad.bottom, 160) : 76) : 8;
    const safeLeft = Math.max(14, pad?.left ? Math.min(pad.left, 400) : 14);
    const safeRight = 14;

    const sorted = [...entries].sort((a, b) => a.priority - b.priority);

    // Phase 1: batch project & measure currently visible elements before mutating styles
    const visibilityDecisions: boolean[] = new Array(sorted.length).fill(false);
    const rects: Array<DOMRect | null> = new Array(sorted.length).fill(null);

    for (let i = 0; i < sorted.length; i += 1) {
      const entry = sorted[i];
      const pt = map.project(entry.lngLat);
      const inBounds =
        pt.x >= -10 &&
        pt.x <= containerRect.width + 10 &&
        pt.y >= -10 &&
        pt.y <= containerRect.height + 10;
      visibilityDecisions[i] = inBounds;
      if (inBounds) {
        if (entry.width === undefined || entry.height === undefined) {
          entry.width = entry.element.offsetWidth || 36;
          entry.height = entry.element.offsetHeight || 36;
        }
        const w = entry.width;
        const h = entry.height;
        const left = containerRect.left + pt.x - w / 2;
        const top = containerRect.top + pt.y - h / 2;
        rects[i] = new DOMRect(left, top, w, h);
      }
    }

    const placed: BoxRect[] = [];
    for (let i = 0; i < sorted.length; i += 1) {
      if (!visibilityDecisions[i]) continue;
      const rect = rects[i];
      if (!rect || rect.width === 0 || rect.height === 0) continue;

      if (
        rect.left < containerRect.left + safeLeft ||
        rect.right > containerRect.right - safeRight ||
        rect.top < containerRect.top + safeTop ||
        rect.bottom > containerRect.bottom - safeBottom
      ) {
        visibilityDecisions[i] = false;
        continue;
      }

      const padded: BoxRect = {
        left: rect.left - 4,
        top: rect.top - 4,
        right: rect.right + 4,
        bottom: rect.bottom + 4,
      };

      if (placed.some((existing) => rectsOverlap(padded, existing))) {
        visibilityDecisions[i] = false;
        continue;
      }

      placed.push(padded);
    }

    // Phase 2: batch DOM writes
    for (let i = 0; i < sorted.length; i += 1) {
      const entry = sorted[i];
      const targetDisplay = visibilityDecisions[i] ? entry.baseDisplay : 'none';
      if (entry.element.style.display !== targetDisplay) {
        entry.element.style.display = targetDisplay;
      }
    }
  };

  const scheduleDeclutter = (force = false) => {
    const map = mapRef.current;
    if (!force && map?.isMoving()) {
      const now = performance.now();
      if (now - lastDeclutterAtRef.current < 95) {
        return;
      }
      lastDeclutterAtRef.current = now;
    }
    if (declutterRafRef.current !== null) {
      cancelAnimationFrame(declutterRafRef.current);
    }
    declutterRafRef.current = requestAnimationFrame(() => {
      declutterRafRef.current = null;
      lastDeclutterAtRef.current = performance.now();
      declutterMarkers();
    });
  };

  // Initialize MapLibre GL JS v6 (WebGL2) instance with 3D DEM Terrain & Up-Mountain Framing
  useEffect(() => {
    if (webglFailed || !containerRef.current) return;

    const workerCount = bootstrapMapLibreV6Engine();
    let map: MapLibreMap;
    try {
      const cfg = renderConfigRef.current;
      map = new maplibregl.Map({
        container: containerRef.current,
        style: buildWinterStyle({
          theme,
          basemapMode,
          is3D,
          unitSystem,
          offlineMode,
          showOnlineTerrain,
          showSlopeAngle: showSlopeAngle && slopeProtocolReady,
          enable3DBuildings: cfg.enable3DBuildings,
          fineContours: cfg.fineContours,
          sunHourLocal,
          mountainLatLng: [graph.summary.center[1], graph.summary.center[0]],
          graph,
          offlinePack,
        }),
        center: graph.summary.center,
        zoom: resortZoom,
        pitch: is3D ? DEFAULT_3D_PITCH : 0,
        bearing: is3D ? resortBearing3D : 0,
        maxPitch: 68,
        pixelRatio: cfg.pixelRatio,
        maxTileCacheSize: cfg.maxTileCacheSize,
        maxTileCacheZoomLevels: cfg.maxTileCacheZoomLevels,
        cancelPendingTileRequestsWhileZooming: true,
        fadeDuration: 50,
        dragPan: { linearity: 0.2, maxSpeed: 2200, deceleration: 2500 },
        touchPitch: true,
        refreshExpiredTiles: false,
        attributionControl: false,
        canvasContextAttributes: {
          antialias: true,
          powerPreference: 'high-performance',
          failIfMajorPerformanceCaveat: false,
        },
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    mapRef.current = map;
    lastStyleSigRef.current = `${theme}|${basemapMode}|${renderConfigRef.current.fineContours ? 'fc1' : 'fc0'}|${unitSystem}|${useOnlineCartography ? 'online' : `${graph.summary.id}|${offlinePack?.id ?? 'nopack'}`}`;

    const elevationCache = new Map<string, number>();
    const queryQuantizedElevation = (lng: number, lat: number): number => {
      const key = `${(lng * 5000) | 0},${(lat * 5000) | 0}`;
      const cached = elevationCache.get(key);
      if (cached !== undefined) return cached;
      const elev = map.queryTerrainElevation([lng, lat]);
      const resolved =
        typeof elev === 'number' && Number.isFinite(elev)
          ? elev
          : graphRef.current.summary.baseElevationM;
      if (elevationCache.size > 2048) {
        elevationCache.clear();
      }
      elevationCache.set(key, resolved);
      return resolved;
    };

    const frameMonitor = new FrameSmoothnessMonitor({
      profile: renderConfigRef.current.profile,
      basePixelRatio: renderConfigRef.current.pixelRatio,
      onStepDownDpr: (nextDpr) => {
        pendingDprRef.current = nextDpr;
      },
      onRestoreDpr: (nextDpr) => {
        pendingDprRef.current = nextDpr;
      },
    });
    frameMonitorRef.current = frameMonitor;

    const detachGestures = attachAlpineGestures(map, {
      getElevationM: queryQuantizedElevation,
      onLongPress: (loc) => {
        onLongPressMapLocationRef.current?.(loc);
      },
    });

    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: true,
        showCompass: !compassModeRef.current,
      }),
      'bottom-right',
    );

    const scaleControl = new maplibregl.ScaleControl({
      maxWidth: 96,
      unit: unitSystem === 'imperial' ? 'imperial' : 'metric',
    });
    scaleControlRef.current = scaleControl;
    map.addControl(scaleControl, 'bottom-left');

    let lastThrottledBearingAt = 0;
    const syncBearing = (forceEmit = false) => {
      const rounded = Math.round(normalizeHeadingDeg(map.getBearing())) % 360;
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--alpine-map-bearing', `${-rounded}deg`);
      }
      if (!onMapBearingChangeRef.current) return;
      if (!forceEmit) {
        if (!compassPanelOpenRef.current) return;
        const now = Date.now();
        if (now - lastThrottledBearingAt < 160) return;
        lastThrottledBearingAt = now;
      }
      if (lastEmittedBearingRef.current !== rounded) {
        lastEmittedBearingRef.current = rounded;
        onMapBearingChangeRef.current(rounded);
      }
    };

    map.on('rotate', () => syncBearing(false));
    map.on('rotateend', () => {
      isUserDraggingRef.current = false;
      syncBearing(true);
    });
    map.on('rotatestart', (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) {
        isUserDraggingRef.current = true;
        if (
          compassModeRef.current &&
          compassModeRef.current !== 'north-up' &&
          compassModeRef.current !== 'free'
        ) {
          onUserManualRotateRef.current?.();
        }
      }
    });

    // Silent error handler so optional online tiles never crash when offline
    map.on('error', () => {
      // Intentionally swallowed for resilient offline transitions
    });

    map.on('style.load', () => {
      styleReadyRef.current = true;
      syncImperativeLayers(map);
      attachOverlayLayers(map);
      const [lodMaxZoom, lodRatio] = renderConfigRef.current.terrainLod;
      if (typeof map.setSourceTileLodParams === 'function') {
        try {
          if (map.getSource('terrain-dem')) {
            map.setSourceTileLodParams(lodMaxZoom, lodRatio, 'terrain-dem');
          }
          if (map.getSource('hillshade-dem')) {
            map.setSourceTileLodParams(lodMaxZoom, lodRatio, 'hillshade-dem');
          }
        } catch {
          // Ignore LOD errors on offline style
        }
      }
      if (pendingResortJumpRef.current) {
        pendingResortJumpRef.current = false;
        map.jumpTo({
          center: graphRef.current.summary.center,
          zoom: resortZoomRef.current,
          pitch: is3DRef.current ? DEFAULT_3D_PITCH : 0,
          bearing: is3DRef.current ? resortBearing3DRef.current : 0,
          padding: mapPaddingRef.current ?? { top: 64, right: 24, bottom: 68, left: 24 },
        });
      }
      scheduleDeclutter();
    });

    map.on('load', () => {
      styleReadyRef.current = true;
      syncImperativeLayers(map);
      attachOverlayLayers(map);
      scheduleDeclutter();
      syncBearing(true);
      const gl = (map.painter as { context?: { gl?: WebGL2RenderingContext } } | undefined)?.context?.gl;
      onEngineInfoChangeRef.current?.({
        engine: 'MapLibre GL JS v6 · WebGL2',
        gpuRenderer: detectWebGL2Renderer(gl),
        workerCount,
        pixelRatio: renderConfigRef.current.pixelRatio,
        fps: frameMonitor.getFps(),
        refreshHz: frameMonitor.getEstimatedRefreshHz(),
      });
      onMapReadyRef.current?.();
    });

    let lastNetworkSig = '';
    let emitTimer: number | null = null;
    let emitIdleHandle: number | null = null;

    const emitViewportNetworkNow = () => {
      if (!styleReadyRef.current || map.isMoving()) return;

      if (!useOnlineCartographyRef.current && offlinePackRef.current) {
        const activePack = offlinePackRef.current;
        const offlineSig = `offline:${activePack.id}:${activePack.runFeatures.length}:${activePack.liftFeatures.length}`;
        if (offlineSig === lastNetworkSig) return;
        lastNetworkSig = offlineSig;
        onViewportNetworkChangeRef.current?.({
          runFeatures: activePack.runFeatures,
          liftFeatures: activePack.liftFeatures,
          sampleElevationM: createOfflineElevationSampler(activePack),
        });
        onViewportPeaksChangeRef.current?.(activePack.peaks);
        return;
      }

      if (needsTopologyRef.current && map.getSource('openskimap') && onViewportNetworkChangeRef.current) {
        try {
          const rawRuns = map.querySourceFeatures('openskimap', { sourceLayer: 'runs' });
          const rawLifts = map.querySourceFeatures('openskimap', { sourceLayer: 'lifts' });
          const isOperating = (f: GeoJSON.Feature) => {
            const status = String(f.properties?.status ?? 'operating').toLowerCase();
            return !CLOSED_OSM_STATUSES.has(status);
          };
          const runFeatures = dedupeOsmFeatures(rawRuns).filter(isOperating);
          const liftFeatures = dedupeOsmFeatures(rawLifts).filter(isOperating);

          if (map.getSource('openmaptiles')) {
            const rawTransport = map.querySourceFeatures('openmaptiles', {
              sourceLayer: 'transportation',
            });
            const railRaw = rawTransport.filter((f) => {
              const p = f.properties ?? {};
              const cls = String(p.class ?? '');
              const sub = String(p.subclass ?? '');
              const svc = String(p.service ?? '');
              if (['yard', 'siding', 'spur', 'crossover'].includes(svc)) return false;
              return (
                cls === 'rail' ||
                (cls === 'transit' && ['funicular', 'tram', 'light_rail', 'rail'].includes(sub))
              );
            });
            const railFeatures = dedupeOsmFeatures(railRaw).map((feat) => {
              const sub = String(feat.properties?.subclass ?? '').toLowerCase();
              const isFunicular = sub === 'funicular';
              return {
                ...feat,
                properties: {
                  ...feat.properties,
                  liftType: isFunicular ? 'funicular' : 'cog_rail',
                  name: String(
                    feat.properties?.name ??
                      (isFunicular ? 'Funicular Railway' : 'Mountain Cog Rail'),
                  ),
                  oneway: 'no',
                  status: 'operating',
                },
              };
            });
            liftFeatures.push(...railFeatures);
          }

          const netSig = `online:${runFeatures.length}:${liftFeatures.length}:${String(runFeatures[0]?.id ?? '')}:${String(liftFeatures[0]?.id ?? '')}`;
          if (netSig !== lastNetworkSig) {
            lastNetworkSig = netSig;
            onViewportNetworkChangeRef.current({
              runFeatures,
              liftFeatures,
              sampleElevationM: queryQuantizedElevation,
            });
          }
        } catch {
          // Source may not be loaded yet during rapid panning
        }
      }

      if (map.getSource('openmaptiles') && onViewportPeaksChangeRef.current) {
        try {
          const center = map.getCenter();
          const rawPeaks = map.querySourceFeatures('openmaptiles', { sourceLayer: 'mountain_peak' });
          const seenNames = new Set<string>();
          const peaks: AlpinePeakInfo[] = [];

          for (const rawPeak of rawPeaks) {
            if (rawPeak.geometry?.type !== 'Point') continue;
            const [lng, lat] = rawPeak.geometry.coordinates;
            if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

            const props = (rawPeak.properties ?? {}) as Record<string, unknown>;
            const name = String(props.name ?? props['name:en'] ?? props['name:latin'] ?? '').trim();
            if (!name) continue;

            const dedupeKey = name.toLowerCase();
            if (seenNames.has(dedupeKey)) continue;

            const distanceKm = Math.round(haversineKm(center.lng, center.lat, lng, lat) * 10) / 10;
            if (distanceKm > 35) continue;

            const rawEle = Number(props.ele);
            const terrainEle = Number.isFinite(rawEle) ? rawEle : map.queryTerrainElevation([lng, lat]);
            if (typeof terrainEle !== 'number' || !Number.isFinite(terrainEle)) continue;

            seenNames.add(dedupeKey);
            const bearingDeg = computeCompassBearing(center.lng, center.lat, lng, lat);
            peaks.push({
              id: String(rawPeak.id ?? props.id ?? `${dedupeKey}-${lng.toFixed(3)}-${lat.toFixed(3)}`),
              name,
              elevationM: Math.round(terrainEle),
              lng,
              lat,
              distanceKm,
              bearingDeg,
              cardinal: bearingToCardinal(bearingDeg),
            });
          }

          peaks.sort((a, b) => b.elevationM - a.elevationM);
          onViewportPeaksChangeRef.current(peaks.slice(0, 16));
        } catch {
          // Source may not be loaded yet during rapid panning
        }
      }

      if (map.getSource('openmaptiles') && onViewportRailStationsChangeRef.current) {
        try {
          const rawPois = map.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' });
          const seenStations = new Set<string>();
          const stations: Array<{
            id: string;
            name: string;
            subclass: string;
            lng: number;
            lat: number;
            elevationM?: number;
          }> = [];

          for (const rawPoi of rawPois) {
            if (rawPoi.geometry?.type !== 'Point') continue;
            const p = (rawPoi.properties ?? {}) as Record<string, unknown>;
            if (String(p.class ?? '') !== 'railway') continue;
            const subclass = String(p.subclass ?? '').toLowerCase();
            if (!['station', 'halt', 'tram_stop', 'funicular'].includes(subclass)) continue;
            const name = String(p.name ?? p['name:en'] ?? '').trim();
            if (!name) continue;
            const [lng, lat] = rawPoi.geometry.coordinates;
            if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
            const key = `${name.toLowerCase()}:${Math.round(lng * 200)}:${Math.round(lat * 200)}`;
            if (seenStations.has(key)) continue;
            seenStations.add(key);
            const elev = map.queryTerrainElevation([lng, lat]);
            stations.push({
              id: String(rawPoi.id ?? `rail-station-${key}`),
              name,
              subclass,
              lng,
              lat,
              elevationM: typeof elev === 'number' && Number.isFinite(elev) ? Math.round(elev) : undefined,
            });
          }
          onViewportRailStationsChangeRef.current(stations.slice(0, 32));
        } catch {
          // Source may not be loaded yet during rapid panning
        }
      }
    };

    const scheduleEmitViewportNetwork = () => {
      if (emitTimer !== null) {
        window.clearTimeout(emitTimer);
      }
      if (emitIdleHandle !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(
          emitIdleHandle,
        );
        emitIdleHandle = null;
      }
      emitTimer = window.setTimeout(() => {
        emitTimer = null;
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          emitIdleHandle = (
            window as unknown as {
              requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => number;
            }
          ).requestIdleCallback(
            () => {
              emitIdleHandle = null;
              emitViewportNetworkNow();
            },
            { timeout: 600 },
          );
        } else {
          emitViewportNetworkNow();
        }
      }, 250);
    };

    map.on('movestart', () => {
      if (dprSettleTimerRef.current !== null) {
        window.clearTimeout(dprSettleTimerRef.current);
        dprSettleTimerRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.mapMoving = 'true';
      }
      frameMonitor.start();
    });
    map.on('move', () => scheduleDeclutter(false));
    map.on('dragstart', (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) {
        isUserDraggingRef.current = true;
        onUserManualPanRef.current?.();
      }
    });
    map.on('dragend', () => {
      isUserDraggingRef.current = false;
    });
    map.on('resize', () => scheduleDeclutter(true));
    map.on('moveend', () => {
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.mapMoving;
      }
      frameMonitor.stop();
      syncBearing(true);
      scheduleDeclutter(true);
      scheduleEmitViewportNetwork();

      const pendingDpr = pendingDprRef.current;
      if (pendingDpr !== null && typeof map.setPixelRatio === 'function') {
        if (dprSettleTimerRef.current !== null) {
          window.clearTimeout(dprSettleTimerRef.current);
        }
        dprSettleTimerRef.current = window.setTimeout(() => {
          dprSettleTimerRef.current = null;
          const next = pendingDprRef.current;
          if (next === null || map.isMoving()) return;
          const now = performance.now();
          if (lastDprAppliedAtRef.current > 0 && now - lastDprAppliedAtRef.current < 12_000) {
            return;
          }
          pendingDprRef.current = null;
          lastDprAppliedAtRef.current = now;
          map.setPixelRatio(next);
        }, 350);
      }
    });
    map.on('idle', scheduleEmitViewportNetwork);

    // Unified glove-friendly hit resolution: pickMode -> OSM ski areas -> OSM runs/lifts/spots -> offline POIs/nodes/edges
    map.on('click', (e) => {
      if (!styleReadyRef.current) return;

      if (pickModeRef.current && onPickMapLocationRef.current) {
        const elevationM = Math.round(
          map.queryTerrainElevation(e.lngLat) ?? graphRef.current.summary.baseElevationM,
        );
        onPickMapLocationRef.current({
          lng: e.lngLat.lng,
          lat: e.lngLat.lat,
          elevationM,
        });
        return;
      }

      const squadRouteLayers = ['squad-routes-labels', 'squad-routes-hit', 'squad-routes-line', 'squad-routes-direct'].filter(
        (id) => Boolean(map.getLayer(id)),
      );
      if (squadRouteLayers.length > 0 && onSelectSquadRouteRef.current) {
        const routeHits = map.queryRenderedFeatures(e.point, { layers: squadRouteLayers });
        const memberId = routeHits[0]?.properties?.memberId as string | undefined;
        if (memberId) {
          onSelectSquadRouteRef.current(memberId);
          return;
        }
      }

      const osmSkiAreaLayers = OSM_SKIAREA_LAYERS.filter((id) => Boolean(map.getLayer(id)));
      if (osmSkiAreaLayers.length > 0) {
        const areaFeatures = map.queryRenderedFeatures(e.point, { layers: osmSkiAreaLayers });
        const areaHit = areaFeatures[0];
        if (areaHit) {
          const areaCoords = extractCoordinates(areaHit.geometry as GeoJSON.Geometry);
          const lng = areaCoords[0]?.[0] ?? e.lngLat.lng;
          const lat = areaCoords[0]?.[1] ?? e.lngLat.lat;
          const name = String(areaHit.properties?.name ?? 'Ski Area').trim() || 'Ski Area';
          map.flyTo({
            center: [lng, lat],
            zoom: 13.4,
            pitch: is3DRef.current ? DEFAULT_3D_PITCH : 0,
            duration: 900,
            essential: true,
          });
          onSelectSkiAreaRef.current?.({ name, lng, lat });
          return;
        }
      }

      const attractionLayers = ['attractions-hit', 'attractions-circle', 'attractions-label'].filter(
        (id) => Boolean(map.getLayer(id)),
      );
      if (attractionLayers.length > 0 && onSelectAttractionRef.current) {
        const attractionHits = map.queryRenderedFeatures(e.point, { layers: attractionLayers });
        const attractionId = attractionHits[0]?.properties?.id as string | undefined;
        if (attractionId) {
          onSelectAttractionRef.current(attractionId);
          return;
        }
      }

      const powderRunLayers = ['powder-runs-hit', 'powder-runs-line', 'powder-runs-labels'].filter(
        (id) => Boolean(map.getLayer(id)),
      );
      if (powderRunLayers.length > 0 && onSelectPowderRunRef.current) {
        const powderHits = map.queryRenderedFeatures(e.point, { layers: powderRunLayers });
        const edgeId = powderHits[0]?.properties?.edgeId as string | undefined;
        if (edgeId) {
          onSelectPowderRunRef.current(edgeId);
          return;
        }
      }

      const osmHitLayers = OSM_FEATURE_HIT_LAYERS.filter((id) => Boolean(map.getLayer(id)));
      if (osmHitLayers.length > 0 && onSelectOsmFeatureRef.current) {
        const osmHits = map.queryRenderedFeatures(e.point, { layers: osmHitLayers });
        const firstHit = osmHits[0];
        if (firstHit) {
          const inspected = buildOsmInspectFeature(firstHit, map, [e.lngLat.lng, e.lngLat.lat]);
          onSelectOsmFeatureRef.current(inspected);
          return;
        }
      }

      const poiLayers = ['pois-circles', 'pois-labels'].filter((id) => Boolean(map.getLayer(id)));
      if (poiLayers.length > 0 && onSelectPoiRef.current) {
        const poiFeatures = map.queryRenderedFeatures(e.point, { layers: poiLayers });
        const poiId = poiFeatures[0]?.properties?.id as string | undefined;
        if (poiId) {
          const foundPoi = graphRef.current.pois.find((p) => p.id === poiId);
          if (foundPoi) {
            onSelectPoiRef.current(foundPoi);
            return;
          }
        }
      }

      const nodeLayers = ['nodes-circles', 'nodes-labels'].filter((id) =>
        Boolean(map.getLayer(id)),
      );
      if (nodeLayers.length > 0 && (onInspectNodeRef.current || onSelectNodeRef.current)) {
        const nodeFeatures = map.queryRenderedFeatures(e.point, { layers: nodeLayers });
        const nodeId = nodeFeatures[0]?.properties?.id as string | undefined;
        if (nodeId) {
          if (onInspectNodeRef.current) {
            onInspectNodeRef.current(nodeId);
          } else {
            onSelectNodeRef.current?.(nodeId);
          }
          return;
        }
      }

      const edgeHitLayers = [
        'lifts-labels',
        'pistes-labels',
        'lifts-hit-area',
        'pistes-hit-area',
      ].filter((layerId) => Boolean(map.getLayer(layerId)));
      if (edgeHitLayers.length > 0 && onSelectEdgeRef.current) {
        const edgeFeatures = map.queryRenderedFeatures(e.point, { layers: edgeHitLayers });
        const edgeId = edgeFeatures[0]?.properties?.id as string | undefined;
        if (edgeId) {
          onSelectEdgeRef.current(edgeId);
        }
      }
    });

    const isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;

    let hoverRaf: number | null = null;
    if (!isCoarsePointer) {
      map.on('mousemove', (e) => {
        if (!styleReadyRef.current || map.isMoving()) return;
        if (pickModeRef.current) {
          map.getCanvas().style.cursor = 'crosshair';
          return;
        }
        if (hoverRaf !== null) return;
        const pt = e.point;
        hoverRaf = requestAnimationFrame(() => {
          hoverRaf = null;
          if (!styleReadyRef.current || map.isMoving()) return;
          const interactiveLayers = [
            ...OSM_SKIAREA_LAYERS,
            ...OSM_FEATURE_HIT_LAYERS,
            'pois-circles',
            'pois-labels',
            'nodes-circles',
            'nodes-labels',
            'lifts-labels',
            'pistes-labels',
            'lifts-hit-area',
            'pistes-hit-area',
          ].filter((layerId) => Boolean(map.getLayer(layerId)));
          if (interactiveLayers.length === 0) return;
          const hovered = map.queryRenderedFeatures(pt, { layers: interactiveLayers });
          map.getCanvas().style.cursor = hovered.length > 0 ? 'pointer' : '';
        });
      });
    }

    return () => {
      if (dprSettleTimerRef.current !== null) {
        window.clearTimeout(dprSettleTimerRef.current);
        dprSettleTimerRef.current = null;
      }
      pendingDprRef.current = null;
      if (emitTimer !== null) {
        window.clearTimeout(emitTimer);
        emitTimer = null;
      }
      if (emitIdleHandle !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(
          emitIdleHandle,
        );
        emitIdleHandle = null;
      }
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.mapMoving;
      }
      frameMonitor.stop();
      frameMonitorRef.current = null;
      detachGestures();
      if (hoverRaf !== null) {
        cancelAnimationFrame(hoverRaf);
        hoverRaf = null;
      }
      if (declutterRafRef.current !== null) {
        cancelAnimationFrame(declutterRafRef.current);
        declutterRafRef.current = null;
      }
      for (const m of markerPoolRef.current.values()) m.marker.remove();
      markerPoolRef.current.clear();
      markersRef.current = [];
      scaleControlRef.current = null;
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglFailed]);

  // Apply Render Quality pixelRatio & Terrain LOD dynamically without recreating map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    frameMonitorRef.current?.setProfile(renderConfig.profile, renderConfig.pixelRatio);
    if (typeof map.setPixelRatio === 'function') {
      map.setPixelRatio(renderConfig.pixelRatio);
    }
    if (styleReadyRef.current && typeof map.setSourceTileLodParams === 'function') {
      const [lodMaxZoom, lodRatio] = renderConfig.terrainLod;
      try {
        if (map.getSource('terrain-dem')) {
          map.setSourceTileLodParams(lodMaxZoom, lodRatio, 'terrain-dem');
        }
        if (map.getSource('hillshade-dem')) {
          map.setSourceTileLodParams(lodMaxZoom, lodRatio, 'hillshade-dem');
        }
      } catch {
        // Ignore if source missing in offline style
      }
    }
  }, [renderConfig.profile, renderConfig.pixelRatio, renderConfig.terrainLod]);

  // Rebuild style ONLY when theme, basemapMode, fineContours, unitSystem, or online/offline cartography mode changes
  // (Avalanche slope-angle and 3D buildings are toggled imperatively without rebuilding the style)
  const effectiveSlopeOn = showSlopeAngle && slopeProtocolReady;
  const styleSignature = `${theme}|${basemapMode}|${renderConfig.fineContours ? 'fc1' : 'fc0'}|${unitSystem}|${useOnlineCartography ? 'online' : `${graph.summary.id}|${offlinePack?.id ?? 'nopack'}`}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lastStyleSigRef.current === styleSignature) return;
    lastStyleSigRef.current = styleSignature;

    styleReadyRef.current = false;
    map.setStyle(
      buildWinterStyle({
        theme,
        basemapMode,
        is3D: is3DRef.current,
        unitSystem,
        offlineMode,
        showOnlineTerrain,
        showSlopeAngle: effectiveSlopeOn,
        enable3DBuildings: renderConfig.enable3DBuildings,
        fineContours: renderConfig.fineContours,
        sunHourLocal,
        mountainLatLng: [graph.summary.center[1], graph.summary.center[0]],
        graph,
        offlinePack,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleSignature]);

  // Imperatively toggle Avalanche Slope overlay & 3D buildings without map.setStyle()
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    syncImperativeLayers(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSlopeOn, renderConfig.enable3DBuildings, is3D, basemapMode, useOnlineCartography, theme]);

  // Imperatively filter trail difficulties without style rebuild or RTT stack split
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    if (map.getLayer('osm-runs-downhill')) {
      map.setPaintProperty(
        'osm-runs-downhill',
        'line-opacity',
        buildTrailDifficultyOpacityExpr(trailDifficultyFilter, 0.98),
      );
    }
    if (map.getLayer('osm-runs-ungroomed')) {
      map.setPaintProperty(
        'osm-runs-ungroomed',
        'line-opacity',
        buildTrailDifficultyOpacityExpr(trailDifficultyFilter, 0.96),
      );
    }
    if (map.getLayer('osm-runs-casing')) {
      map.setPaintProperty(
        'osm-runs-casing',
        'line-opacity',
        buildTrailDifficultyOpacityExpr(trailDifficultyFilter, 0.94),
      );
    }
    if (map.getLayer('osm-runs-labels')) {
      map.setPaintProperty(
        'osm-runs-labels',
        'text-opacity',
        buildTrailDifficultyOpacityExpr(trailDifficultyFilter, 1),
      );
    }
  }, [trailDifficultyFilter]);

  // Sync ScaleControl units dynamically
  useEffect(() => {
    const sc = scaleControlRef.current;
    if (!sc || typeof sc.setUnit !== 'function') return;
    sc.setUnit(unitSystem === 'imperial' ? 'imperial' : 'metric');
  }, [unitSystem]);

  // Camera tilt preset easing
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pitchOverride) return;
    map.easeTo({
      pitch: Math.max(0, Math.min(68, pitchOverride.pitch)),
      duration: 420,
      essential: true,
    });
  }, [pitchOverride]);

  // Sample real DEM elevation for live user GPS puck (ignore uninitialized 0m pre-tile readings)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || userLng === null || userLat === null) return;
    const sampleElev = () => {
      const elev = map.queryTerrainElevation([userLng, userLat]);
      if (typeof elev === 'number' && Number.isFinite(elev) && elev > 1) {
        onSampledUserElevationMRef.current?.(Math.round(elev));
        return true;
      }
      return false;
    };
    if (sampleElev()) return;
    const onIdle = () => {
      sampleElev();
    };
    map.once('idle', onIdle);
    return () => {
      map.off('idle', onIdle);
    };
  }, [userLng, userLat]);

  // Smooth 1-tap 3D trail/lift flyover along inspected feature keyframes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyoverFeatureCoords || flyoverFeatureCoords.coordinates.length < 2) {
      onFlyoverStateChangeRef.current?.(false);
      return;
    }

    const coords = flyoverFeatureCoords.coordinates;
    const maxKeyframes = Math.min(8, coords.length);
    const keyframes: [number, number][] = [];
    for (let i = 0; i < maxKeyframes; i += 1) {
      const idx = Math.round((i / Math.max(1, maxKeyframes - 1)) * (coords.length - 1));
      keyframes.push(coords[idx]);
    }

    let cancelled = false;
    let timerId: number | null = null;
    onFlyoverStateChangeRef.current?.(true);

    const stopFlyover = () => {
      if (cancelled) return;
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      onFlyoverStateChangeRef.current?.(false);
    };

    map.once('dragstart', stopFlyover);
    map.once('rotatestart', stopFlyover);
    map.once('wheel', stopFlyover);

    const stepTo = (index: number) => {
      if (cancelled || index >= keyframes.length) {
        stopFlyover();
        return;
      }
      const curr = keyframes[index];
      const next = keyframes[Math.min(keyframes.length - 1, index + 1)];
      const prev = keyframes[Math.max(0, index - 1)];
      const bearing =
        next !== curr
          ? computeCompassBearing(curr[0], curr[1], next[0], next[1])
          : computeCompassBearing(prev[0], prev[1], curr[0], curr[1]);

      map.easeTo({
        center: curr,
        zoom: Math.max(map.getZoom(), 14.3),
        pitch: is3DRef.current ? 58 : 0,
        bearing,
        duration: index === 0 ? 750 : 1150,
        essential: true,
      });

      timerId = window.setTimeout(
        () => stepTo(index + 1),
        index === 0 ? 800 : 1200,
      );
    };

    stepTo(0);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      map.off('dragstart', stopFlyover);
      map.off('rotatestart', stopFlyover);
      map.off('wheel', stopFlyover);
    };
  }, [flyoverFeatureCoords]);

  // Emit offline pack network & peaks immediately when switching into offline mode with a saved pack
  useEffect(() => {
    if (useOnlineCartography || !offlinePack) return;
    onViewportNetworkChangeRef.current?.({
      runFeatures: offlinePack.runFeatures,
      liftFeatures: offlinePack.liftFeatures,
      sampleElevationM: createOfflineElevationSampler(offlinePack),
    });
    onViewportPeaksChangeRef.current?.(offlinePack.peaks);
  }, [useOnlineCartography, offlinePack]);

  // Live solar hillshade update without full style rebuild when scrubbing sun hour
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer('alpine-terrain-hillshade')) return;

    const isSatellite = basemapMode === 'satellite';
    const effectiveDark = basemapMode === 'night' || (basemapMode !== 'satellite' && theme === 'dark');
    const solar =
      typeof sunHourLocal === 'number'
        ? computeSolarPosition(graph.summary.center[1], graph.summary.center[0], sunHourLocal)
        : null;
    const paint = buildHillshadePaint({ isSatellite, effectiveDark, solar });

    map.setPaintProperty('alpine-terrain-hillshade', 'hillshade-method', paint['hillshade-method']);
    map.setPaintProperty(
      'alpine-terrain-hillshade',
      'hillshade-illumination-direction',
      paint['hillshade-illumination-direction'],
    );
    map.setPaintProperty(
      'alpine-terrain-hillshade',
      'hillshade-illumination-altitude',
      paint['hillshade-illumination-altitude'],
    );
    map.setPaintProperty(
      'alpine-terrain-hillshade',
      'hillshade-shadow-color',
      paint['hillshade-shadow-color'],
    );
    map.setPaintProperty(
      'alpine-terrain-hillshade',
      'hillshade-highlight-color',
      paint['hillshade-highlight-color'],
    );
    map.setPaintProperty(
      'alpine-terrain-hillshade',
      'hillshade-accent-color',
      paint['hillshade-accent-color'],
    );
    map.setPaintProperty(
      'alpine-terrain-hillshade',
      'hillshade-exaggeration',
      paint['hillshade-exaggeration'],
    );
  }, [sunHourLocal, graph, basemapMode, theme]);

  const pendingResortJumpRef = useRef(false);

  // Move camera immediately when switching resorts so global 3D DEM & vector tiles frame the new massif
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lastResortIdRef.current === graph.summary.id) return;

    lastResortIdRef.current = graph.summary.id;
    lastFramedStepKeyRef.current = null;
    if (!styleReadyRef.current) {
      pendingResortJumpRef.current = true;
    }
    map.jumpTo({
      center: graph.summary.center,
      zoom: resortZoom,
      pitch: is3DRef.current ? DEFAULT_3D_PITCH : 0,
      bearing: is3DRef.current ? resortBearing3D : 0,
      padding: mapPaddingRef.current ?? { top: 64, right: 24, bottom: 68, left: 24 },
    });
    scheduleDeclutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph.summary.id, resortZoom, resortBearing3D]);

  // Apply non-overlapping camera padding whenever peripheral drawers or sheets open/close
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapPadding) return;
    if (!map.isMoving()) {
      map.setPadding(mapPadding);
    }
    scheduleDeclutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapPadding?.top, mapPadding?.right, mapPadding?.bottom, mapPadding?.left]);

  // Fine-grained per-source 60fps GeoJSON updates without style reload or unrelated source churn
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.pistes) as GeoJSONSource | undefined)?.setData(staticGraphGeoJson.pistes);
    (map.getSource(SOURCE_IDS.lifts) as GeoJSONSource | undefined)?.setData(staticGraphGeoJson.lifts);
    (map.getSource(SOURCE_IDS.liftTicks) as GeoJSONSource | undefined)?.setData(staticGraphGeoJson.liftTicks);
    (map.getSource(SOURCE_IDS.nodes) as GeoJSONSource | undefined)?.setData(staticGraphGeoJson.nodes);
    (map.getSource(SOURCE_IDS.peaks) as GeoJSONSource | undefined)?.setData(staticGraphGeoJson.peaks);
    (map.getSource(SOURCE_IDS.pois) as GeoJSONSource | undefined)?.setData(staticGraphGeoJson.pois);
  }, [staticGraphGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.selectedEdge) as GeoJSONSource | undefined)?.setData(selectedEdgeGeoJson);
  }, [selectedEdgeGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.selectedOsm) as GeoJSONSource | undefined)?.setData(selectedOsmGeoJson);
  }, [selectedOsmGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.activeRoute) as GeoJSONSource | undefined)?.setData(activeRouteGeoJson);
  }, [activeRouteGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.intercept) as GeoJSONSource | undefined)?.setData(interceptGeoJson);
  }, [interceptGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.replay) as GeoJSONSource | undefined)?.setData(replayGeoJson);
  }, [replayGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.userAccuracy) as GeoJSONSource | undefined)?.setData(userAccuracyGeoJson);
  }, [userAccuracyGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.squadRoutes) as GeoJSONSource | undefined)?.setData(squadRoutesGeoJson);
  }, [squadRoutesGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.squadHeatmap) as GeoJSONSource | undefined)?.setData(squadHeatmapGeoJson);
    (map.getSource(SOURCE_IDS.squadTrackLines) as GeoJSONSource | undefined)?.setData(squadTrackLinesGeoJson);
  }, [squadHeatmapGeoJson, squadTrackLinesGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.powderRuns) as GeoJSONSource | undefined)?.setData(powderRunsGeoJson);
  }, [powderRunsGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    (map.getSource(SOURCE_IDS.attractions) as GeoJSONSource | undefined)?.setData(attractionsGeoJson);
  }, [attractionsGeoJson]);

  // Re-run marker decluttering whenever top HUD clearance offset changes
  useEffect(() => {
    declutterMarkers();
    scheduleDeclutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topHudOffsetPx]);

  // Instant 2D / 3D terrain mesh + pitch transition without reloading tiles
  const prevIs3DRef = useRef(is3D);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (prevIs3DRef.current === is3D) return;
    prevIs3DRef.current = is3D;

    if (styleReadyRef.current && map.getSource('terrain-dem')) {
      map.setTerrain(
        is3D ? { source: 'terrain-dem', exaggeration: DEFAULT_TERRAIN_EXAGGERATION } : null,
      );
    }
    map.easeTo({
      pitch: is3D ? DEFAULT_3D_PITCH : 0,
      bearing:
        compassModeRef.current === 'north-up'
          ? 0
          : is3D
            ? (upMountainBearingOverrideRef.current ?? resortBearing3DRef.current)
            : 0,
      duration: 600,
      essential: true,
    });
  }, [is3D]);

  // Apply Compass Mode bearing & rotation locks
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !compassMode) return;

    if (compassMode === 'north-up') {
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
      lastHeadingAppliedRef.current = null;
      map.easeTo({ bearing: 0, duration: 420, essential: true });
      return;
    }

    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();

    if (compassMode === 'up-mountain') {
      lastHeadingAppliedRef.current = null;
      const targetBearing = upMountainBearingOverride ?? resortBearing3D;
      map.easeTo({ bearing: targetBearing, duration: 500, essential: true });
    } else if (compassMode === 'heading-up') {
      const heading = liveHeadingDegRef.current;
      if (typeof heading === 'number' && Number.isFinite(heading)) {
        lastHeadingAppliedRef.current = heading;
        map.easeTo({ bearing: heading, duration: 360, essential: true });
      }
    }
  }, [compassMode, upMountainBearingOverride, resortBearing3D]);

  // Live Heading Up tracking when sensor/GPS/route bearing updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || compassMode !== 'heading-up' || isUserDraggingRef.current) return;
    if (typeof liveHeadingDeg !== 'number' || !Number.isFinite(liveHeadingDeg)) return;

    if (
      lastHeadingAppliedRef.current !== null &&
      Math.abs(shortestAngleDeltaDeg(lastHeadingAppliedRef.current, liveHeadingDeg)) < 3.0
    ) {
      return;
    }
    lastHeadingAppliedRef.current = liveHeadingDeg;
    map.rotateTo(liveHeadingDeg, { duration: 180, essential: true });
  }, [compassMode, liveHeadingDeg]);

  // FlyTo explicit focusTarget
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    focusOverrideAtRef.current = Date.now();
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 14.8,
      padding: mapPaddingRef.current ?? { top: 56, right: 20, bottom: 68, left: 20 },
      duration: 700,
      essential: true,
    });
  }, [focusTarget]);

  // Smooth 3D route camera framing when active route step changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeRoute?.found || activeRoute.steps.length === 0) {
      lastFramedStepKeyRef.current = null;
      return;
    }

    const clampedIdx = Math.max(0, Math.min(activeStepIndex, activeRoute.steps.length - 1));
    const step = activeRoute.steps[clampedIdx];
    if (!step) return;

    const stepKey = `${activeRoute.steps.map((s) => s.edgeId).join('>')}#${clampedIdx}`;
    if (lastFramedStepKeyRef.current === stepKey) return;
    lastFramedStepKeyRef.current = stepKey;

    if (Date.now() - focusOverrideAtRef.current < 180) return;

    const midpoint = getPolylineMidpoint(step.coordinates);
    if (!midpoint) return;

    map.easeTo({
      center: midpoint,
      zoom: Math.max(map.getZoom(), 13.9),
      pitch: is3DRef.current ? DEFAULT_3D_PITCH : 0,
      padding: mapPaddingRef.current ?? { top: 64, right: 24, bottom: 80, left: 24 },
      duration: 650,
      essential: true,
    });
  }, [activeRoute, activeStepIndex]);

  // Sync compact live tactical HTML markers using a persistent keyed Marker pool (zero DOM churn)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const pool = markerPoolRef.current;
    const seenKeys = new Set<string>();
    const nextMarkers: ManagedMarker[] = [];
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

    const upsertManaged = (
      key: string,
      renderSig: string,
      createElement: () => HTMLElement,
      lngLat: [number, number],
      priority: number,
      options: Omit<maplibregl.MarkerOptions, 'element'>,
      onReuse?: (el: HTMLElement) => void,
    ) => {
      seenKeys.add(key);
      const existing = pool.get(key);
      if (existing && existing.renderSig === renderSig) {
        if (existing.lngLat[0] !== lngLat[0] || existing.lngLat[1] !== lngLat[1]) {
          existing.marker.setLngLat(lngLat);
          existing.lngLat = lngLat;
        }
        existing.priority = priority;
        onReuse?.(existing.element);
        nextMarkers.push(existing);
        return;
      }

      if (existing) {
        existing.marker.remove();
        pool.delete(key);
      }

      const element = createElement();
      const baseDisplay = element.style.display || 'flex';
      const marker = new maplibregl.Marker({ ...options, element }).setLngLat(lngLat).addTo(map);
      const entry: ManagedMarker = {
        key,
        marker,
        element,
        lngLat,
        priority,
        baseDisplay,
        renderSig,
      };
      pool.set(key, entry);
      nextMarkers.push(entry);
    };

    // Replay skier cursor (priority 1)
    if (replayTrack && replayTrack.length > 0) {
      const clampedIdx = Math.max(0, Math.min(replayIndex, replayTrack.length - 1));
      const pt = replayTrack[clampedIdx];
      upsertManaged(
        'replay',
        `replay:${theme}:${unitSystem}:${Math.round(pt.elevationM)}:${Math.round(pt.speedKmh ?? 0)}`,
        () => createReplayCursorElement(pt, unitSystem, theme),
        [pt.lng, pt.lat],
        1,
        { anchor: 'center' },
      );
    }

    // User GPS puck (priority 2) — reuse DOM element smoothly on GPS/compass updates
    if (userPosition) {
      const headingRounded = Math.round(userPosition.bearingDeg);
      upsertManaged(
        'user-gps',
        `user-gps:${theme}`,
        () => createUserPuckElement(headingRounded, theme),
        [userPosition.lng, userPosition.lat],
        2,
        { anchor: 'center' },
        (el) => {
          const cone = el.firstElementChild as HTMLElement | null;
          if (cone) {
            cone.style.transform = `rotate(${headingRounded}deg)`;
          }
        },
      );
    }

    // Intercept rendezvous marker (priority 3)
    if (interceptResult?.found) {
      const rNode = nodeById.get(interceptResult.rendezvousNodeId);
      if (rNode) {
        upsertManaged(
          'intercept',
          `intercept:${theme}:${interceptResult.rendezvousNodeId}:${interceptResult.route.totalDurationSec}`,
          () => createInterceptRendezvousElement(interceptResult, onInspectNode ?? onSelectNode, theme),
          [rNode.lng, rNode.lat],
          3,
          { anchor: 'bottom', offset: [0, -10] },
        );
      }
    }

    // Smart Meetup pins (priority 4)
    for (const pin of meetupPins) {
      upsertManaged(
        `pin:${pin.id}`,
        `pin:${theme}:${pin.label}:${pin.elevationM}`,
        () => createMeetupMarkerElement(pin, theme, onInspectNode ?? onSelectNode),
        [pin.lng, pin.lat],
        4,
        { anchor: 'bottom' },
      );
    }

    // Live group members (priority 5)
    for (const member of members) {
      upsertManaged(
        `member:${member.id}`,
        `member:${theme}:${member.name}:${member.color}:${member.runOrLiftLabel}`,
        () => createMemberMarkerElement(member, theme, onSelectMember),
        [member.lng, member.lat],
        5,
        { anchor: 'center' },
      );
    }

    // Offline-only fallback labels when remote font glyphs are disabled
    if (!useOnlineCartography) {
      if (offlinePack) {
        for (const peak of offlinePack.peaks) {
          upsertManaged(
            `offline-peak:${peak.id}`,
            `peak:${theme}:${unitSystem}:${peak.name}:${peak.elevationM}`,
            () => createPeakLabelElement(peak, theme, unitSystem),
            [peak.lng, peak.lat],
            7,
            { anchor: 'bottom' },
          );
        }
      } else {
        for (const poi of graph.pois.filter((p) => p.kind === 'restaurant' || p.kind === 'patrol')) {
          upsertManaged(
            `offline-poi:${poi.id}`,
            `poi:${theme}:${selectedPoiId === poi.id ? '1' : '0'}:${poi.name}`,
            () => createPoiMarkerElement(poi, selectedPoiId === poi.id, theme, onSelectPoi),
            [poi.lng, poi.lat],
            6,
            { anchor: 'bottom', offset: [0, -6] },
          );
        }
        for (const peak of graph.peaks) {
          upsertManaged(
            `offline-peak:${peak.name}:${peak.lng}:${peak.lat}`,
            `peak:${theme}:${unitSystem}:${peak.name}:${peak.elevationM}`,
            () => createPeakLabelElement(peak, theme, unitSystem),
            [peak.lng, peak.lat],
            7,
            { anchor: 'bottom' },
          );
        }
      }
    }

    // Prune markers no longer active
    for (const [key, entry] of pool.entries()) {
      if (!seenKeys.has(key)) {
        entry.marker.remove();
        pool.delete(key);
      }
    }

    markersRef.current = nextMarkers;
    declutterMarkers();
    scheduleDeclutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    graph.nodes,
    graph.peaks,
    graph.pois,
    offlinePack,
    theme,
    unitSystem,
    useOnlineCartography,
    selectedPoiId,
    meetupPins,
    interceptResult,
    members,
    userPosition,
    replayTrack,
    replayIndex,
    onSelectNode,
    onInspectNode,
    onSelectPoi,
    onSelectMember,
  ]);

  if (webglFailed) {
    return (
      <Suspense fallback={null}>
        <LazySvgAlpineFallback {...props} />
      </Suspense>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      data-testid="alpine-map-stage"
      data-stage="true"
      aria-label={`${graph.summary.name} 3D Alpine Trail Map`}
    />
  );
});
