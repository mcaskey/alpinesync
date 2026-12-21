import { describe, expect, it } from 'vitest';
import { buildWinterStyle, type BasemapMode } from '../src/map/winterStyle';
import { buildLiveOsmGraph, findLiveOsmRoute, type OsmGeoJsonFeature } from '../src/map/liveOsmRouter';

const COG_RAIL_LAYER_IDS = [
  'base-railway-halo',
  'base-railway-casing',
  'base-railway-ties',
  'base-railway-cog-spine',
  'base-railway-tunnel',
  'base-railway-labels',
  'base-railway-hit',
  'osm-rail-stations-circle',
  'osm-rail-stations-label',
] as const;

describe('Cog Rail Cartography, 3D Legibility & Bidirectional Cog Rail Routing (v2.2.0)', () => {
  it('renders complete Swiss-topo cog rail & station layers across all basemaps in 2D and 3D', () => {
    const modes: BasemapMode[] = ['topo', 'satellite', 'night'];
    for (const basemapMode of modes) {
      for (const is3D of [true, false]) {
        const style = buildWinterStyle({
          theme: basemapMode === 'night' ? 'dark' : 'light',
          basemapMode,
          is3D,
          unitSystem: 'metric',
          offlineMode: false,
          showOnlineTerrain: true,
        });
        const layerMap = new Map(style.layers.map((l) => [l.id, l]));
        for (const id of COG_RAIL_LAYER_IDS) {
          expect(layerMap.has(id), `Missing ${id} in ${basemapMode} is3D=${is3D}`).toBe(true);
        }

        // Ties must use butt cap so dashes remain crisp
        const ties = layerMap.get('base-railway-ties') as { layout?: Record<string, unknown> };
        expect(ties?.layout?.['line-cap']).toBe('butt');

        // Aerial lifts should use crisp solid cable lines without harsh zebra dasharray
        const liftsLine = layerMap.get('osm-lifts-line') as { paint?: Record<string, unknown> };
        expect(liftsLine?.paint?.['line-dasharray']).toBeUndefined();
      }
    }
  });

  it('enforces 3D terrain exaggeration <= 1.25 and viewport-aligned billboarded labels with >= 2.2px halo', () => {
    const style = buildWinterStyle({
      theme: 'light',
      basemapMode: 'topo',
      is3D: true,
      unitSystem: 'metric',
      offlineMode: false,
      showOnlineTerrain: true,
    });

    expect((style as { terrain?: { exaggeration?: number } }).terrain?.exaggeration).toBeLessThanOrEqual(1.25);

    const layerMap = new Map(style.layers.map((l) => [l.id, l]));
    for (const labelId of [
      'osm-runs-labels',
      'osm-lifts-labels',
      'base-railway-labels',
      'osm-rail-stations-label',
      'base-osm-peaks',
    ]) {
      const layer = layerMap.get(labelId) as {
        layout?: Record<string, unknown>;
        paint?: Record<string, unknown>;
      };
      expect(layer, `Missing ${labelId}`).toBeDefined();
      expect(layer.layout?.['text-pitch-alignment']).toBe('viewport');
      expect(layer.layout?.['text-rotation-alignment']).toBe('viewport');
      expect(Number(layer.paint?.['text-halo-width'] ?? 0)).toBeGreaterThanOrEqual(2.2);
    }
  });

  it('routes both uphill and downhill along a narrow_gauge cog rail feature', () => {
    const cogRailFeature: OsmGeoJsonFeature = {
      id: 'ggb-1',
      properties: {
        class: 'rail',
        subclass: 'narrow_gauge',
        name: 'Gornergratbahn',
        oneway: 'no',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [7.749, 46.024], // Zermatt GGB (~1605m)
          [7.768, 45.998], // Riffelalp (~2210m)
          [7.784, 45.983], // Gornergrat (~3089m)
        ],
      },
    };

    const graph = buildLiveOsmGraph([], [cogRailFeature], {
      sampleElevationM: (_lng, lat) => (lat > 46.01 ? 1605 : 3089),
    });

    const cogEdges = graph.edges.filter((e) => e.liftType === 'cog_rail');
    expect(cogEdges.length).toBe(2); // Bidirectional uphill + downhill

    const uphill = findLiveOsmRoute(graph, {
      fromLngLat: [7.749, 46.024],
      toLngLat: [7.784, 45.983],
    });
    expect(uphill.found).toBe(true);
    expect(uphill.steps[0]?.liftType).toBe('cog_rail');

    const downhill = findLiveOsmRoute(graph, {
      fromLngLat: [7.784, 45.983],
      toLngLat: [7.749, 46.024],
    });
    expect(downhill.found).toBe(true);
    expect(downhill.steps[0]?.liftType).toBe('cog_rail');
  });
});
