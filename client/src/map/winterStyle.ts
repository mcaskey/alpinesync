import * as maplibregl from 'maplibre-gl';
import type {
  HillshadeLayerSpecification,
  LayerSpecification,
  SkySpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import mlcontour from 'maplibre-contour';
import { PMTiles, Protocol } from 'pmtiles';
import type { ResortGraph } from '@alpinesync/core';
import {
  cachedFetchArrayBuffer,
  createCachedPmtilesSource,
} from '../lib/lazyTileCache';
import type { OfflineMountainPack } from '../lib/offlinePackService';
import { computeSolarPosition, type SolarPosition } from './solarPosition';

export type BasemapMode = 'topo' | 'satellite' | 'night';

export function buildHillshadePaint(options: {
  isSatellite: boolean;
  effectiveDark: boolean;
  solar: SolarPosition | null;
}): NonNullable<HillshadeLayerSpecification['paint']> {
  const { isSatellite, effectiveDark, solar } = options;
  const palette = effectiveDark ? DARK_ALPINE : LIGHT_ALPINE;

  if (solar) {
    return {
      'hillshade-method': 'combined',
      'hillshade-illumination-direction': [solar.hillshadeDirectionDeg],
      'hillshade-illumination-altitude': [Math.max(8, Math.min(75, Math.round(solar.altitudeDeg)))],
      'hillshade-illumination-anchor': 'map',
      'hillshade-exaggeration': isSatellite
        ? Number((solar.hillshadeExaggeration * 0.5).toFixed(2))
        : solar.hillshadeExaggeration,
      'hillshade-shadow-color': [palette.hillshadeShadow],
      'hillshade-highlight-color': [palette.hillshadeHighlight],
      'hillshade-accent-color': palette.hillshadeAccent,
    };
  }

  return {
    'hillshade-method': 'multidirectional',
    'hillshade-illumination-anchor': 'map',
    'hillshade-illumination-direction': [270, 315, 0, 45],
    'hillshade-illumination-altitude': [30, 35, 30, 35],
    'hillshade-exaggeration': isSatellite ? 0.28 : effectiveDark ? 0.54 : 0.62,
    'hillshade-highlight-color': isSatellite
      ? [
          'rgba(255,255,255,0.22)',
          'rgba(255,255,255,0.30)',
          'rgba(240,248,255,0.20)',
          'rgba(255,250,240,0.20)',
        ]
      : effectiveDark
        ? [
            'rgba(78,108,144,0.34)',
            'rgba(104,142,188,0.46)',
            'rgba(64,92,126,0.32)',
            'rgba(72,102,138,0.30)',
          ]
        : [
            'rgba(255,252,244,0.68)',
            'rgba(255,255,255,0.88)',
            'rgba(244,250,255,0.62)',
            'rgba(255,250,242,0.58)',
          ],
    'hillshade-shadow-color': isSatellite
      ? [
          'rgba(8,14,24,0.28)',
          'rgba(6,12,22,0.34)',
          'rgba(10,16,28,0.24)',
          'rgba(8,14,24,0.26)',
        ]
      : effectiveDark
        ? [
            'rgba(3,7,16,0.58)',
            'rgba(2,6,14,0.66)',
            'rgba(4,9,20,0.52)',
            'rgba(3,8,18,0.54)',
          ]
        : [
            'rgba(58,86,124,0.42)',
            'rgba(44,72,110,0.54)',
            'rgba(66,94,132,0.38)',
            'rgba(54,82,118,0.40)',
          ],
    'hillshade-accent-color': palette.hillshadeAccent,
  };
}

export interface WinterStyleOptions {
  theme: 'light' | 'dark';
  basemapMode?: BasemapMode;
  is3D?: boolean;
  unitSystem?: 'metric' | 'imperial';
  offlineMode?: boolean;
  showOnlineTerrain?: boolean;
  showSlopeAngle?: boolean;
  enable3DBuildings?: boolean;
  fineContours?: boolean;
  sunHourLocal?: number | null;
  mountainLatLng?: [number, number];
  graph?: ResortGraph;
  offlinePack?: OfflineMountainPack | null;
}

const MAPTERHORN_DEM_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const OPENFREEMAP_PLANET_URL = 'https://tiles.openfreemap.org/planet';
const OPENFREEMAP_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const OPENSKIMAP_ARCHIVE_URL =
  'https://izpuakeqwhvwqoatjjxg.supabase.co/storage/v1/object/public/alpinesync-tiles/planet-ski.pmtiles';
const OPENSKIMAP_TILES_URL = `pmtiles://${OPENSKIMAP_ARCHIVE_URL}`;
const ESRI_WORLD_IMAGERY_TILES =
  'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

let sharedDemSource: InstanceType<typeof mlcontour.DemSource> | null = null;
let protocolRegistered = false;
let pmtilesProtocolRegistered = false;
let satelliteProtocolRegistered = false;

function ensurePmtilesProtocol(): void {
  if (typeof window === 'undefined' || pmtilesProtocolRegistered) return;
  try {
    const pmtilesProtocol = new Protocol();
    pmtilesProtocol.add(new PMTiles(createCachedPmtilesSource(OPENSKIMAP_ARCHIVE_URL)));
    maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile);
    pmtilesProtocolRegistered = true;
  } catch {
    // Protocol may already be registered across hot reloads
    pmtilesProtocolRegistered = true;
  }
}

function ensureSatelliteProtocol(): void {
  if (typeof window === 'undefined' || satelliteProtocolRegistered) return;
  try {
    maplibregl.addProtocol('alpine-sat', async (params, abortController) => {
      const match = params.url.match(/^alpine-sat:\/\/(\d+)\/(\d+)\/(\d+)/);
      if (!match) return { data: new ArrayBuffer(0) };
      const [, z, x, y] = match;
      const remoteUrl = ESRI_WORLD_IMAGERY_TILES.replace('{z}', z)
        .replace('{y}', y)
        .replace('{x}', x);
      const data = await cachedFetchArrayBuffer(`sat:${z}/${x}/${y}`, remoteUrl, {
        signal: abortController.signal,
      });
      return { data };
    });
    satelliteProtocolRegistered = true;
  } catch {
    satelliteProtocolRegistered = true;
  }
}

