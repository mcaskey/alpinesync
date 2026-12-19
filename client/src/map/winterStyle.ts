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
  forestZoneFill: string;
  forestZoneOutline: string;
  bandFills: string[];
  ridgeShadow: string;
  ridgeHighlight: string;
  contourMinor: string;
  contourMajor: string;
  glacierTint: string;
  glacierCrevasse: string;
}

const LIGHT_PALETTE: TerrainPalette = {
  snowBackground: '#EEF3F7',
  subalpineFill: '#E1ECE5',
  forestZoneFill: '#D4E4DA',
  forestZoneOutline: 'rgba(66, 108, 86, 0.16)',
  bandFills: ['#E6EEF6', '#ECF3FA', '#F2F7FC', '#F7FAFE', '#FBFDFF'],
  ridgeShadow: 'rgba(108, 138, 174, 0.20)',
  ridgeHighlight: 'rgba(255, 255, 255, 0.56)',
  contourMinor: 'rgba(84, 115, 150, 0.20)',
  contourMajor: 'rgba(56, 88, 124, 0.38)',
  glacierTint: 'rgba(186, 218, 252, 0.34)',
  glacierCrevasse: 'rgba(56, 112, 174, 0.36)',
};

const DARK_PALETTE: TerrainPalette = {
  snowBackground: '#0F1318',
  subalpineFill: '#101B22',
  forestZoneFill: '#122325',
  forestZoneOutline: 'rgba(94, 152, 126, 0.16)',
  bandFills: ['#111A28', '#152133', '#19293F', '#1E314C', '#243B5A'],
  ridgeShadow: 'rgba(4, 8, 16, 0.46)',
  ridgeHighlight: 'rgba(154, 192, 236, 0.14)',
  contourMinor: 'rgba(126, 166, 216, 0.16)',
  contourMajor: 'rgba(154, 198, 244, 0.32)',
  glacierTint: 'rgba(68, 148, 248, 0.15)',
  glacierCrevasse: 'rgba(130, 196, 255, 0.30)',
};

interface ElevationAnchor {
  lng: number;
  lat: number;
  elevationM: number;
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
      elevationM: peak.elevationM,
      weight: 1.0,
      radiusLng: spanLng * 0.44,
      radiusLat: spanLat * 0.44,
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
      elevationM: node.elevationM,
      weight: 0.74,
      radiusLng: spanLng * 0.31,
      radiusLat: spanLat * 0.31,
    });
  }

  if (anchors.length === 0) {
    anchors.push({
      lng: graph.summary.center[0],
      lat: graph.summary.center[1],
      elevationM: graph.summary.summitElevationM,
      weight: 1.0,
      radiusLng: spanLng * 0.45,
      radiusLat: spanLat * 0.45,
    });
  }

  return anchors;
}

