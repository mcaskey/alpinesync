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
  buildNodesGeoJson,
  buildPistesGeoJson,
  buildReplayGeoJson,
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
    onSelectNode,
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
  const onSelectNodeRef = useRef(onSelectNode);
  const onMapReadyRef = useRef(onMapReady);

  onSelectNodeRef.current = onSelectNode;
  onMapReadyRef.current = onMapReady;

  const geojsonData = useMemo(
    () => ({
      pistes: buildPistesGeoJson(graph, opsOverrides),
      lifts: buildLiftsGeoJson(graph, opsOverrides),
      nodes: buildNodesGeoJson(graph),
      activeRoute: buildActiveRouteGeoJson(activeRoute, activeStepIndex),
      intercept: buildInterceptGeoJson(interceptResult),
      replay: buildReplayGeoJson(replayTrack, replayIndex),
    }),
    [graph, opsOverrides, activeRoute, activeStepIndex, interceptResult, replayTrack, replayIndex],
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
    ensureSource(SOURCE_IDS.nodes, data.nodes);
    ensureSource(SOURCE_IDS.activeRoute, data.activeRoute);
    ensureSource(SOURCE_IDS.intercept, data.intercept);
    ensureSource(SOURCE_IDS.replay, data.replay);

    if (!map.getLayer('pistes-casing')) {
      map.addLayer({
        id: 'pistes-casing',
        type: 'line',
        source: SOURCE_IDS.pistes,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isDark ? 'rgba(11, 18, 32, 0.88)' : 'rgba(255, 255, 255, 0.92)',
          'line-width': ['case', ['==', ['get', 'difficulty'], 'double_black'], 6.8, 5.6],
          'line-opacity': ['case', ['get', 'isClosed'], 0.35, 0.9],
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
          'line-color': ['case', ['==', ['get', 'status'], 'wind_hold'], '#D97706', '#94A3B8'],
          'line-width': 2.4,
          'line-dasharray': [2, 2],
          'line-opacity': 0.45,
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
          'line-color': isDark ? '#94A3B8' : '#334155',
          'line-width': 2.5,
          'line-opacity': 0.9,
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
          'line-color': ['case', ['==', ['get', 'status'], 'wind_hold'], '#D97706', '#94A3B8'],
          'line-width': 2.2,
          'line-dasharray': [2.4, 2],
          'line-opacity': ['case', ['==', ['get', 'status'], 'wind_hold'], 0.8, 0.42],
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
          'line-color': '#10B981',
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
          'line-color': '#10B981',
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
          'line-color': [
            'case',
            ['get', 'isActiveStep'],
            '#38BDF8',
            isDark ? '#4A8FE7' : '#1D5FA8',
          ],
          'line-width': ['case', ['get', 'isActiveStep'], 5.2, 3.8],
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
          'line-color': isDark ? 'rgba(56, 189, 248, 0.32)' : 'rgba(2, 132, 199, 0.28)',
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
          'line-color': '#38BDF8',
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
            6,
            'village',
            6,
            'hut',
            5,
            4,
          ],
          'circle-color': isDark ? '#1E293B' : '#FFFFFF',
          'circle-stroke-color': isDark ? '#4A8FE7' : '#1D5FA8',
          'circle-stroke-width': 2,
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

    const safeTop = containerRect.height > 280 ? 64 : 8;
    const safeBottom = containerRect.height > 280 ? 84 : 8;
    const safeLeft = 8;
    const safeRight = 8;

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

      // Cull any marker whose label/box clips outside the safe viewport bounds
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

    map.on('click', 'nodes-circles', (e) => {
      const feature = e.features?.[0];
      const nodeId = feature?.properties?.id as string | undefined;
      if (nodeId) {
        onSelectNodeRef.current?.(nodeId);
      }
    });

    map.on('mouseenter', 'nodes-circles', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'nodes-circles', () => {
      map.getCanvas().style.cursor = '';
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
      map.flyTo({
        center: graph.summary.center,
        zoom: 13.4,
        pitch: is3D ? 56 : 0,
        bearing: is3D ? -18 : 0,
        duration: 900,
        essential: true,
      });
    }
  }, [theme, showOnlineTerrain, graph, is3D]);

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
    update(SOURCE_IDS.nodes, geojsonData.nodes);
    update(SOURCE_IDS.activeRoute, geojsonData.activeRoute);
    update(SOURCE_IDS.intercept, geojsonData.intercept);
    update(SOURCE_IDS.replay, geojsonData.replay);
  }, [geojsonData]);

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

  // FlyTo focusTarget
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom ?? 15.2,
      duration: 700,
      essential: true,
    });
  }, [focusTarget]);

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
      addManaged(createReplayCursorElement(pt), [pt.lng, pt.lat], 1, { anchor: 'center' });
    }

    // User GPS puck (priority 2)
    if (userPosition) {
      addManaged(
        createUserPuckElement(userPosition.bearingDeg),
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
          createInterceptRendezvousElement(interceptResult, onSelectNode),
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

    // Mountain huts / POIs (priority 6)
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
      addManaged(createPeakLabelElement(peak, theme), [peak.lng, peak.lat], 8, {
        anchor: 'bottom',
      });
    }

    markersRef.current = nextMarkers;
    declutterMarkers();
    scheduleDeclutter();
  }, [
    graph.nodes,
    graph.peaks,
    graph.pois,
    graph.edges,
    theme,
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
      aria-label={`${graph.summary.name} Alpine Map`}
    />
  );
};