function getContourDemSource(): InstanceType<typeof mlcontour.DemSource> | null {
  if (typeof window === 'undefined') return null;
  if (!sharedDemSource) {
    try {
      sharedDemSource = new mlcontour.DemSource({
        url: MAPTERHORN_DEM_TILES,
        encoding: 'terrarium',
        maxzoom: 14,
        minzoom: 0,
        sparse: true,
        worker: typeof Worker !== 'undefined',
        cacheSize: 160,
      });
    } catch {
      return null;
    }
  }
  if (sharedDemSource && !protocolRegistered) {
    try {
      sharedDemSource.setupMaplibre(maplibregl);
      protocolRegistered = true;
    } catch {
      // Protocol may already be registered across hot reloads
      protocolRegistered = true;
    }
  }
  return sharedDemSource;
}

interface AlpinePalette {
  snowCanvas: string;
  forestFill: string;
  parkFill: string;
  glacierFill: string;
  glacierLine: string;
  rockFill: string;
  villageLanduse: string;
  waterFill: string;
  waterwayLine: string;
  buildingFill: string;
  buildingOutline: string;
  roadCasing: string;
  roadMinor: string;
  roadMajor: string;
  railwayLine: string;
  borderLine: string;
  osmAerialway: string;
  contourMinor: string;
  contourMajor: string;
  contourText: string;
  placeText: string;
  peakText: string;
  haloColor: string;
  hillshadeShadow: string;
  hillshadeHighlight: string;
  hillshadeAccent: string;
  sky: SkySpecification;
}

const LIGHT_ALPINE: AlpinePalette = {
  snowCanvas: '#EFF4F9',
  forestFill: '#CFE2D5',
  parkFill: '#DCEBE0',
  glacierFill: '#CEE6FA',
  glacierLine: 'rgba(66, 132, 196, 0.34)',
  rockFill: '#D7DFE9',
  villageLanduse: '#E4E8EE',
  waterFill: '#9BC5E6',
  waterwayLine: '#7FB2DC',
  buildingFill: '#CFD8E3',
  buildingOutline: '#BAC6D4',
  roadCasing: 'rgba(182, 194, 208, 0.72)',
  roadMinor: 'rgba(255, 255, 255, 0.88)',
  roadMajor: '#F8FAFC',
  railwayLine: 'rgba(100, 116, 139, 0.58)',
  borderLine: 'rgba(100, 116, 139, 0.55)',
  osmAerialway: 'rgba(71, 85, 105, 0.24)',
  contourMinor: 'rgba(74, 105, 138, 0.17)',
  contourMajor: 'rgba(52, 84, 118, 0.32)',
  contourText: 'rgba(52, 84, 118, 0.78)',
  placeText: '#334155',
  peakText: '#1E293B',
  haloColor: 'rgba(248, 251, 255, 0.94)',
  hillshadeShadow: '#516D8E',
  hillshadeHighlight: '#FFFFFF',
  hillshadeAccent: '#3C5675',
  sky: {
    'sky-color': '#B8D4F2',
    'sky-horizon-blend': 0.45,
    'horizon-color': '#EDF4FC',
    'horizon-fog-blend': 0.55,
    'fog-color': '#E6EFF9',
    'fog-ground-blend': 0.76,
  },
};

const DARK_ALPINE: AlpinePalette = {
  snowCanvas: '#0D141F',
  forestFill: '#122828',
  parkFill: '#102224',
  glacierFill: '#15304B',
  glacierLine: 'rgba(116, 182, 246, 0.26)',
  rockFill: '#1A2433',
  villageLanduse: '#151E2B',
  waterFill: '#173A5E',
  waterwayLine: '#235280',
  buildingFill: '#1E2A3B',
  buildingOutline: '#2B3B52',
  roadCasing: 'rgba(15, 23, 42, 0.8)',
  roadMinor: 'rgba(51, 65, 85, 0.72)',
  roadMajor: 'rgba(71, 85, 105, 0.86)',
  railwayLine: 'rgba(148, 163, 184, 0.42)',
  borderLine: 'rgba(148, 163, 184, 0.44)',
  osmAerialway: 'rgba(148, 163, 184, 0.22)',
  contourMinor: 'rgba(136, 174, 218, 0.14)',
  contourMajor: 'rgba(162, 200, 242, 0.28)',
  contourText: 'rgba(176, 208, 244, 0.75)',
  placeText: '#CBD5E1',
  peakText: '#E2E8F0',
  haloColor: 'rgba(10, 16, 26, 0.94)',
  hillshadeShadow: '#030710',
  hillshadeHighlight: '#3D5675',
  hillshadeAccent: '#1E3048',
  sky: {
    'sky-color': '#070F1C',
    'sky-horizon-blend': 0.48,
    'horizon-color': '#18283E',
    'horizon-fog-blend': 0.55,
    'fog-color': '#101A29',
    'fog-ground-blend': 0.78,
  },
};

/**
 * Gentle, zero-wireframe offline snowpack elevation backdrop used ONLY when
 * offlineMode is enabled (no angular spiderweb polygons or pie-wedge lines).
 */
