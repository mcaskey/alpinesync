import type { ResortGraph } from '@alpinesync/core';
import type { LayerSpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';

export interface WinterStyleOptions {
  theme: 'light' | 'dark';
  graph?: ResortGraph;
  showOnlineTerrain?: boolean;
}

interface TerrainPalette {
  snowBackground: string;
  subalpineFill: string;
  bandFills: string[];
  ridgeShadow: string;
  ridgeHighlight: string;
  contourMinor: string;
  contourMajor: string;
  glacierTint: string;
}

const LIGHT_PALETTE: TerrainPalette = {
  snowBackground: '#EEF3F8',
  subalpineFill: '#E1EAE5',
  bandFills: ['#E6EEF6', '#ECF3FA', '#F2F7FC', '#F7FAFE', '#FBFDFF'],
  ridgeShadow: 'rgba(118, 145, 178, 0.18)',
  ridgeHighlight: 'rgba(255, 255, 255, 0.52)',
  contourMinor: 'rgba(92, 122, 156, 0.18)',
  contourMajor: 'rgba(71, 102, 138, 0.34)',
  glacierTint: 'rgba(191, 219, 254, 0.28)',
};

const DARK_PALETTE: TerrainPalette = {
  snowBackground: '#0B1220',
  subalpineFill: '#0F1B24',
  bandFills: ['#101A2C', '#142136', '#192942', '#1E314F', '#243A5C'],
  ridgeShadow: 'rgba(4, 8, 16, 0.44)',
  ridgeHighlight: 'rgba(148, 185, 232, 0.12)',
  contourMinor: 'rgba(125, 165, 215, 0.14)',
  contourMajor: 'rgba(148, 190, 240, 0.28)',
  glacierTint: 'rgba(56, 139, 253, 0.12)',
};

interface ElevationAnchor {
  lng: number;
  lat: number;
  weight: number;
  radiusLng: number;
  radiusLat: number;
}

function buildElevationAnchors(graph: ResortGraph): ElevationAnchor[] {
  const [minLng, minLat, maxLng, maxLat] = graph.summary.bounds;
  const spanLng = Math.max(0.02, maxLng - minLng);
  const spanLat = Math.max(0.02, maxLat - minLat);

  const anchors: ElevationAnchor[] = [];

  for (const peak of graph.peaks) {
    anchors.push({
      lng: peak.lng,
      lat: peak.lat,
      weight: 1.0,
      radiusLng: spanLng * 0.42,
      radiusLat: spanLat * 0.42,
    });
  }

  const highNodes = graph.nodes
    .filter((n) => n.kind === 'summit' || n.kind === 'lift_top')
    .sort((a, b) => b.elevationM - a.elevationM)
    .slice(0, 6);

  for (const node of highNodes) {
    anchors.push({
      lng: node.lng,
      lat: node.lat,
      weight: 0.72,
      radiusLng: spanLng * 0.3,
      radiusLat: spanLat * 0.3,
    });
  }

  if (anchors.length === 0) {
    anchors.push({
      lng: graph.summary.center[0],
      lat: graph.summary.center[1],
      weight: 1.0,
      radiusLng: spanLng * 0.45,
      radiusLat: spanLat * 0.45,
    });
  }

  return anchors;
}

/**
 * Generates deterministic, self-contained procedural alpine topography:
 * elevation contour rings, shaded ridge aspects, and snowpack bands
 * derived directly from the resort's peaks, bounds, and summit nodes.
 */
export function buildProceduralTerrainGeoJson(graph?: ResortGraph): {
  bands: GeoJSON.FeatureCollection;
  contours: GeoJSON.FeatureCollection;
  ridges: GeoJSON.FeatureCollection;
} {
  if (!graph) {
    return {
      bands: { type: 'FeatureCollection', features: [] },
      contours: { type: 'FeatureCollection', features: [] },
      ridges: { type: 'FeatureCollection', features: [] },
    };
  }

  const anchors = buildElevationAnchors(graph);
  const [minLng, minLat, maxLng, maxLat] = graph.summary.bounds;
  const spanLng = Math.max(0.02, maxLng - minLng);
  const spanLat = Math.max(0.02, maxLat - minLat);

  const bandFeatures: GeoJSON.Feature[] = [];
  const contourFeatures: GeoJSON.Feature[] = [];
  const ridgeFeatures: GeoJSON.Feature[] = [];

  // Outer sub-alpine snowfield polygon
  const padLng = spanLng * 0.85;
  const padLat = spanLat * 0.85;
  bandFeatures.push({
    type: 'Feature',
    properties: { band: -1, kind: 'subalpine' },
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [minLng - padLng, minLat - padLat],
        [maxLng + padLng, minLat - padLat],
        [maxLng + padLng, maxLat + padLat],
        [minLng - padLng, maxLat + padLat],
        [minLng - padLng, minLat - padLat],
      ]],
    },
  });

  // Procedural elevation bands & contour rings around primary mountain anchors
  const bandLevels = [0.95, 0.78, 0.62, 0.46, 0.3];
  const segments = 28;

  anchors.slice(0, 5).forEach((anchor, anchorIdx) => {
    bandLevels.forEach((scale, levelIdx) => {
      const ring: [number, number][] = [];
      const shadowHalf: [number, number][] = [];
      const sunHalf: [number, number][] = [];

      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;
        // Deterministic organic alpine ridge modulation
        const ridgeHarmonic =
          1 +
          0.14 * Math.sin(theta * 3 + anchorIdx * 1.3) +
          0.08 * Math.cos(theta * 5 - levelIdx * 0.7) +
          0.05 * Math.sin(theta * 7 + anchorIdx);

        const rx = anchor.radiusLng * scale * ridgeHarmonic;
        const ry = anchor.radiusLat * scale * ridgeHarmonic;
        const pt: [number, number] = [
          Number((anchor.lng + Math.cos(theta) * rx).toFixed(6)),
          Number((anchor.lat + Math.sin(theta) * ry).toFixed(6)),
        ];
        ring.push(pt);

        // Split into NW sunlit aspect vs SE shaded aspect
        if (theta >= Math.PI * 0.25 && theta <= Math.PI * 1.25) {
          sunHalf.push(pt);
        }
        if (theta >= Math.PI * 1.25 || theta <= Math.PI * 0.25) {
          shadowHalf.push(pt);
        }
      }

      bandFeatures.push({
        type: 'Feature',
        properties: {
          band: levelIdx,
          kind: levelIdx >= 3 ? 'glacier' : 'elevation',
        },
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      });

      contourFeatures.push({
        type: 'Feature',
        properties: {
          major: levelIdx % 2 === 0,
          level: levelIdx,
        },
        geometry: {
          type: 'LineString',
          coordinates: ring,
        },
      });

      if (levelIdx % 2 === 1 && shadowHalf.length >= 3) {
        const centerPt: [number, number] = [anchor.lng, anchor.lat];
        ridgeFeatures.push({
          type: 'Feature',
          properties: { aspect: 'shadow' },
          geometry: {
            type: 'Polygon',
            coordinates: [[centerPt, ...shadowHalf, centerPt]],
          },
        });
      }

      if (levelIdx % 2 === 0 && sunHalf.length >= 3) {
        const centerPt: [number, number] = [anchor.lng, anchor.lat];
        ridgeFeatures.push({
          type: 'Feature',
          properties: { aspect: 'sun' },
          geometry: {
            type: 'Polygon',
            coordinates: [[centerPt, ...sunHalf, centerPt]],
          },
        });
      }
    });

    // Add an extra fine intermediate contour ring
    const fineRing: [number, number][] = [];
    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const mod = 1 + 0.12 * Math.sin(theta * 4 + anchorIdx);
      fineRing.push([
        Number((anchor.lng + Math.cos(theta) * anchor.radiusLng * 0.18 * mod).toFixed(6)),
        Number((anchor.lat + Math.sin(theta) * anchor.radiusLat * 0.18 * mod).toFixed(6)),
      ]);
    }
    contourFeatures.push({
      type: 'Feature',
      properties: { major: true, level: 99 },
      geometry: {
        type: 'LineString',
        coordinates: fineRing,
      },
    });
  });

  return {
    bands: { type: 'FeatureCollection', features: bandFeatures },
    contours: { type: 'FeatureCollection', features: contourFeatures },
    ridges: { type: 'FeatureCollection', features: ridgeFeatures },
  };
}