function buildSubalpineForestZones(
  graph: ResortGraph,
  spanLng: number,
  spanLat: number,
): GeoJSON.Feature[] {
  const baseElev = graph.summary.baseElevationM;
  const summitElev = Math.max(baseElev + 400, graph.summary.summitElevationM);
  const treelineElev = baseElev + (summitElev - baseElev) * 0.46;

  const lowNodes = graph.nodes
    .filter(
      (n) =>
        n.elevationM <= treelineElev ||
        n.kind === 'village' ||
        n.kind === 'lift_base',
    )
    .sort((a, b) => a.elevationM - b.elevationM)
    .slice(0, 7);

  const features: GeoJSON.Feature[] = [];
  const vertices = 24;

  lowNodes.forEach((node, idx) => {
    // Offset two organic wooded valley flank stands around each lower sub-alpine node
    for (let lobe = 0; lobe < 2; lobe++) {
      const phase = idx * 1.7 + lobe * 2.35;
      const centerLng = node.lng + Math.cos(phase) * spanLng * 0.08;
      const centerLat = node.lat + Math.sin(phase) * spanLat * 0.07;
      const baseRx = spanLng * (lobe === 0 ? 0.19 : 0.14);
      const baseRy = spanLat * (lobe === 0 ? 0.16 : 0.12);

      const ring: [number, number][] = [];
      for (let i = 0; i <= vertices; i++) {
        const theta = (i / vertices) * Math.PI * 2;
        const canopyHarmonic =
          1 +
          0.18 * Math.sin(theta * 3 + phase) +
          0.11 * Math.cos(theta * 5 - idx * 0.9) +
          0.06 * Math.sin(theta * 8 + lobe * 1.4);
        ring.push([
          Number((centerLng + Math.cos(theta) * baseRx * canopyHarmonic).toFixed(6)),
          Number((centerLat + Math.sin(theta) * baseRy * canopyHarmonic).toFixed(6)),
        ]);
      }

      features.push({
        type: 'Feature',
        properties: {
          kind: 'forest',
          lobe,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      });
    }
  });

  return features;
}

/**
 * Generates deterministic, self-contained procedural alpine topography:
 * sub-alpine forest stands, elevation contour rings, shaded ridge aspects,
 * snowpack bands, and summit glacier crevasse contour lines derived directly
 * from the resort's peaks, bounds, and nodes.
 */
export function buildProceduralTerrainGeoJson(graph?: ResortGraph): {
  bands: GeoJSON.FeatureCollection;
  contours: GeoJSON.FeatureCollection;
  ridges: GeoJSON.FeatureCollection;
  forests: GeoJSON.FeatureCollection;
  crevasses: GeoJSON.FeatureCollection;
} {
  if (!graph) {
    return {
      bands: { type: 'FeatureCollection', features: [] },
      contours: { type: 'FeatureCollection', features: [] },
      ridges: { type: 'FeatureCollection', features: [] },
      forests: { type: 'FeatureCollection', features: [] },
      crevasses: { type: 'FeatureCollection', features: [] },
    };
  }

  const anchors = buildElevationAnchors(graph);
  const [minLng, minLat, maxLng, maxLat] = graph.summary.bounds;
  const spanLng = Math.max(0.02, maxLng - minLng);
  const spanLat = Math.max(0.02, maxLat - minLat);

  const bandFeatures: GeoJSON.Feature[] = [];
  const contourFeatures: GeoJSON.Feature[] = [];
  const ridgeFeatures: GeoJSON.Feature[] = [];
  const crevasseFeatures: GeoJSON.Feature[] = [];
  const forestFeatures = buildSubalpineForestZones(graph, spanLng, spanLat);

  // Outer sub-alpine snowfield polygon
  const padLng = spanLng * 0.9;
  const padLat = spanLat * 0.9;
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

  // Procedural elevation bands (5 tonal steps) & 9 crisp contour rings per mountain anchor
  const bandScales = [0.96, 0.78, 0.62, 0.46, 0.3];
  const contourScales = [1.04, 0.92, 0.8, 0.68, 0.57, 0.46, 0.36, 0.27, 0.18];
  const segments = 36;

  const buildModulatedRing = (
    anchor: ElevationAnchor,
    anchorIdx: number,
    scale: number,
    harmonicSeed: number,
  ) => {
    const ring: [number, number][] = [];
    const shadowHalf: [number, number][] = [];
    const sunHalf: [number, number][] = [];

    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const ridgeHarmonic =
        1 +
        0.14 * Math.sin(theta * 3 + anchorIdx * 1.3) +
        0.08 * Math.cos(theta * 5 - harmonicSeed * 0.7) +
        0.05 * Math.sin(theta * 7 + anchorIdx);

      const rx = anchor.radiusLng * scale * ridgeHarmonic;
      const ry = anchor.radiusLat * scale * ridgeHarmonic;
      const pt: [number, number] = [
        Number((anchor.lng + Math.cos(theta) * rx).toFixed(6)),
        Number((anchor.lat + Math.sin(theta) * ry).toFixed(6)),
      ];
      ring.push(pt);

      if (theta >= Math.PI * 0.25 && theta <= Math.PI * 1.25) {
        sunHalf.push(pt);
      }
      if (theta >= Math.PI * 1.25 || theta <= Math.PI * 0.25) {
        shadowHalf.push(pt);
      }
    }

    return { ring, shadowHalf, sunHalf };
  };

  anchors.slice(0, 6).forEach((anchor, anchorIdx) => {
    // Sub-alpine lower forest skirt ring around outer flank of each mountain anchor
    const outerSkirt = buildModulatedRing(anchor, anchorIdx, 1.08, 0);
    forestFeatures.push({
      type: 'Feature',
      properties: { kind: 'forest-skirt', anchorIdx },
      geometry: {
        type: 'Polygon',
        coordinates: [outerSkirt.ring],
      },
    });

    // Elevation bands & directional sun/shadow ridge aspects
    bandScales.forEach((scale, levelIdx) => {
      const { ring, shadowHalf, sunHalf } = buildModulatedRing(anchor, anchorIdx, scale, levelIdx);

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

    // Crisp major (every 3rd interval) & minor topographic contour rings
    contourScales.forEach((scale, contourIdx) => {
      const { ring } = buildModulatedRing(anchor, anchorIdx, scale, contourIdx * 0.6);
      contourFeatures.push({
        type: 'Feature',
        properties: {
          major: contourIdx % 3 === 0,
          level: contourIdx,
        },
        geometry: {
          type: 'LineString',
          coordinates: ring,
        },
      });
    });

    // Glacier ice crevasse contour arcs & serac fracture lines on highest summit bands
    if (anchorIdx < 4) {
      const crevasseBands = [0.14, 0.21, 0.28, 0.35];
      crevasseBands.forEach((cScale, cIdx) => {
        const startAngle = (anchorIdx * 0.85 + cIdx * 0.42) % (Math.PI * 2);
        const arcSpan = Math.PI * (0.58 + (cIdx % 2) * 0.18);
        const arcSteps = 12;
        const crevasseArc: [number, number][] = [];

        for (let s = 0; s <= arcSteps; s++) {
          const theta = startAngle + (s / arcSteps) * arcSpan;
          const fractureJitter =
            1 +
            0.09 * Math.sin(theta * 6 + anchorIdx * 1.5) +
            0.04 * Math.cos(s * 2.1 + cIdx);
          const rx = anchor.radiusLng * cScale * fractureJitter;
          const ry = anchor.radiusLat * cScale * fractureJitter;
          crevasseArc.push([
            Number((anchor.lng + Math.cos(theta) * rx).toFixed(6)),
            Number((anchor.lat + Math.sin(theta) * ry).toFixed(6)),
          ]);
        }

        crevasseFeatures.push({
          type: 'Feature',
          properties: {
            band: cIdx,
            tier: cIdx % 2 === 0 ? 'primary' : 'secondary',
          },
          geometry: {
            type: 'LineString',
            coordinates: crevasseArc,
          },
        });
      });
    }
  });

  return {
    bands: { type: 'FeatureCollection', features: bandFeatures },
    contours: { type: 'FeatureCollection', features: contourFeatures },
    ridges: { type: 'FeatureCollection', features: ridgeFeatures },
    forests: { type: 'FeatureCollection', features: forestFeatures },
    crevasses: { type: 'FeatureCollection', features: crevasseFeatures },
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
    'procedural-forests': {
      type: 'geojson',
      data: terrain.forests,
    },
    'procedural-ridges': {
      type: 'geojson',
      data: terrain.ridges,
    },
    'procedural-contours': {
      type: 'geojson',
      data: terrain.contours,
    },
    'procedural-crevasses': {
      type: 'geojson',
      data: terrain.crevasses,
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
        'fill-opacity': 0.52,
      },
    },
    {
      id: 'terrain-forest-skirt',
      type: 'fill',
      source: 'procedural-forests',
      filter: ['==', ['get', 'kind'], 'forest-skirt'],
      paint: {
        'fill-color': palette.forestZoneFill,
        'fill-opacity': 0.44,
      },
    },
    {
      id: 'terrain-band-0',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 0],
      paint: { 'fill-color': palette.bandFills[0], 'fill-opacity': 0.86 },
    },
    {
      id: 'terrain-forest-zones',
      type: 'fill',
      source: 'procedural-forests',
      filter: ['==', ['get', 'kind'], 'forest'],
      paint: {
        'fill-color': palette.forestZoneFill,
        'fill-opacity': 0.52,
      },
    },
    {
      id: 'terrain-forest-outline',
      type: 'line',
      source: 'procedural-forests',
      filter: ['==', ['get', 'kind'], 'forest'],
      paint: {
        'line-color': palette.forestZoneOutline,
        'line-width': 1,
        'line-dasharray': [3, 2],
      },
    },
    {
      id: 'terrain-band-1',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 1],
      paint: { 'fill-color': palette.bandFills[1], 'fill-opacity': 0.86 },
    },
    {
      id: 'terrain-band-2',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 2],
      paint: { 'fill-color': palette.bandFills[2], 'fill-opacity': 0.88 },
    },
    {
      id: 'terrain-band-3',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 3],
      paint: { 'fill-color': palette.bandFills[3], 'fill-opacity': 0.92 },
    },
    {
      id: 'terrain-band-4',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'band'], 4],
      paint: { 'fill-color': palette.bandFills[4], 'fill-opacity': 0.96 },
    },
    {
      id: 'terrain-glacier-tint',
      type: 'fill',
      source: 'procedural-bands',
      filter: ['==', ['get', 'kind'], 'glacier'],
      paint: {
        'fill-color': palette.glacierTint,
        'fill-opacity': 0.58,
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
        'fill-opacity': 0.56,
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
        'line-width': 0.95,
      },
    },
    {
      id: 'terrain-contour-major',
      type: 'line',
      source: 'procedural-contours',
      filter: ['==', ['get', 'major'], true],
      paint: {
        'line-color': palette.contourMajor,
        'line-width': 1.45,
      },
    },
    {
      id: 'terrain-glacier-crevasses',
      type: 'line',
      source: 'procedural-crevasses',
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': palette.glacierCrevasse,
        'line-width': ['case', ['==', ['get', 'tier'], 'primary'], 1.3, 0.95],
        'line-dasharray': [2.4, 1.8],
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