function buildSmoothOfflineBackdrop(
  graph?: ResortGraph,
  offlinePack?: OfflineMountainPack | null,
): GeoJSON.FeatureCollection {
  if (!graph && !offlinePack) {
    return { type: 'FeatureCollection', features: [] };
  }

  let anchors: Array<{ lng: number; lat: number; rx: number; ry: number }>;
  if (offlinePack) {
    let minLng = offlinePack.center[0] - 0.03;
    let maxLng = offlinePack.center[0] + 0.03;
    let minLat = offlinePack.center[1] - 0.025;
    let maxLat = offlinePack.center[1] + 0.025;
    for (const p of offlinePack.peaks) {
      minLng = Math.min(minLng, p.lng);
      maxLng = Math.max(maxLng, p.lng);
      minLat = Math.min(minLat, p.lat);
      maxLat = Math.max(maxLat, p.lat);
    }
    const spanLng = Math.max(0.03, maxLng - minLng);
    const spanLat = Math.max(0.025, maxLat - minLat);
    anchors = [
      { lng: offlinePack.center[0], lat: offlinePack.center[1], rx: spanLng * 0.42, ry: spanLat * 0.42 },
      ...offlinePack.peaks.slice(0, 4).map((p) => ({
        lng: p.lng,
        lat: p.lat,
        rx: spanLng * 0.28,
        ry: spanLat * 0.28,
      })),
    ];
  } else if (graph) {
    const [minLng, minLat, maxLng, maxLat] = graph.summary.bounds;
    const spanLng = Math.max(0.02, maxLng - minLng);
    const spanLat = Math.max(0.02, maxLat - minLat);
    anchors = [
      ...graph.peaks.map((p) => ({ lng: p.lng, lat: p.lat, rx: spanLng * 0.36, ry: spanLat * 0.36 })),
      ...graph.nodes
        .filter((n) => n.kind === 'summit')
        .slice(0, 4)
        .map((n) => ({ lng: n.lng, lat: n.lat, rx: spanLng * 0.26, ry: spanLat * 0.26 })),
    ];
  } else {
    return { type: 'FeatureCollection', features: [] };
  }

  const features: GeoJSON.Feature[] = [];

  const scales = [0.95, 0.68, 0.42];
  const steps = 48;
  anchors.slice(0, 5).forEach((a, idx) => {
    scales.forEach((s, band) => {
      const ring: [number, number][] = [];
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const smooth = 1 + 0.08 * Math.sin(theta * 2 + idx) + 0.04 * Math.cos(theta * 3 - band);
        ring.push([
          Number((a.lng + Math.cos(theta) * a.rx * s * smooth).toFixed(6)),
          Number((a.lat + Math.sin(theta) * a.ry * s * smooth).toFixed(6)),
        ]);
      }
      features.push({
        type: 'Feature',
        properties: { band },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
    });
  });

  return { type: 'FeatureCollection', features };
}

/**
 * Builds a high-detail 3D winter alpine MapLibre GL JS v5 style combining:
 * - Real 512px Terrarium 3D DEM terrain mesh (`tiles.mapterhorn.com`) + atmospheric sky
 * - Multi-directional sculpted snowpack hillshading
 * - Real DEM topographic contour lines & elevation labels (`maplibre-contour`)
 * - OpenFreeMap winter-styled vector geography (glaciers, conifer forests, lakes, rivers,
 *   alpine villages, chalet buildings, cogwheel railways, borders, and surrounding peaks)
 * - Clean zero-network offline fallback when `offlineMode` is true.
 */
export function buildWinterStyle({
  theme,
  basemapMode = 'topo',
  is3D = true,
  unitSystem = 'metric',
  offlineMode = false,
  showOnlineTerrain = true,
  showSlopeAngle = false,
  enable3DBuildings = true,
  fineContours = true,
  sunHourLocal = null,
  mountainLatLng,
  graph,
  offlinePack,
}: WinterStyleOptions): StyleSpecification {
  const effectiveDark = basemapMode === 'night' || (basemapMode !== 'satellite' && theme === 'dark');
  const palette = effectiveDark ? DARK_ALPINE : LIGHT_ALPINE;
  const isSatellite = basemapMode === 'satellite';
  const useOnlineCartography = !offlineMode && showOnlineTerrain !== false;

  const runDifficultyColor: maplibregl.ExpressionSpecification = [
    'match',
    ['coalesce', ['get', 'difficulty'], ''],
    'novice',
    '#18794E',
    'easy',
    '#1862B8',
    'intermediate',
    '#CE2D24',
    'advanced',
    '#0B0D10',
    'expert',
    '#0B0D10',
    'extreme',
    '#0B0D10',
    'freeride',
    '#C2850A',
    '#1862B8',
  ];

  const runLabelInkColor: maplibregl.ExpressionSpecification =
    effectiveDark || isSatellite
      ? [
          'match',
          ['coalesce', ['get', 'difficulty'], ''],
          'novice',
          '#4ADE80',
          'easy',
          '#60A5FA',
          'intermediate',
          '#F87171',
          'advanced',
          '#F8FAFC',
          'expert',
          '#F8FAFC',
          'extreme',
          '#F8FAFC',
          'freeride',
          '#FBBF24',
          '#93C5FD',
        ]
      : [
          'match',
          ['coalesce', ['get', 'difficulty'], ''],
          'novice',
          '#14693D',
          'easy',
          '#155299',
          'intermediate',
          '#B91C1C',
          'advanced',
          '#0B0D10',
          'expert',
          '#0B0D10',
          'extreme',
          '#0B0D10',
          'freeride',
          '#9A6B04',
          '#155299',
        ];

  const runCasingColor = '#FFFFFF';

  const isOperatingFilter: maplibregl.FilterSpecification = [
    '!',
    [
      'in',
      ['coalesce', ['get', 'status'], 'operating'],
      ['literal', ['abandoned', 'disused', 'razed', 'proposed', 'construction']],
    ],
  ];

  const liftTypeExpr: maplibregl.ExpressionSpecification = [
    'coalesce',
    ['get', 'liftType'],
    ['get', 'lift_type'],
    ['get', 'aerialway'],
    '',
  ];
  const isMajorAerialwayExpr: maplibregl.ExpressionSpecification = [
    'in',
    liftTypeExpr,
    ['literal', ['cable_car', 'gondola', 'funicular', 'cog_rail']],
  ];
  const isSurfaceLiftExpr: maplibregl.ExpressionSpecification = [
    'in',
    liftTypeExpr,
    ['literal', ['drag_lift', 't-bar', 'j-bar', 'platter', 'rope_tow', 'magic_carpet']],
  ];

  const sources: Record<string, SourceSpecification> = {};
  const layers: LayerSpecification[] = [
    {
      id: 'snowpack-background',
      type: 'background',
      paint: {
        'background-color': palette.snowCanvas,
      },
    },
  ];

  if (!useOnlineCartography) {
    sources['offline-snow-bands'] = {
      type: 'geojson',
      data: buildSmoothOfflineBackdrop(graph, offlinePack),
    };
    const offlineFills =
      theme === 'dark'
        ? ['rgba(24, 38, 58, 0.45)', 'rgba(30, 48, 72, 0.45)', 'rgba(38, 60, 88, 0.5)']
        : ['rgba(224, 235, 246, 0.65)', 'rgba(235, 243, 251, 0.72)', 'rgba(246, 250, 255, 0.82)'];
    offlineFills.forEach((fill, band) => {
      layers.push({
        id: `offline-band-${band}`,
        type: 'fill',
        source: 'offline-snow-bands',
        filter: ['==', ['get', 'band'], band],
        paint: { 'fill-color': fill },
      });
    });

    if (offlinePack) {
      sources['offline-pack-runs'] = {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: offlinePack.runFeatures },
      };
      sources['offline-pack-lifts'] = {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: offlinePack.liftFeatures },
      };

      layers.push(
        {
          id: 'osm-runs-casing',
          type: 'line',
          source: 'offline-pack-runs',
          minzoom: 9.5,
          filter: isOperatingFilter,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': runCasingColor,
            'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 3.2, 14.5, 6.4],
            'line-opacity': 0.9,
          },
        },
        {
          id: 'osm-runs-downhill',
          type: 'line',
          source: 'offline-pack-runs',
          minzoom: 9.5,
          filter: isOperatingFilter,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': runDifficultyColor,
            'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 1.8, 14.5, 3.8],
            'line-opacity': 0.96,
          },
        },
        {
          id: 'osm-lifts-casing',
          type: 'line',
          source: 'offline-pack-lifts',
          minzoom: 9.5,
          filter: isOperatingFilter,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': effectiveDark ? 'rgba(12, 18, 28, 0.9)' : 'rgba(255, 255, 255, 0.92)',
            'line-width': [
              'case',
              isMajorAerialwayExpr,
              5.0,
              isSurfaceLiftExpr,
              3.4,
              4.4,
            ],
          },
        },
        {
          id: 'osm-lifts-line',
          type: 'line',
          source: 'offline-pack-lifts',
          minzoom: 9.5,
          filter: isOperatingFilter,
          layout: { 'line-cap': 'butt', 'line-join': 'round' },
          paint: {
            'line-color': effectiveDark ? '#F8FAFC' : '#1E293B',
            'line-width': [
              'case',
              isMajorAerialwayExpr,
              2.8,
              isSurfaceLiftExpr,
              1.6,
              2.2,
            ],
            'line-dasharray': [3, 1.5],
          },
        },
        {
          id: 'osm-runs-hit',
          type: 'line',
          source: 'offline-pack-runs',
          minzoom: 9.5,
          filter: isOperatingFilter,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000000',
            'line-width': 16,
            'line-opacity': 0.005,
          },
        },
        {
          id: 'osm-lifts-hit',
          type: 'line',
          source: 'offline-pack-lifts',
          minzoom: 9.5,
          filter: isOperatingFilter,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#000000',
            'line-width': 16,
            'line-opacity': 0.005,
          },
        },
      );
    }

    return {
      version: 8,
      name: theme === 'dark' ? 'AlpineSync Offline Night' : 'AlpineSync Offline Daylight',
      sources,
      layers,
    };
  }

  // 1. OpenFreeMap global vector geography + OpenSkiMap + 512px DEM sources + optional Satellite & Slope Angle
  sources['openmaptiles'] = {
    type: 'vector',
    url: OPENFREEMAP_PLANET_URL,
  };

  ensurePmtilesProtocol();
  sources['openskimap'] = {
    type: 'vector',
    url: OPENSKIMAP_TILES_URL,
    attribution: '© OpenSkiMap.org · © OpenStreetMap contributors (ODbL)',
  };

  if (isSatellite) {
    ensureSatelliteProtocol();
    sources['esri-satellite'] = {
      type: 'raster',
      tiles: ['alpine-sat://{z}/{x}/{y}'],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Esri, Maxar, Earthstar Geographics',
    };
  }

  if (showSlopeAngle) {
    sources['slope-angle'] = {
      type: 'raster',
      tiles: ['slope-angle://{z}/{x}/{y}'],
      tileSize: 256,
      minzoom: 10,
      maxzoom: 15,
    };
  }

  const contourDem = getContourDemSource();
  const sharedDemTiles = contourDem ? [contourDem.sharedDemProtocolUrl] : [MAPTERHORN_DEM_TILES];

  sources['terrain-dem'] = {
    type: 'raster-dem',
    tiles: sharedDemTiles,
    encoding: 'terrarium',
    tileSize: 512,
    maxzoom: 14,
  };

  sources['hillshade-dem'] = {
    type: 'raster-dem',
    tiles: sharedDemTiles,
    encoding: 'terrarium',
    tileSize: 512,
    maxzoom: 14,
  };

  const isImperial = unitSystem === 'imperial';
  if (contourDem) {
    const contourThresholds: Record<number, number[]> = isImperial
      ? {
          11: [250, 1000],
          12: [100, 500],
          13: [100, 500],
          14: [50, 250],
        }
      : {
          11: [100, 500],
          12: [50, 250],
          13: [25, 100],
          14: [20, 100],
        };
    if (fineContours) {
      contourThresholds[15] = isImperial ? [25, 100] : [10, 50];
    }
    sources['contours-dem'] = {
      type: 'vector',
      tiles: [
        contourDem.contourProtocolUrl({
          multiplier: isImperial ? 3.28084 : 1,
          overzoom: 1,
          thresholds: contourThresholds,
          elevationKey: 'ele',
          levelKey: 'level',
          contourLayer: 'contours',
        }),
      ],
      maxzoom: 15,
    };
  }

  // 2. Real-world winter landcover OR Esri World Imagery draped over 3D DEM
  if (isSatellite) {
    layers.push({
      id: 'esri-satellite-imagery',
      type: 'raster',
      source: 'esri-satellite',
      paint: {
        'raster-opacity': 1,
        'raster-contrast': 0.06,
      },
    });
  } else {
    layers.push(
      {
        id: 'base-park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        paint: {
          'fill-color': palette.parkFill,
          'fill-opacity': 0.36,
        },
      },
      {
        id: 'base-landcover-wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'wood'],
        paint: {
          'fill-color': palette.forestFill,
          'fill-opacity': 0.56,
        },
      },
      {
        id: 'base-landcover-rock',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['rock', 'sand']]],
        paint: {
          'fill-color': palette.rockFill,
          'fill-opacity': 0.55,
        },
      },
      {
        id: 'base-landcover-glacier',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['ice', 'glacier']]],
        paint: {
          'fill-color': palette.glacierFill,
          'fill-opacity': 0.72,
        },
      },
      {
        id: 'base-landcover-glacier-outline',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['ice', 'glacier']]],
        paint: {
          'line-color': palette.glacierLine,
          'line-width': 1,
        },
      },
      {
        id: 'base-landuse-village',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'commercial', 'railway']]],
        paint: {
          'fill-color': palette.villageLanduse,
          'fill-opacity': 0.65,
        },
      },
    );
  }

  const solar =
    typeof sunHourLocal === 'number' && mountainLatLng
      ? computeSolarPosition(mountainLatLng[0], mountainLatLng[1], sunHourLocal)
      : null;

  // 2b. GPU Hypsometric Snow-Line Color Relief (zero extra tile fetches; driven by hillshade-dem)
  if (!isSatellite) {
    layers.push({
      id: 'alpine-elevation-relief',
      type: 'color-relief',
      source: 'hillshade-dem',
      paint: {
        'color-relief-opacity': effectiveDark ? 0.24 : 0.25,
        'color-relief-color': effectiveDark
          ? [
              'interpolate',
              ['linear'],
              ['elevation'],
              500,
              '#0E1A22',
              1400,
              '#132333',
              2100,
              '#1A2D42',
              2900,
              '#243A54',
              3800,
              '#324E6E',
            ]
          : [
              'interpolate',
              ['linear'],
              ['elevation'],
              500,
              '#D4E4D8',
              1400,
              '#DFEAE8',
              2000,
              '#EBF2F8',
              2800,
              '#F5F9FD',
              3800,
              '#FFFFFF',
            ],
      },
    });
  }

  // 3. Sculpted 3D Alpine Snowpack Multidirectional / Combined Solar Hillshade
  layers.push({
    id: 'alpine-terrain-hillshade',
    type: 'hillshade',
    source: 'hillshade-dem',
    paint: buildHillshadePaint({ isSatellite, effectiveDark, solar }),
  });

  // 3b. Avalanche Slope-Angle (27 deg - 45+ deg) DEM Shader right above hillshade/satellite and below runs/lifts
  if (showSlopeAngle) {
    layers.push({
      id: 'slope-angle-overlay',
      type: 'raster',
      source: 'slope-angle',
      minzoom: 10,
      maxzoom: 15,
      paint: {
        'raster-opacity': 0.92,
        'raster-fade-duration': 150,
      },
    });
  }

  // 4. Real Topographic Contour Lines & Elevation Numerals
  if (contourDem) {
    layers.push(
      {
        id: 'topo-contours-minor',
        type: 'line',
        source: 'contours-dem',
        'source-layer': 'contours',
        minzoom: 13.0,
        filter: ['==', ['get', 'level'], 0],
        paint: {
          'line-color': palette.contourMinor,
          'line-width': 0.65,
          'line-opacity': is3D ? 0.52 : 0.72,
        },
      },
      {
        id: 'topo-contours-major',
        type: 'line',
        source: 'contours-dem',
        'source-layer': 'contours',
        minzoom: 11.4,
        filter: ['>', ['get', 'level'], 0],
        paint: {
          'line-color': palette.contourMajor,
          'line-width': 1.15,
          'line-opacity': is3D ? 0.68 : 0.85,
        },
      },
    );
  }

  // 5. Lakes, Alpine Rivers, Village Chalet Footprints, Roads, Cogwheel Railways & International Borders
  layers.push(
    {
      id: 'base-waterway-stream',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      filter: ['!=', ['get', 'class'], 'river'],
      minzoom: 12,
      paint: {
        'line-color': palette.waterwayLine,
        'line-width': 1.1,
        'line-opacity': 0.75,
      },
    },
    {
      id: 'base-waterway-river',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      filter: ['==', ['get', 'class'], 'river'],
      paint: {
        'line-color': palette.waterwayLine,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 2.8],
        'line-opacity': 0.85,
      },
    },
    {
      id: 'base-water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: {
        'fill-color': palette.waterFill,
        'fill-opacity': 0.88,
      },
    },
    {
      id: 'base-buildings',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 13,
      paint: {
        'fill-color': palette.buildingFill,
        'fill-outline-color': palette.buildingOutline,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.35, 15, 0.82],
      },
    },
    {
      id: 'base-roads-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 12.6,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': palette.roadCasing,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.6, 15, 4.6],
      },
    },
    {
      id: 'base-roads-core',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 12.6,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': [
          'match',
          ['get', 'class'],
          ['motorway', 'trunk', 'primary', 'secondary'],
          palette.roadMajor,
          palette.roadMinor,
        ],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.9, 15, 3.1],
      },
    },
  );
  const isMainRailFilter: maplibregl.FilterSpecification = [
    'all',
    [
      'any',
      ['==', ['get', 'class'], 'rail'],
      [
        'all',
        ['==', ['get', 'class'], 'transit'],
        ['in', ['get', 'subclass'], ['literal', ['funicular', 'tram', 'light_rail', 'rail']]],
      ],
    ],
    [
      '!',
      ['in', ['coalesce', ['get', 'service'], ''], ['literal', ['yard', 'siding', 'spur', 'crossover']]],
    ],
  ];
  const isSurfaceRailFilter: maplibregl.FilterSpecification = [
    'all',
    isMainRailFilter,
    ['!=', ['coalesce', ['get', 'brunnel'], ''], 'tunnel'],
  ];
  const isTunnelRailFilter: maplibregl.FilterSpecification = [
    'all',
    isMainRailFilter,
    ['==', ['coalesce', ['get', 'brunnel'], ''], 'tunnel'],
  ];
  const isServiceRailFilter: maplibregl.FilterSpecification = [
    'all',
    ['==', ['get', 'class'], 'rail'],
    ['in', ['coalesce', ['get', 'service'], ''], ['literal', ['yard', 'siding', 'spur', 'crossover']]],
  ];
  const railStationPoiFilter: maplibregl.FilterSpecification = [
    'all',
    ['==', ['get', 'class'], 'railway'],
    ['in', ['coalesce', ['get', 'subclass'], ''], ['literal', ['station', 'halt', 'tram_stop', 'funicular']]],
  ];

  layers.push(
    {
      id: 'base-railway-service',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 12.6,
      filter: isServiceRailFilter,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark || isSatellite ? 'rgba(148, 163, 184, 0.5)' : 'rgba(51, 65, 85, 0.45)',
        'line-width': 1.2,
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 13.8, 0, 14.0, 0.45],
      },
    },
    {
      id: 'base-railway-tunnel',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10.5,
      filter: isTunnelRailFilter,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark || isSatellite ? '#CBD5E1' : '#475569',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.8, 2.0, 14.5, 3.6],
        'line-dasharray': [3, 2.5],
        'line-opacity': 0.48,
      },
    },
    {
      id: 'base-railway-halo',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10.5,
      filter: isSurfaceRailFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark || isSatellite ? 'rgba(10, 16, 26, 0.92)' : 'rgba(255, 255, 255, 0.95)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 6.4, 14.5, 10.4],
      },
    },
    {
      id: 'base-railway-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10.5,
      filter: isSurfaceRailFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark || isSatellite ? '#F1F5F9' : '#1E293B',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 4.0, 14.5, 6.8],
      },
    },
    {
      id: 'base-railway-ties',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10.5,
      filter: isSurfaceRailFilter,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark || isSatellite ? '#0F172A' : '#FFFFFF',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 2.1, 14.5, 3.8],
        'line-dasharray': [2.0, 2.0],
      },
    },
    {
      id: 'base-railway-cog-spine',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10.5,
      filter: [
        'all',
        isSurfaceRailFilter,
        ['in', ['coalesce', ['get', 'subclass'], ''], ['literal', ['narrow_gauge', 'funicular']]],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark || isSatellite ? '#FB7185' : '#9F1239',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11.2, 0.9, 14.5, 1.5],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0, 11.2, 0.82],
      },
    },
    {
      id: 'base-railway-hit',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10.5,
      filter: isMainRailFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#000000',
        'line-width': 18,
        'line-opacity': 0.005,
      },
    },
    {
      id: 'base-osm-aerialway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 12.6,
      filter: ['==', ['get', 'class'], 'aerialway'],
      paint: {
        'line-color': palette.osmAerialway,
        'line-width': 1,
        'line-dasharray': [2, 2],
      },
    },
    {
      id: 'base-country-border',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['==', ['get', 'admin_level'], 2],
      paint: {
        'line-color': palette.borderLine,
        'line-width': 1.5,
        'line-dasharray': [4, 2.5],
      },
    },
  );

  // 6. Global OpenSkiMap Draped Vector Lines (kept contiguous in Block A for 1 single RTT stack)
  const usesStrExpr: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'uses'], ''];
  const isNonSkiUseFilter: maplibregl.FilterSpecification = [
    'all',
    ['!', ['in', 'downhill', usesStrExpr]],
    [
      'any',
      ['in', 'hike', usesStrExpr],
      ['in', 'sled', usesStrExpr],
      ['in', 'ice_skate', usesStrExpr],
      ['in', 'playground', usesStrExpr],
    ],
  ];
  const isSkiRunOperatingFilter: maplibregl.FilterSpecification = [
    'all',
    isOperatingFilter,
    ['!', isNonSkiUseFilter],
  ];
  const isNordicFilter: maplibregl.FilterSpecification = [
    'in',
    'nordic',
    usesStrExpr,
  ];
  const isSkitourFilter: maplibregl.FilterSpecification = [
    'in',
    'skitour',
    usesStrExpr,
  ];
  const isUngroomedFilter: maplibregl.FilterSpecification = [
    'all',
    ['!', isNordicFilter],
    ['!', isSkitourFilter],
    [
      'any',
      ['==', ['get', 'grooming'], 'backcountry'],
      ['==', ['get', 'difficulty'], 'freeride'],
    ],
  ];
  const isDownhillFilter: maplibregl.FilterSpecification = [
    'all',
    ['!', isNordicFilter],
    ['!', isSkitourFilter],
    ['!', isUngroomedFilter],
  ];

  const mountainPoiFilter: maplibregl.FilterSpecification = [
    'in',
    ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
    [
      'literal',
      [
        'alpine_hut',
        'wilderness_hut',
        'restaurant',
        'cafe',
        'biergarten',
        'shelter',
        'toilets',
        'viewpoint',
        'hospital',
        'doctors',
        'information',
      ],
    ],
  ];

  layers.push(
    {
      id: 'osm-runs-casing',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 10.5,
      filter: isSkiRunOperatingFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': runCasingColor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 4.2, 14.5, 7.0],
        'line-blur': 0.25,
        'line-opacity': 0.94,
      },
    },
    {
      id: 'osm-runs-downhill',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 10.5,
      filter: ['all', isSkiRunOperatingFilter, isDownhillFilter],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': runDifficultyColor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 2.5, 14.5, 4.2],
        'line-blur': 0.15,
        'line-opacity': 0.98,
      },
    },
    {
      id: 'osm-runs-ungroomed',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 10.5,
      filter: ['all', isSkiRunOperatingFilter, isUngroomedFilter],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': runDifficultyColor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 2.3, 14.5, 4.0],
        'line-dasharray': [2.2, 1.6],
        'line-blur': 0.15,
        'line-opacity': 0.96,
      },
    },
    {
      id: 'osm-runs-skitour',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 10.5,
      filter: ['all', isOperatingFilter, isSkitourFilter],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#C2850A',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 1.6, 14.5, 3.2],
        'line-dasharray': [3, 2],
        'line-opacity': 0.92,
      },
    },
    {
      id: 'osm-runs-nordic',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 10.5,
      filter: ['all', isOperatingFilter, isNordicFilter],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#0F766E',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10.5, 1.4, 14.5, 2.8],
        'line-dasharray': [1.6, 1.4],
        'line-opacity': 0.9,
      },
    },
    {
      id: 'osm-runs-hit',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 10.5,
      filter: isSkiRunOperatingFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#000000',
        'line-width': 16,
        'line-opacity': 0.005,
      },
    },
    {
      id: 'osm-lifts-casing',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'lifts',
      minzoom: 10.5,
      filter: isOperatingFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': effectiveDark ? 'rgba(12, 18, 28, 0.94)' : 'rgba(255, 255, 255, 0.96)',
        'line-width': [
          'case',
          isMajorAerialwayExpr,
          5.2,
          isSurfaceLiftExpr,
          3.4,
          4.2,
        ],
      },
    },
    {
      id: 'osm-lifts-line',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'lifts',
      minzoom: 10.5,
      filter: isOperatingFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': [
          'case',
          isMajorAerialwayExpr,
          effectiveDark || isSatellite ? '#E2E8F0' : '#273449',
          isSurfaceLiftExpr,
          effectiveDark || isSatellite ? '#94A3B8' : '#64748B',
          effectiveDark || isSatellite ? '#CBD5E1' : '#334155',
        ],
        'line-width': [
          'case',
          isMajorAerialwayExpr,
          2.6,
          isSurfaceLiftExpr,
          1.5,
          2.0,
        ],
      },
    },
    {
      id: 'osm-lifts-hit',
      type: 'line',
      source: 'openskimap',
      'source-layer': 'lifts',
      minzoom: 10.5,
      filter: isOperatingFilter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#000000',
        'line-width': 16,
        'line-opacity': 0.005,
      },
    },
  );

  // 7. Block B — Non-RTT 3D & Screen-Space Layers (fill-extrusion, circle, symbol ONLY)
  if (is3D && enable3DBuildings && !isSatellite) {
    layers.push({
      id: 'base-buildings-3d',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 14.4,
      paint: {
        'fill-extrusion-color': effectiveDark ? '#243246' : '#DCE4EE',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14.4, 0, 15.0, 0.82],
      },
    });
  }

  if (contourDem) {
    layers.push({
      id: 'topo-contours-label',
      type: 'symbol',
      source: 'contours-dem',
      'source-layer': 'contours',
      minzoom: is3D ? 13.6 : 12.6,
      filter: ['>', ['get', 'level'], 0],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 420,
        'text-pitch-alignment': is3D ? 'viewport' : 'auto',
        'text-font': ['Noto Sans Regular'],
        'text-size': 9.5,
        'text-field': [
          'concat',
          ['number-format', ['get', 'ele'], {}],
          isImperial ? ' ft' : ' m',
        ],
        'text-padding': 12,
      },
      paint: {
        'text-color': palette.contourText,
        'text-halo-color': palette.haloColor,
        'text-halo-width': 1.8,
        'text-halo-blur': 0.35,
      },
    });
  }

  layers.push(
    {
      id: 'base-place-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['town', 'village', 'hamlet']]],
      layout: {
        'symbol-sort-key': 30,
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['match', ['get', 'class'], 'town', 13, 'village', 12, 10.5],
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'text-padding': 10,
        'text-max-width': 8,
      },
      paint: {
        'text-color': palette.placeText,
        'text-halo-color': palette.haloColor,
        'text-halo-width': 2.3,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'base-osm-peaks',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 11.2,
      filter: ['has', 'name'],
      layout: {
        'symbol-sort-key': 35,
        'text-field': [
          'case',
          ['has', 'ele'],
          [
            'concat',
            '▲ ',
            ['coalesce', ['get', 'name:en'], ['get', 'name']],
            '\n',
            isImperial
              ? ['concat', ['to-string', ['round', ['*', ['get', 'ele'], 3.28084]]], ' ft']
              : ['concat', ['to-string', ['round', ['get', 'ele']]], ' m'],
          ],
          ['concat', '▲ ', ['coalesce', ['get', 'name:en'], ['get', 'name']]],
        ],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.2, 10.5, 14.5, 12.5],
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'text-line-height': 1.15,
        'text-padding': 14,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#F1F5F9' : '#1E293B',
        'text-halo-color': palette.haloColor,
        'text-halo-width': 2.4,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'osm-runs-arrows',
      type: 'symbol',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: is3D ? 13.0 : 12.0,
      filter: ['all', isSkiRunOperatingFilter, isDownhillFilter],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': is3D ? 190 : 150,
        'symbol-sort-key': 20,
        'text-field': '▸',
        'text-font': ['Noto Sans Bold'],
        'text-size': 14,
        'text-keep-upright': false,
        'text-rotation-alignment': 'map',
        'text-padding': 4,
      },
      paint: {
        'text-color': runDifficultyColor,
        'text-halo-color': palette.haloColor,
        'text-halo-width': 1.5,
      },
    },
    {
      id: 'osm-runs-labels',
      type: 'symbol',
      source: 'openskimap',
      'source-layer': 'runs',
      minzoom: 11.4,
      filter: ['all', isSkiRunOperatingFilter, ['any', ['has', 'name'], ['has', 'ref']]],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': is3D ? 320 : 260,
        'symbol-sort-key': 15,
        'text-field': [
          'case',
          ['all', ['has', 'ref'], ['has', 'name'], ['!=', ['get', 'ref'], ['get', 'name']]],
          ['concat', ['get', 'ref'], ' · ', ['get', 'name']],
          ['coalesce', ['get', 'name'], ['get', 'ref'], ''],
        ],
        'text-font': ['Noto Sans Bold'],
        'text-size': is3D
          ? ['interpolate', ['linear'], ['zoom'], 11.4, 11, 15, 13]
          : ['interpolate', ['linear'], ['zoom'], 11.4, 10, 15, 12.2],
        'text-pitch-alignment': is3D ? 'viewport' : 'auto',
        'text-rotation-alignment': is3D ? 'viewport' : 'auto',
        'text-max-angle': 35,
        'text-max-width': is3D ? 11 : 10,
        'text-padding': is3D ? 14 : 12,
      },
      paint: {
        'text-color': runLabelInkColor,
        'text-halo-color': effectiveDark || isSatellite ? 'rgba(10, 16, 26, 0.94)' : 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': is3D ? 2.8 : 2.6,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'osm-lifts-pylons',
      type: 'symbol',
      source: 'openskimap',
      'source-layer': 'lifts',
      minzoom: 13.2,
      filter: isOperatingFilter,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 130,
        'symbol-sort-key': 25,
        'text-field': '•',
        'text-font': ['Noto Sans Bold'],
        'text-size': 11,
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'text-allow-overlap': true,
        'text-ignore-placement': false,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#F8FAFC' : '#1E293B',
        'text-halo-color': palette.haloColor,
        'text-halo-width': 1.2,
      },
    },
    {
      id: 'osm-lifts-labels',
      type: 'symbol',
      source: 'openskimap',
      'source-layer': 'lifts',
      minzoom: 11.4,
      filter: ['all', isOperatingFilter, ['any', ['has', 'name_and_type'], ['has', 'name']]],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': is3D ? 320 : 280,
        'symbol-sort-key': 12,
        'text-field': ['coalesce', ['get', 'name_and_type'], ['get', 'name'], ''],
        'text-font': ['Noto Sans Bold'],
        'text-size': is3D
          ? ['interpolate', ['linear'], ['zoom'], 11.4, 10.5, 15, 12.2]
          : ['interpolate', ['linear'], ['zoom'], 11.4, 10, 15, 11.8],
        'text-pitch-alignment': is3D ? 'viewport' : 'auto',
        'text-rotation-alignment': is3D ? 'viewport' : 'auto',
        'text-max-angle': 30,
        'text-max-width': is3D ? 11 : 10,
        'text-padding': is3D ? 14 : 10,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#E2E8F0' : '#0F172A',
        'text-halo-color': effectiveDark || isSatellite ? 'rgba(10, 16, 26, 0.94)' : 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': is3D ? 2.6 : 2.2,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'base-railway-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 11.2,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['has', 'name']],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 300,
        'symbol-sort-key': 11,
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name'], ''],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.2, 10.5, 15, 12.5],
        'text-pitch-alignment': is3D ? 'viewport' : 'auto',
        'text-rotation-alignment': is3D ? 'viewport' : 'auto',
        'text-max-angle': 30,
        'text-padding': 10,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#FDA4AF' : '#881337',
        'text-halo-color': effectiveDark || isSatellite ? 'rgba(10, 16, 26, 0.94)' : 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 2.6,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'osm-rail-stations-circle',
      type: 'circle',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 11.2,
      filter: railStationPoiFilter,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11.2, 4.6, 14.5, 6.8],
        'circle-color': effectiveDark || isSatellite ? '#FB7185' : '#9F1239',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 2.2,
        'circle-opacity': 0.96,
      },
    },
    {
      id: 'osm-rail-stations-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 11.4,
      filter: ['all', railStationPoiFilter, ['has', 'name']],
      layout: {
        'symbol-sort-key': 10,
        'text-field': ['coalesce', ['get', 'name'], ['get', 'name:en']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.4, 10.5, 15, 12.8],
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 1.0,
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'text-padding': 6,
        'text-max-width': 10,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#FFE4E6' : '#881337',
        'text-halo-color': effectiveDark || isSatellite ? 'rgba(10, 16, 26, 0.94)' : 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 2.6,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'osm-mountain-pois-circle',
      type: 'circle',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 12.8,
      filter: mountainPoiFilter,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12.8, 3.8, 15.5, 5.4],
        'circle-color': [
          'match',
          ['coalesce', ['get', 'subclass'], ['get', 'class'], ''],
          ['alpine_hut', 'wilderness_hut', 'restaurant', 'cafe', 'biergarten'],
          '#1F7A4C',
          ['hospital', 'doctors', 'patrol'],
          '#B91C1C',
          'viewpoint',
          '#1D5FA8',
          ['toilets', 'shelter'],
          '#475569',
          '#475569',
        ],
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 1.6,
        'circle-opacity': 0.94,
      },
    },
    {
      id: 'osm-mountain-pois-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'poi',
      minzoom: 12.8,
      filter: ['all', mountainPoiFilter, ['has', 'name']],
      layout: {
        'symbol-sort-key': 30,
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12.8, 9.5, 15.5, 11],
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 0.7,
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'text-padding': 5,
        'text-max-width': 9,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#E2E8F0' : '#1E293B',
        'text-halo-color': palette.haloColor,
        'text-halo-width': 2.2,
        'text-halo-blur': 0.35,
      },
    },
    {
      id: 'osm-spots-avalanche',
      type: 'circle',
      source: 'openskimap',
      'source-layer': 'spots',
      minzoom: 11.5,
      filter: [
        'in',
        'avalanche_transceiver',
        ['to-string', ['coalesce', ['get', 'spot_type'], ['get', 'type'], '']],
      ],
      paint: {
        'circle-radius': 6.5,
        'circle-color': '#DC2626',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'osm-spots-halfpipe',
      type: 'circle',
      source: 'openskimap',
      'source-layer': 'spots',
      minzoom: 11.5,
      filter: ['==', ['coalesce', ['get', 'spot_type'], ['get', 'type']], 'halfpipe'],
      paint: {
        'circle-radius': 6,
        'circle-color': '#2563EB',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'osm-spots-park',
      type: 'circle',
      source: 'openskimap',
      'source-layer': 'spots',
      minzoom: 11.5,
      filter: [
        'in',
        ['to-string', ['coalesce', ['get', 'spot_type'], ['get', 'type'], '']],
        ['literal', ['park', 'terrain_park', 'slalom']],
      ],
      paint: {
        'circle-radius': 6.5,
        'circle-color': '#F59E0B',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'osm-spots-jump',
      type: 'circle',
      source: 'openskimap',
      'source-layer': 'spots',
      minzoom: 11.5,
      filter: [
        'in',
        ['to-string', ['coalesce', ['get', 'spot_type'], ['get', 'type'], '']],
        ['literal', ['jump', 'kicker']],
      ],
      paint: {
        'circle-radius': 6.5,
        'circle-color': '#EC4899',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'osm-skiareas-circle',
      type: 'circle',
      source: 'openskimap',
      'source-layer': 'skiareas',
      minzoom: 3,
      maxzoom: 12.2,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 4.2, 8, 6.2, 12, 8],
        'circle-color': '#1862B8',
        'circle-stroke-color': '#FFFFFF',
        'circle-stroke-width': 1.8,
        'circle-opacity': 0.92,
      },
    },
    {
      id: 'osm-skiareas-label',
      type: 'symbol',
      source: 'openskimap',
      'source-layer': 'skiareas',
      minzoom: 5.5,
      maxzoom: 12.2,
      filter: ['has', 'name'],
      layout: {
        'symbol-sort-key': 5,
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10.5, 11, 12.5],
        'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
        'text-radial-offset': 0.75,
        'text-pitch-alignment': 'viewport',
        'text-rotation-alignment': 'viewport',
        'text-padding': 6,
        'text-max-width': 10,
      },
      paint: {
        'text-color': effectiveDark || isSatellite ? '#F8FAFC' : '#0F172A',
        'text-halo-color': effectiveDark || isSatellite ? 'rgba(10, 16, 26, 0.94)' : 'rgba(255, 255, 255, 0.95)',
        'text-halo-width': 2.2,
        'text-halo-blur': 0.35,
      },
    },
  );

  const styleName = isSatellite
    ? 'AlpineSync 3D Satellite'
    : effectiveDark
      ? 'AlpineSync 3D Storm Night'
      : 'AlpineSync 3D Daylight Relief';

  return {
    version: 8,
    name: styleName,
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources,
    layers,
    sky: palette.sky,
    ...(is3D
      ? {
          terrain: {
            source: 'terrain-dem',
            exaggeration: 1.2,
          },
        }
      : {}),
  };
}
