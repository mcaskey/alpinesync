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
  peaks: 'alpinesync-peaks',
  pois: 'alpinesync-pois',
  activeRoute: 'alpinesync-active-route',
  intercept: 'alpinesync-intercept',
  replay: 'alpinesync-replay',
} as const;

const DEFAULT_3D_PITCH = 60;
const DEFAULT_TERRAIN_EXAGGERATION = 1.32;

function getInitialResortZoom(bounds: [number, number, number, number]): number {
  const span = Math.max(Math.abs(bounds[2] - bounds[0]), Math.abs(bounds[3] - bounds[1]));
  if (span > 0.13) return 12.35;
  if (span > 0.09) return 12.65;
  if (span > 0.06) return 13.0;
  return 13.3;
}

export const AlpineMapStage: React.FC<AlpineMapStageProps> = (props) => {
  const {
    graph,
    theme,
    is3D,
    showOnlineTerrain = true,
    offlineMode = false,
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
    onMapReady,
  } = props;

  const useOnlineCartography = !offlineMode && showOnlineTerrain !== false;

  const [webglFailed, setWebglFailed] = useState<boolean>(() => !isWebGLSupported());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<ManagedMarker[]>([]);
  const declutterRafRef = useRef<number | null>(null);
  const styleReadyRef = useRef(false);
  const lastResortIdRef = useRef<string>(graph.summary.id);
  const lastStyleSigRef = useRef<string>('');
  const focusOverrideAtRef = useRef<number>(0);
  const lastFramedStepKeyRef = useRef<string | null>(null);

  const onSelectNodeRef = useRef(onSelectNode);
  const onInspectNodeRef = useRef(onInspectNode);
  const onSelectEdgeRef = useRef(onSelectEdge);
  const onSelectPoiRef = useRef(onSelectPoi);
  const onMapReadyRef = useRef(onMapReady);
  const topHudOffsetPxRef = useRef(topHudOffsetPx);
  const mapPaddingRef = useRef(mapPadding);
  const is3DRef = useRef(is3D);
  const graphRef = useRef(graph);
  const useOnlineCartographyRef = useRef(useOnlineCartography);

  onSelectNodeRef.current = onSelectNode;
  onInspectNodeRef.current = onInspectNode;
  onSelectEdgeRef.current = onSelectEdge;
  onSelectPoiRef.current = onSelectPoi;
  onMapReadyRef.current = onMapReady;
  topHudOffsetPxRef.current = topHudOffsetPx;
  mapPaddingRef.current = mapPadding;
  is3DRef.current = is3D;
  graphRef.current = graph;
  useOnlineCartographyRef.current = useOnlineCartography;

  const resortBearing3D = useMemo(() => computeUpMountainBearing(graph), [graph]);
  const resortBearing3DRef = useRef(resortBearing3D);
  resortBearing3DRef.current = resortBearing3D;
  const resortZoom = useMemo(
    () => getInitialResortZoom(graph.summary.bounds),
    [graph.summary.bounds],
  );
  const resortZoomRef = useRef(resortZoom);
  resortZoomRef.current = resortZoom;

  const geojsonData = useMemo(
    () => ({
      pistes: buildPistesGeoJson(graph, opsOverrides),
      lifts: buildLiftsGeoJson(graph, opsOverrides, waitEstimates),
      liftTicks: buildLiftTicksGeoJson(graph, opsOverrides),
      selectedEdge: buildSelectedEdgeGeoJson(graph, selectedEdgeId),
      nodes: buildNodesGeoJson(graph, unitSystem, selectedNodeId),
      peaks: buildPeaksGeoJson(graph, unitSystem),
      pois: buildPoisGeoJson(graph, selectedPoiId),
      activeRoute: buildActiveRouteGeoJson(activeRoute, activeStepIndex),
      intercept: buildInterceptGeoJson(interceptResult),
      replay: buildReplayGeoJson(replayTrack, replayIndex),
    }),
    [
      graph,
      opsOverrides,
      waitEstimates,
      selectedEdgeId,
      selectedNodeId,
      selectedPoiId,
      unitSystem,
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
    ensureSource(SOURCE_IDS.nodes, data.nodes);
    ensureSource(SOURCE_IDS.peaks, data.peaks);
    ensureSource(SOURCE_IDS.pois, data.pois);
    ensureSource(SOURCE_IDS.activeRoute, data.activeRoute);
    ensureSource(SOURCE_IDS.intercept, data.intercept);
    ensureSource(SOURCE_IDS.replay, data.replay);

    // Ensure 3D terrain state matches is3D toggle whenever style reloads
    if (map.getSource('terrain-dem')) {
      map.setTerrain(
        is3DRef.current
          ? { source: 'terrain-dem', exaggeration: DEFAULT_TERRAIN_EXAGGERATION }
          : null,
      );
    }

    if (!map.getLayer('selected-edge-halo')) {
      map.addLayer({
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
      });
    }

    if (!map.getLayer('pistes-casing')) {
      map.addLayer({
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
          'line-color': '#C2850A',
          'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 2.3, 14.5, 3.5],
          'line-dasharray': [2.4, 1.7],
          'line-opacity': 0.96,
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
          'line-width': 2.6,
          'line-dasharray': [2, 2],
          'line-opacity': 0.52,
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
          'line-color': isDark ? 'rgba(12, 18, 28, 0.88)' : 'rgba(255, 255, 255, 0.94)',
          'line-width': 4.8,
          'line-opacity': ['case', ['==', ['get', 'status'], 'closed'], 0.34, 0.9],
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
          'line-width': 2.5,
          'line-opacity': 0.96,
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
          'line-width': 2.5,
          'line-dasharray': [2.4, 2],
          'line-opacity': ['case', ['==', ['get', 'status'], 'wind_hold'], 0.92, 0.45],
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
      });
    }

    // Wide 18px glove-friendly transparent touch hit corridors for pistes & lifts
    if (!map.getLayer('pistes-hit-area')) {
      map.addLayer({
        id: 'pistes-hit-area',
        type: 'line',
        source: SOURCE_IDS.pistes,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#000000',
          'line-width': 18,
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
          'line-width': 18,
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
          'line-color': '#18794E',
          'line-width': 10,
          'line-blur': 3,
          'line-opacity': 0.3,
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
          'line-color': '#18794E',
          'line-width': 4.4,
          'line-dasharray': [2.2, 1.5],
          'line-opacity': 0.98,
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
          'line-color': isDark ? '#60A5FA' : '#1D5FA8',
          'line-width': ['case', ['get', 'isActiveStep'], 16, 11],
          'line-blur': 4,
          'line-opacity': ['case', ['get', 'isActiveStep'], 0.48, 0.28],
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
          'line-color': isDark ? '#60A5FA' : '#1D5FA8',
          'line-width': ['case', ['get', 'isActiveStep'], 6, 4.2],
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
          'line-color': isDark ? 'rgba(96, 165, 250, 0.36)' : 'rgba(29, 95, 168, 0.3)',
          'line-width': 3.2,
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
          'line-color': isDark ? '#60A5FA' : '#1D5FA8',
          'line-width': 4.8,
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
    if (!map || !container || markersRef.current.length === 0) return;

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

    const sorted = [...markersRef.current].sort((a, b) => a.priority - b.priority);
    const placed: BoxRect[] = [];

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

    for (const entry of sorted) {
      if (entry.element.style.display === 'none') continue;

      const rect = entry.element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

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

  // Initialize MapLibre GL JS v5 instance with 3D DEM Terrain & Up-Mountain Framing
  useEffect(() => {
    if (webglFailed || !containerRef.current) return;

    let map: MapLibreMap;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: buildWinterStyle({
          theme,
          is3D,
          unitSystem,
          offlineMode,
          showOnlineTerrain,
          graph,
        }),
        center: graph.summary.center,
        zoom: resortZoom,
        pitch: is3D ? DEFAULT_3D_PITCH : 0,
        bearing: is3D ? resortBearing3D : 0,
        maxPitch: 78,
        attributionControl: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    mapRef.current = map;
    lastStyleSigRef.current = `${theme}|${unitSystem}|${useOnlineCartography ? 'online' : graph.summary.id}`;

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');

    // Silent error handler so optional online tiles never crash when offline
    map.on('error', () => {
      // Intentionally swallowed for resilient offline transitions
    });

    map.on('style.load', () => {
      styleReadyRef.current = true;
      attachOverlayLayers(map);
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
      attachOverlayLayers(map);
      scheduleDeclutter();
      onMapReadyRef.current?.();
    });

    map.on('move', scheduleDeclutter);
    map.on('zoom', scheduleDeclutter);
    map.on('resize', scheduleDeclutter);

    // Unified glove-friendly hit resolution: POIs -> stations -> 18px lift/piste corridors
    map.on('click', (e) => {
      if (!styleReadyRef.current) return;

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

    map.on('mousemove', (e) => {
      if (!styleReadyRef.current) return;
      const interactiveLayers = [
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

  // Rebuild style ONLY when theme, unitSystem, or online/offline cartography mode changes
  const styleSignature = `${theme}|${unitSystem}|${useOnlineCartography ? 'online' : graph.summary.id}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (lastStyleSigRef.current === styleSignature) return;
    lastStyleSigRef.current = styleSignature;

    styleReadyRef.current = false;
    map.setStyle(
      buildWinterStyle({
        theme,
        is3D: is3DRef.current,
        unitSystem,
        offlineMode,
        showOnlineTerrain,
        graph,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleSignature]);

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
    update(SOURCE_IDS.peaks, geojsonData.peaks);
    update(SOURCE_IDS.pois, geojsonData.pois);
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
      bearing: is3D ? resortBearing3DRef.current : 0,
      duration: 600,
      essential: true,
    });
  }, [is3D]);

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

  // Sync compact live tactical HTML markers (Riders, GPS Puck, Meetup Pins, Intercept, Replay)
  // Static geography (pistes, lifts, stations, peaks, POIs) uses GPU symbol collision above!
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
          createInterceptRendezvousElement(
            interceptResult,
            onInspectNode ?? onSelectNode,
            theme,
          ),
          [rNode.lng, rNode.lat],
          3,
          { anchor: 'bottom', offset: [0, -10] },
        );
      }
    }

    // Smart Meetup pins (priority 4)
    for (const pin of meetupPins) {
      addManaged(
        createMeetupMarkerElement(pin, theme, onInspectNode ?? onSelectNode),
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

    // Offline-only fallback labels when remote font glyphs are disabled
    if (!useOnlineCartography) {
      for (const poi of graph.pois.filter((p) => p.kind === 'restaurant' || p.kind === 'patrol')) {
        addManaged(
          createPoiMarkerElement(poi, selectedPoiId === poi.id, theme, onSelectPoi),
          [poi.lng, poi.lat],
          6,
          { anchor: 'bottom', offset: [0, -6] },
        );
      }
      for (const peak of graph.peaks) {
        addManaged(createPeakLabelElement(peak, theme, unitSystem), [peak.lng, peak.lat], 7, {
          anchor: 'bottom',
        });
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
    return <SvgAlpineFallback {...props} />;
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
};