/**
 * 100% self-contained offline-capable MapLibre GL JS v5 StyleSpecification.
 * Zero mandatory external tile, sprite, or glyph PBF URLs.
 */
export function buildWinterStyle({
  theme,
  graph,
  showOnlineTerrain = false,
}: WinterStyleOptions): StyleSpecification {
  const palette = theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
  const terrain = buildProceduralTerrainGeoJson(graph);

  const sources: Record<string, SourceSpecification> = {
    'procedural-bands': {
      type: 'geojson',
      data: terrain.bands,
    },
    'procedural-ridges': {
      type: 'geojson',
      data: terrain.ridges,
    },
    'procedural-contours': {
      type: 'geojson',
      data: terrain.contours,
    },
  };

  const layers: LayerSpecification[] = [
    {
      id: 'snowpack-background',
      type: 'background',
      paint: {
        'background-color': palette.snowBackground,
      },
    },
    {
      id: 'terrain-subalpine',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'kind'], 'subalpine'],
      paint: {
        'fill-color': palette.subalpineFill,
        'fill-opacity': 0.55,
      },
    },
    {
      id: 'terrain-band-0',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 0],
      paint: { 'fill-color': palette.bandFills[0], 'fill-opacity': 0.85 },
    },
    {
      id: 'terrain-band-1',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 1],
      paint: { 'fill-color': palette.bandFills[1], 'fill-opacity': 0.85 },
    },
    {
      id: 'terrain-band-2',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 2],
      paint: { 'fill-color': palette.bandFills[2], 'fill-opacity': 0.85 },
    },
    {
      id: 'terrain-band-3',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 3],
      paint: { 'fill-color': palette.bandFills[3], 'fill-opacity': 0.9 },
    },
    {
      id: 'terrain-band-4',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 4],
      paint: { 'fill-color': palette.bandFills[4], 'fill-opacity': 0.95 },
    },
    {
      id: 'terrain-glacier-tint',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'kind'], 'glacier'],
      paint: {
        'fill-color': palette.glacierTint,
        'fill-opacity': 0.55,
      },
    },
    {
      id: 'terrain-ridge-shadow',
      type: 'fill',
      source: 'procedural-ridges',
      filter: ['==', ['get', 'aspect'], 'shadow'],
      paint: {
        'fill-color': palette.ridgeShadow,
        'fill-opacity': 0.65,
      },
    },
    {
      id: 'terrain-ridge-sun',
      type: 'fill',
      source: 'procedural-ridges',
      filter: ['==', ['get', 'aspect'], 'sun'],
      paint: {
        'fill-color': palette.ridgeHighlight,
        'fill-opacity': 0.55,
      },
    },
  ];

  // Optional online open terrain hillshade (silent error handling in AlpineMapStage)
  if (showOnlineTerrain) {
    sources['online-terrain-dem'] = {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
    };

    layers.push({
      id: 'online-terrain-hillshade',
      type: 'hillshade',
      source: 'online-terrain-dem',
      paint: {
        'hillshade-exaggeration': theme === 'dark' ? 0.35 : 0.48,
        'hillshade-shadow-color': theme === 'dark' ? '#040914' : '#64748B',
        'hillshade-highlight-color': theme === 'dark' ? '#334155' : '#FFFFFF',
        'hillshade-accent-color': theme === 'dark' ? '#1E293B' : '#94A3B8',
      },
    });
  }

  layers.push(
    {
      id: 'terrain-contour-minor',
      type: 'line',
      source: 'procedural-contours',
      filter: ['==', ['get', 'major'], false],
      paint: {
        'line-color': palette.contourMinor,
        'line-width': 1,
      },
    },
    {
      id: 'terrain-contour-major',
      type: 'line',
      source: 'procedural-contours',
      filter: ['==', ['get', 'major'], true],
      paint: {
        'line-color': palette.contourMajor,
        'line-width': 1.35,
      },
    },
  );

  return {
    version: 8,
    name: theme === 'dark' ? 'AlpineSync Storm Night' : 'AlpineSync Daylight Snow-Glare',
    sources,
    layers,
  };
}
