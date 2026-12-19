import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '../src/index.js';
import { buildGpxXml } from '../../../client/src/lib/gpxExport.js';
import { computeWindHoldRisk, describeWmoCode } from '../../../client/src/lib/openMeteoService.js';
import {
  findNearestWorldDestination,
  WORLD_SKI_DESTINATIONS,
} from '../../../client/src/lib/openSkiMapService.js';
import {
  buildLiveOsmGraph,
  findLiveOsmIntercept,
  findLiveOsmRoute,
  type OsmGeoJsonFeature,
} from '../../../client/src/map/liveOsmRouter.js';

describe('Global Services, GPX Export & Live OSM Router', () => {
  it('covers 6 continents in WORLD_SKI_DESTINATIONS and finds nearest destination', () => {
    const continents = new Set(WORLD_SKI_DESTINATIONS.map((d) => d.continent));
    expect(continents.size).toBe(6);
    expect(WORLD_SKI_DESTINATIONS.length).toBeGreaterThanOrEqual(24);

    const nearNiseko = findNearestWorldDestination(42.85, 140.66);
    expect(nearNiseko.destination.id).toBe('niseko-united');
    expect(nearNiseko.distanceKm).toBeLessThan(5);
  });

  it('generates valid GPX 1.1 XML with escaped names and trackpoints', () => {
    const track: TrackPoint[] = [
      {
        lng: 7.7491,
        lat: 46.0207,
        elevationM: 2500.4,
        speedKmh: 38,
        bearingDeg: 180,
        state: 'descending',
        timestampMs: Date.UTC(2026, 1, 10, 9, 30, 0),
      },
      {
        lng: 7.7512,
        lat: 46.0185,
        elevationM: 2350.2,
        speedKmh: 44,
        bearingDeg: 175,
        state: 'descending',
        timestampMs: Date.UTC(2026, 1, 10, 9, 31, 0),
      },
    ];
    const xml = buildGpxXml('Sunnegga & Findlerhof <Run>', track);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<gpx version="1.1" creator="AlpineSync"');
    expect(xml).toContain('Sunnegga &amp; Findlerhof &lt;Run&gt;');
    expect(xml).toContain('<trkpt lat="46.020700" lon="7.749100"><ele>2500.4</ele><time>2026-02-10T09:30:00.000Z</time></trkpt>');
  });

  it('computes WMO descriptions and wind-hold risk thresholds', () => {
    expect(describeWmoCode(73)).toBe('Moderate Snow');
    expect(computeWindHoldRisk(15, 25)).toBe('low');
    expect(computeWindHoldRisk(35, 50)).toBe('moderate');
    expect(computeWindHoldRisk(55, 75)).toBe('high');
  });

  it('builds directed OSM topology graph, routes around closures/difficulty, and computes intercept', () => {
    // Base: [7.7000, 46.0000] @ 1600m
    // Summit: [7.7100, 46.0100] @ 2600m
    // Mid: [7.7050, 46.0050] @ 2100m
    const elevFn = (lng: number, lat: number): number => {
      if (lat > 46.008) return 2600;
      if (lat > 46.003) return 2100;
      return 1600;
    };

    const lifts: OsmGeoJsonFeature[] = [
      {
        id: 'lift-gondola',
        properties: { name: 'Summit Gondola', aerialway: 'gondola' },
        geometry: {
          type: 'LineString',
          // Intentionally reversed (summit to base) to test elevation orientation
          coordinates: [
            [7.7100, 46.0100],
            [7.7000, 46.0000],
          ],
        },
      },
      {
        id: 'lift-tbar',
        properties: { name: 'Glacier T-Bar', aerialway: 't-bar' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [7.7050, 46.0050],
            [7.7100, 46.0100],
          ],
        },
      },
    ];

    const runs: OsmGeoJsonFeature[] = [
      {
        id: 'run-blue-1',
        properties: { name: 'Panorama Blue', 'piste:difficulty': 'easy', ref: '1' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [7.7101, 46.0101], // within 48m of summit
            [7.7051, 46.0051], // within 48m of mid
          ],
        },
      },
      {
        id: 'run-black-9',
        properties: { name: 'Steep Chute', 'piste:difficulty': 'advanced', ref: '9' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [7.7050, 46.0050],
            [7.7000, 46.0000],
          ],
        },
      },
      {
        id: 'run-blue-2',
        properties: { name: 'Valley Cruiser', 'piste:difficulty': 'easy', ref: '2' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [7.7050, 46.0050],
            [7.7020, 46.0020],
            [7.7000, 46.0000],
          ],
        },
      },
    ];

    const graph = buildLiveOsmGraph(runs, lifts, { sampleElevationM: elevFn });
    expect(graph.nodes.length).toBe(3);

    // Route from base to mid with avoidBlack should take Summit Gondola -> Panorama Blue
    const route = findLiveOsmRoute(graph, {
      fromLngLat: [7.7000, 46.0000],
      toLngLat: [7.7050, 46.0050],
      maxDifficulty: 'blue',
      avoidDragLifts: true,
    });
    expect(route.found).toBe(true);
    expect(route.steps.some((s) => s.name === 'Summit Gondola')).toBe(true);
    expect(route.steps.some((s) => s.name === 'Panorama Blue')).toBe(true);
    expect(route.coordinates.length).toBeGreaterThanOrEqual(3);

    // Route from mid to base avoiding black should take Valley Cruiser, not Steep Chute
    const descent = findLiveOsmRoute(graph, {
      fromLngLat: [7.7050, 46.0050],
      toLngLat: [7.7000, 46.0000],
      avoidBlack: true,
    });
    expect(descent.found).toBe(true);
    expect(descent.steps.every((s) => s.name !== 'Steep Chute')).toBe(true);
    expect(descent.steps.some((s) => s.name === 'Valley Cruiser')).toBe(true);

    // Closing Valley Cruiser with avoidBlack reroutes via Glacier T-Bar -> Summit Gondola (2-way)
    const rerouted = findLiveOsmRoute(graph, {
      fromLngLat: [7.7050, 46.0050],
      toLngLat: [7.7000, 46.0000],
      avoidBlack: true,
      closedFeatureIds: ['run-blue-2'],
    });
    expect(rerouted.found).toBe(true);
    expect(rerouted.reroutedAroundClosed).toContain('Valley Cruiser');

    // Also avoiding drag lifts blocks the detour completely
    const blocked = findLiveOsmRoute(graph, {
      fromLngLat: [7.7050, 46.0050],
      toLngLat: [7.7000, 46.0000],
      avoidBlack: true,
      avoidDragLifts: true,
      closedFeatureIds: ['run-blue-2'],
    });
    expect(blocked.found).toBe(false);

    // Intercept friend descending from summit toward mid
    const intercept = findLiveOsmIntercept(graph, {
      selfLngLat: [7.7000, 46.0000],
      friendLngLat: [7.7100, 46.0100],
      friendBearingDeg: 215,
      friendSpeedKmh: 38,
      preferences: { maxDifficulty: 'blue' },
    });
    expect(intercept.found).toBe(true);
    expect(intercept.route.found).toBe(true);
  });
});
