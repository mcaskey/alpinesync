import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { AlpineMapStageProps } from '@alpinesync/core';
import { buildWinterStyle } from './winterStyle';
import {
  buildActiveRouteGeoJson,
  buildInterceptGeoJson,
  buildLiftsGeoJson,
  buildLiftTicksGeoJson,
  buildNodesGeoJson,
  buildPistesGeoJson,
  buildReplayGeoJson,
  buildSelectedEdgeGeoJson,
  getPolylineMidpoint,
} from './geojsonBuilders';
import {
  createInterceptRendezvousElement,
  createMeetupMarkerElement,
  createPeakLabelElement,
  createPoiMarkerElement,
  createReplayCursorElement,
  createUserPuckElement,
  createWaitBadgeElement,
  createMemberMarkerElement,
} from './markerElements';
import { SvgAlpineFallback } from './SvgAlpineFallback';

function isWebGLSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const maybeSupported = (maplibregl as unknown as { supported?: () => boolean }).supported;
    if (typeof maybeSupported === 'function' && !maybeSupported()) {
      return false;
    }
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

interface ManagedMarker {
  marker: Marker;
  element: HTMLElement;
  lngLat: [number, number];
  priority: number;
  baseDisplay: string;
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
  nodes: 'alpinesync-nodes',
  activeRoute: 'alpinesync-active-route',
  intercept: 'alpinesync-intercept',
  replay: 'alpinesync-replay',
} as const;

export const AlpineMapStage: React.FC<AlpineMapStageProps> = (props) => {
  const {
    graph,
    theme,
    is3D,
    showOnlineTerrain = false,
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
    topHudOffsetPx,
    unitSystem = 'metric',
    onSelectNode,
    onSelectEdge,
    onSelectMember,
    onSelectPoi,
    onMapReady,
  } = props;

  const [webglFailed, setWebglFailed] = useState<boolean>(() => !isWebGLSupported());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<ManagedMarker[]>([]);
  const declutterRafRef = useRef<number | null>(null);
  const styleReadyRef = useRef(false);
  const lastResortIdRef = useRef<string>(graph.summary.id);
  const focusOverrideAtRef = useRef<number>(0);
  const lastFramedStepKeyRef = useRef<string | null>(null);

  const onSelectNodeRef = useRef(onSelectNode);
  const onSelectEdgeRef = useRef(onSelectEdge);
  const onMapReadyRef = useRef(onMapReady);
  const topHudOffsetPxRef = useRef(topHudOffsetPx);
  const is3DRef = useRef(is3D);

  onSelectNodeRef.current = onSelectNode;
  onSelectEdgeRef.current = onSelectEdge;
  onMapReadyRef.current = onMapReady;
  topHudOffsetPxRef.current = topHudOffsetPx;
  is3DRef.current = is3D;

  const geojsonData = useMemo(
    () => ({
      pistes: buildPistesGeoJson(graph, opsOverrides),
      lifts: buildLiftsGeoJson(graph, opsOverrides),
      liftTicks: buildLiftTicksGeoJson(graph, opsOverrides),
      selectedEdge: buildSelectedEdgeGeoJson(graph, selectedEdgeId),
      nodes: buildNodesGeoJson(graph),
      activeRoute: buildActiveRouteGeoJson(activeRoute, activeStepIndex),
      intercept: buildInterceptGeoJson(interceptResult),
      replay: buildReplayGeoJson(replayTrack, replayIndex),
    }),
    [
      graph,
      opsOverrides,
      selectedEdgeId,
      activeRoute,
      activeStepIndex,
      interceptResult,
      replayTrack,
      replayIndex,
    ],
  );

  const geojsonRef = useRef(geojsonData);
  geojsonRef.current = geojsonData;

  const themeRef = useRef(theme);
  themeRef.current = theme;

  const attachOverlayLayers = (map: MapLibreMap) => {
    const data = geojsonRef.current;
    const isDark = themeRef.current === 'dark';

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
    ensureSource(SOURCE_IDS.nodes, data.nodes);
    ensureSource(SOURCE_IDS.activeRoute, data.activeRoute);
    ensureSource(SOURCE_IDS.intercept, data.intercept);
    ensureSource(SOURCE_IDS.replay, data.replay);

    if (!map.getLayer('selected-edge-halo')) {
      map.addLayer({
        id: 'selected-edge-halo',
        type: 'line',
        source: SOURCE_IDS.selectedEdge,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#F4F6F9' : '#1D5FA8',
          'line-width': 13,
          'line-blur': 2,
          'line-opacity': isDark ? 0.5 : 0.42,
        },
      });
    }

    if (!map.getLayer('pistes-casing')) {
      map.addLayer({
        id: 'pistes-casing',
        type: 'line',
        source: SOURCE_IDS.pistes,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? 'rgba(11, 18, 32, 0.9)' : 'rgba(255, 255, 255, 0.94)',
          'line-width': ['case', ['==', ['get', 'difficulty'], 'double_black'], 6.8, 5.6],
          'line-opacity': ['case', ['get', 'isClosed'], 0.35, 0.92],
        },
      });
    }

    if (!map.getLayer('pistes-open')) {
      map.addLayer({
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
            '#1F7A4C',
            'blue',
            '#1D5FA8',
            'red',
            '#C8352B',
            'black',
            isDark ? '#2B313B' : '#141618',
            'double_black',
            isDark ? '#3B4252' : '#0B0C0E',
            '#1D5FA8',
          ],
          'line-width': ['case', ['==', ['get', 'difficulty'], 'double_black'], 3.8, 3.1],
          'line-opacity': 0.96,
        },
      });
    }

    if (!map.getLayer('pistes-yellow')) {
      map.addLayer({
        id: 'pistes-yellow',
        type: 'line',
        source: SOURCE_IDS.pistes,
        filter: ['all', ['==', ['get', 'isClosed'], false], ['==', ['get', 'isYellow'], true]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#B8860B',
          'line-width': 3.1,
          'line-dasharray': [2.6, 1.8],
          'line-opacity': 0.95,
        },
      });
    }

    if (!map.getLayer('pistes-closed')) {
      map.addLayer({
        id: 'pistes-closed',
        type: 'line',
        source: SOURCE_IDS.pistes,
        filter: ['==', ['get', 'isClosed'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['==', ['get', 'status'], 'wind_hold'], '#B4690E', '#94A3B8'],
          'line-width': 2.4,
          'line-dasharray': [2, 2],
          'line-opacity': 0.48,
        },
      });
    }

    if (!map.getLayer('lifts-casing')) {
      map.addLayer({
        id: 'lifts-casing',
        type: 'line',
        source: SOURCE_IDS.lifts,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? 'rgba(15, 19, 24, 0.85)' : 'rgba(255, 255, 255, 0.9)',
          'line-width': 4.4,
          'line-opacity': ['case', ['==', ['get', 'status'], 'closed'], 0.3, 0.85],
        },
      });
    }

    if (!map.getLayer('lifts-open')) {
      map.addLayer({
        id: 'lifts-open',
        type: 'line',
        source: SOURCE_IDS.lifts,
        filter: ['==', ['get', 'status'], 'open'],
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#CBD5E1' : '#1E293B',
          'line-width': 2.3,
          'line-opacity': 0.94,
        },
      });
    }

    if (!map.getLayer('lifts-hold-closed')) {
      map.addLayer({
        id: 'lifts-hold-closed',
        type: 'line',
        source: SOURCE_IDS.lifts,
        filter: ['!=', ['get', 'status'], 'open'],
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['==', ['get', 'status'], 'wind_hold'], '#B4690E', '#94A3B8'],
          'line-width': 2.2,
          'line-dasharray': [2.4, 2],
          'line-opacity': ['case', ['==', ['get', 'status'], 'wind_hold'], 0.84, 0.42],
        },
      });
    }

    if (!map.getLayer('lifts-ticks')) {
      map.addLayer({
        id: 'lifts-ticks',
        type: 'line',
        source: SOURCE_IDS.liftTicks,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'status'], 'wind_hold'],
            '#B4690E',
            ['!=', ['get', 'status'], 'open'],
            '#94A3B8',
            isDark ? '#E2E8F0' : '#1E293B',
          ],
          'line-width': ['case', ['==', ['get', 'tickKind'], 'terminal'], 2.7, 1.85],
          'line-opacity': [
            'case',
            ['==', ['get', 'status'], 'open'],
            0.94,
            ['==', ['get', 'status'], 'wind_hold'],
            0.84,
            0.42,
          ],
        },
      });
    }

    // Wide 16px glove-friendly transparent touch hit corridors for pistes & lifts
    if (!map.getLayer('pistes-hit-area')) {
      map.addLayer({
        id: 'pistes-hit-area',
        type: 'line',
        source: SOURCE_IDS.pistes,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#000000',
          'line-width': 16,
          'line-opacity': 0.005,
        },
      });
    }

    if (!map.getLayer('lifts-hit-area')) {
      map.addLayer({
        id: 'lifts-hit-area',
        type: 'line',
        source: SOURCE_IDS.lifts,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#000000',
          'line-width': 16,
          'line-opacity': 0.005,
        },
      });
    }

    if (!map.getLayer('intercept-glow')) {
      map.addLayer({
        id: 'intercept-glow',
        type: 'line',
        source: SOURCE_IDS.intercept,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#1F7A4C',
          'line-width': 9,
          'line-blur': 3,
          'line-opacity': 0.25,
        },
      });
    }

    if (!map.getLayer('intercept-line')) {
      map.addLayer({
        id: 'intercept-line',
        type: 'line',
        source: SOURCE_IDS.intercept,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#1F7A4C',
          'line-width': 4,
          'line-dasharray': [2.2, 1.5],
          'line-opacity': 0.95,
        },
      });
    }

    if (!map.getLayer('active-route-glow')) {
      map.addLayer({
        id: 'active-route-glow',
        type: 'line',
        source: SOURCE_IDS.activeRoute,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#4A8FE7' : '#1D5FA8',
          'line-width': ['case', ['get', 'isActiveStep'], 14, 10],
          'line-blur': 4,
          'line-opacity': ['case', ['get', 'isActiveStep'], 0.42, 0.24],
        },
      });
    }

    if (!map.getLayer('active-route-core')) {
      map.addLayer({
        id: 'active-route-core',
        type: 'line',
        source: SOURCE_IDS.activeRoute,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#4A8FE7' : '#1D5FA8',
          'line-width': ['case', ['get', 'isActiveStep'], 5.4, 3.8],
          'line-opacity': 0.98,
        },
      });
    }

    if (!map.getLayer('replay-track-full')) {
      map.addLayer({
        id: 'replay-track-full',
        type: 'line',
        source: SOURCE_IDS.replay,
        filter: ['==', ['get', 'segment'], 'full'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? 'rgba(74, 143, 231, 0.34)' : 'rgba(29, 95, 168, 0.28)',
          'line-width': 3,
        },
      });
    }

    if (!map.getLayer('replay-track-travelled')) {
      map.addLayer({
        id: 'replay-track-travelled',
        type: 'line',
        source: SOURCE_IDS.replay,
        filter: ['==', ['get', 'segment'], 'travelled'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? '#4A8FE7' : '#1D5FA8',
          'line-width': 4.5,
        },
      });
    }

    if (!map.getLayer('nodes-circles')) {
      map.addLayer({
        id: 'nodes-circles',
        type: 'circle',
        source: SOURCE_IDS.nodes,
        paint: {
          'circle-radius': [
            'match',
            ['get', 'kind'],
            'summit',
            5.8,
            'village',
            5.8,
            'hut',
            5,
            4,
          ],
          'circle-color': isDark ? '#1E252F' : '#FFFFFF',
          'circle-stroke-color': isDark ? '#F4F6F9' : '#101418',
          'circle-stroke-width': 1.9,
        },
      });
    }
  };

  const declutterMarkers = () => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container || markersRef.current.length === 0) return;

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width === 0 || containerRect.height === 0) return;

    const safeTop =
      containerRect.height > 280 ? Math.max(68, topHudOffsetPxRef.current ?? 68) : 8;
    const safeBottom = containerRect.height > 280 ? 88 : 8;
    const safeLeft = 18;
    const safeRight = 18;

    const sorted = [...markersRef.current].sort((a, b) => a.priority - b.priority);
    const placed: BoxRect[] = [];

    // First pass: quick projection cull + reset display for in-bounds candidates
    for (const entry of sorted) {
      const pt = map.project(entry.lngLat);
      if (
        pt.x < -10 ||
        pt.x > containerRect.width + 10 ||
        pt.y < -10 ||
        pt.y > containerRect.height + 10
      ) {
        entry.element.style.display = 'none';
      } else {
        entry.element.style.display = entry.baseDisplay;
      }
    }

    // Second pass: exact bounding-box edge clip & collision decluttering
    for (const entry of sorted) {
      if (entry.element.style.display === 'none') continue;

      const rect = entry.element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      // Cull any marker whose label/box clips outside the safe HUD-cleared viewport bounds
      if (
        rect.left < containerRect.left + safeLeft ||
        rect.right > containerRect.right - safeRight ||
        rect.top < containerRect.top + safeTop ||
        rect.bottom > containerRect.bottom - safeBottom
      ) {
        entry.element.style.display = 'none';
        continue;
      }

      const padded: BoxRect = {
        left: rect.left - 4,
        top: rect.top - 4,
        right: rect.right + 4,
        bottom: rect.bottom + 4,
      };

      if (placed.some((existing) => rectsOverlap(padded, existing))) {
        entry.element.style.display = 'none';
        continue;
      }

      placed.push(padded);
    }
  };

  const scheduleDeclutter = () => {
    if (declutterRafRef.current !== null) {
      cancelAnimationFrame(declutterRafRef.current);
    }
    declutterRafRef.current = requestAnimationFrame(() => {
      declutterRafRef.current = null;
      declutterMarkers();
    });
  };

  // Initialize MapLibre GL JS v5 instance
  useEffect(() => {
    if (webglFailed || !containerRef.current) return;

    let map: MapLibreMap;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: buildWinterStyle({ theme, graph, showOnlineTerrain }),
        center: graph.summary.center,
        zoom: 13.4,
        pitch: is3D ? 56 : 0,
        bearing: is3D ? -18 : 0,
        maxPitch: 60,
        attributionControl: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');

    // Silent error handler so optional online terrain tiles never crash or spam offline
    map.on('error', () => {
      // Intentionally swallowed to maintain zero-error offline mode
    });

    map.on('style.load', () => {
      styleReadyRef.current = true;
      attachOverlayLayers(map);
      scheduleDeclutter();
    });

    map.on('load', () => {
      styleReadyRef.current = true;
      attachOverlayLayers(map);
      scheduleDeclutter();
      onMapReadyRef.current?.();
    });

    map.on('move', scheduleDeclutter);
    map.on('zoom', scheduleDeclutter);
    map.on('resize', scheduleDeclutter);

    // Unified glove-friendly hit resolution: station nodes first, then 16px lift/piste corridors
    map.on('click', (e) => {
      if (!styleReadyRef.current) return;

      if (onSelectNodeRef.current && map.getLayer('nodes-circles')) {
        const nodeFeatures = map.queryRenderedFeatures(e.point, { layers: ['nodes-circles'] });
        const nodeId = nodeFeatures[0]?.properties?.id as string | undefined;
        if (nodeId) {
          onSelectNodeRef.current(nodeId);
          return;
        }
      }

      const edgeHitLayers = ['lifts-hit-area', 'pistes-hit-area'].filter((layerId) =>
        Boolean(map.getLayer(layerId)),
      );
      if (edgeHitLayers.length > 0 && onSelectEdgeRef.current) {
        const edgeFeatures = map.queryRenderedFeatures(e.point, { layers: edgeHitLayers });
        const edgeId = edgeFeatures[0]?.properties?.id as string | undefined;
        if (edgeId) {
          onSelectEdgeRef.current(edgeId);
        }
      }
    });

    map.on('mousemove', (e) => {
      if (!styleReadyRef.current) return;
      const interactiveLayers = ['nodes-circles', 'lifts-hit-area', 'pistes-hit-area'].filter(
        (layerId) => Boolean(map.getLayer(layerId)),
      );
      if (interactiveLayers.length === 0) return;
      const hovered = map.queryRenderedFeatures(e.point, { layers: interactiveLayers });
      map.getCanvas().style.cursor = hovered.length > 0 ? 'pointer' : '';
    });

    return () => {
      if (declutterRafRef.current !== null) {
        cancelAnimationFrame(declutterRafRef.current);
        declutterRafRef.current = null;
      }
      for (const m of markersRef.current) m.marker.remove();
      markersRef.current = [];
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglFailed]);

  // Rebuild style when theme, showOnlineTerrain, or resort changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    styleReadyRef.current = false;
    map.setStyle(buildWinterStyle({ theme, graph, showOnlineTerrain }));

    if (lastResortIdRef.current !== graph.summary.id) {
      lastResortIdRef.current = graph.summary.id;
      lastFramedStepKeyRef.current = null;
      map.flyTo({
        center: graph.summary.center,
        zoom: 13.4,
        pitch: is3DRef.current ? 56 : 0,
        bearing: is3DRef.current ? -18 : 0,
        duration: 900,
        essential: true,
      });
    }
  }, [theme, showOnlineTerrain, graph]);

  // 60fps GeoJSON source updates without style reload
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const update = (id: string, data: GeoJSON.FeatureCollection) => {
      const src = map.getSource(id) as GeoJSONSource | undefined;
      src?.setData(data);
    };

    update(SOURCE_IDS.pistes, geojsonData.pistes);
    update(SOURCE_IDS.lifts, geojsonData.lifts);
    update(SOURCE_IDS.liftTicks, geojsonData.liftTicks);
    update(SOURCE_IDS.selectedEdge, geojsonData.selectedEdge);
    update(SOURCE_IDS.nodes, geojsonData.nodes);
    update(SOURCE_IDS.activeRoute, geojsonData.activeRoute);
    update(SOURCE_IDS.intercept, geojsonData.intercept);
    update(SOURCE_IDS.replay, geojsonData.replay);
  }, [geojsonData]);

  // Re-run marker decluttering whenever top HUD clearance offset changes
  useEffect(() => {
    declutterMarkers();
    scheduleDeclutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topHudOffsetPx]);

  // Smooth 2D / 3D pitch transition
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: is3D ? 56 : 0,
      bearing: is3D ? -18 : 0,
      duration: 550,
    });
  }, [is3D]);

  // FlyTo explicit focusTarget
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    focusOverrideAtRef.current = Date.now();
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 15.2,
      duration: 700,
      essential: true,
    });
  }, [focusTarget]);

  // Smooth 3D route camera framing when active route step changes (unless focusTarget just overrode it)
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
      zoom: Math.max(map.getZoom(), 14.1),
      pitch: is3DRef.current ? 56 : 0,
      duration: 650,
      essential: true,
    });
  }, [activeRoute, activeStepIndex]);

  // Sync crisp HTML MapLibre Markers (zero external glyph PBF dependency)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const m of markersRef.current) m.marker.remove();
    markersRef.current = [];

    const nextMarkers: ManagedMarker[] = [];
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

    const addManaged = (
      element: HTMLElement,
      lngLat: [number, number],
      priority: number,
      options: Omit<maplibregl.MarkerOptions, 'element'>,
    ) => {
      const baseDisplay = element.style.display || 'flex';
      const marker = new maplibregl.Marker({ ...options, element }).setLngLat(lngLat).addTo(map);
      nextMarkers.push({ marker, element, lngLat, priority, baseDisplay });
    };

    // Replay skier cursor (priority 1)
    if (replayTrack && replayTrack.length > 0) {
      const clampedIdx = Math.max(0, Math.min(replayIndex, replayTrack.length - 1));
      const pt = replayTrack[clampedIdx];
      addManaged(createReplayCursorElement(pt, unitSystem, theme), [pt.lng, pt.lat], 1, {
        anchor: 'center',
      });
    }

    // User GPS puck (priority 2)
    if (userPosition) {
      addManaged(
        createUserPuckElement(userPosition.bearingDeg, theme),
        [userPosition.lng, userPosition.lat],
        2,
        { anchor: 'center' },
      );
    }

    // Intercept rendezvous marker (priority 3)
    if (interceptResult?.found) {
      const rNode = nodeById.get(interceptResult.rendezvousNodeId);
      if (rNode) {
        addManaged(
          createInterceptRendezvousElement(interceptResult, onSelectNode, theme),
          [rNode.lng, rNode.lat],
          3,
          { anchor: 'bottom', offset: [0, -10] },
        );
      }
    }

    // Smart Meetup pins (priority 4)
    for (const pin of meetupPins) {
      addManaged(
        createMeetupMarkerElement(pin, theme, onSelectNode),
        [pin.lng, pin.lat],
        4,
        { anchor: 'bottom' },
      );
    }

    // Live group members (priority 5)
    for (const member of members) {
      addManaged(
        createMemberMarkerElement(member, theme, onSelectMember),
        [member.lng, member.lat],
        5,
        { anchor: 'center' },
      );
    }

    // Mountain huts / restrooms / viewpoints / patrol POIs (priority 6)
    for (const poi of graph.pois) {
      addManaged(
        createPoiMarkerElement(poi, selectedPoiId === poi.id, theme, onSelectPoi),
        [poi.lng, poi.lat],
        6,
        { anchor: 'bottom', offset: [0, -6] },
      );
    }

    // Lift wait badges at lift bases (priority 7)
    for (const est of Object.values(waitEstimates)) {
      const lift = graph.edges.find((e) => e.id === est.liftId);
      const baseNode = lift ? nodeById.get(lift.fromNodeId) : undefined;
      if (!baseNode) continue;
      addManaged(
        createWaitBadgeElement(est, theme, onSelectNode, baseNode.id),
        [baseNode.lng, baseNode.lat],
        7,
        { anchor: 'left', offset: [10, -8] },
      );
    }

    // Peak labels (priority 8)
    for (const peak of graph.peaks) {
      addManaged(createPeakLabelElement(peak, theme, unitSystem), [peak.lng, peak.lat], 8, {
        anchor: 'bottom',
      });
    }

    markersRef.current = nextMarkers;
    declutterMarkers();
    scheduleDeclutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    graph.nodes,
    graph.peaks,
    graph.pois,
    graph.edges,
    theme,
    unitSystem,
    waitEstimates,
    selectedPoiId,
    meetupPins,
    interceptResult,
    members,
    userPosition,
    replayTrack,
    replayIndex,
    onSelectNode,
    onSelectPoi,
    onSelectMember,
  ]);

  if (webglFailed) {
    return <SvgAlpineFallback {...props} />;
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden"
      data-testid="alpine-map-stage"
      data-stage="true"
      aria-label={`${graph.summary.name} Alpine Map`}
    />
  );
};
