import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '@alpinesync/core';
import { buildGpxXml, buildRouteGpxXml, parseGpxXml } from '../src/lib/gpxExport';
import { computeGoggleLensAdvice } from '../src/lib/openMeteoService';
import {
  buildLiveOsmGraph,
  findLiveOsmRoute,
  type OsmGeoJsonFeature,
} from '../src/map/liveOsmRouter';
import { computeSolarPosition } from '../src/map/solarPosition';

describe('v6 features', () => {
  describe('computeSolarPosition', () => {
    it('places midday sun in the southern sky in the Northern Hemisphere and northern sky in the Southern Hemisphere', () => {
      const marchEquinox = new Date(Date.UTC(2026, 2, 20, 12, 0, 0));
      const zermatt = computeSolarPosition(46.02, 7.75, 12, marchEquinox);
      const queenstown = computeSolarPosition(-45.03, 168.66, 12, marchEquinox);

      expect(zermatt.isDaylight).toBe(true);
      expect(zermatt.azimuthDeg).toBeGreaterThan(120);
      expect(zermatt.azimuthDeg).toBeLessThan(240);

      expect(queenstown.isDaylight).toBe(true);
      expect(queenstown.azimuthDeg < 60 || queenstown.azimuthDeg > 300).toBe(true);
    });
  });

  describe('GPX export and import', () => {
    it('round-trips TrackPoint arrays via buildGpxXml and parseGpxXml and builds route GPX', () => {
      const sampleTrack: TrackPoint[] = [
        {
          lng: 7.75,
          lat: 46.02,
          elevationM: 2800,
          speedKmh: 0,
          bearingDeg: 180,
          state: 'stationary',
          timestampMs: 1_700_000_000_000,
        },
        {
          lng: 7.755,
          lat: 46.01,
          elevationM: 2450,
          speedKmh: 42,
          bearingDeg: 165,
          state: 'descending',
          timestampMs: 1_700_000_120_000,
        },
      ];

      const xml = buildGpxXml('Gornergrat Run & Co', sampleTrack);
      expect(xml).toContain('<gpx version="1.1"');
      expect(xml).toContain('Gornergrat Run &amp; Co');

      const parsed = parseGpxXml(xml);
      expect(parsed.name).toBe('Gornergrat Run & Co');
      expect(parsed.track).toHaveLength(2);
      expect(parsed.verticalDropM).toBe(350);
      expect(parsed.distanceM).toBeGreaterThan(1000);

      const routeXml = buildRouteGpxXml(
        'Powder Express',
        [
          [7.75, 46.02],
          [7.76, 46.01],
        ],
        [2800, 2400],
      );
      expect(routeXml).toContain('<name>Powder Express</name>');
      expect(routeXml).toContain('<ele>2800.0</ele>');
      expect(routeXml).toContain('<ele>2400.0</ele>');
    });
  });

  describe('computeGoggleLensAdvice', () => {
    it('recommends storm optics for snow/heavy cloud, amber for mixed sky, and dark mirror for bluebird UV', () => {
      const storm = computeGoggleLensAdvice(90, 2.5, 2);
      expect(storm.lens).toBe('Clear / Hi-Yellow');
      expect(storm.vltRange).toBe('60-85% VLT');

      const mixed = computeGoggleLensAdvice(50, 0, 4);
      expect(mixed.lens).toBe('Rose / Amber');
      expect(mixed.vltRange).toBe('25-45% VLT');

      const bluebird = computeGoggleLensAdvice(10, 0, 8);
      expect(bluebird.lens).toBe('Dark Mirror / Polarized');
      expect(bluebird.vltRange).toBe('8-18% VLT');
    });
  });

  describe('buildLiveOsmGraph lift filtering', () => {
    it('excludes disused and abandoned lifts while keeping active lifts', () => {
      const lifts: OsmGeoJsonFeature[] = [
        {
          id: 'lift-active',
          properties: { name: 'Active Gondola', aerialway: 'gondola' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [7.74, 46.02],
              [7.75, 46.03],
            ],
          },
        },
        {
          id: 'lift-disused',
          properties: { name: 'Old Chair', aerialway: 'chair_lift', status: 'disused' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [7.74, 46.02],
              [7.745, 46.025],
            ],
          },
        },
        {
          id: 'lift-abandoned',
          properties: { name: 'Abandoned Tow', aerialway: 'drag_lift', status: 'abandoned' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [7.74, 46.02],
              [7.748, 46.022],
            ],
          },
        },
      ];

      const graph = buildLiveOsmGraph([], lifts, {
        sampleElevationM: (_lng, lat) => (lat > 46.025 ? 2500 : 2000),
      });
      const edgeNames = Array.from(new Set(graph.edges.map((e) => e.name)));
      expect(edgeNames).toEqual(['Active Gondola']);
    });
  });

  describe('findLiveOsmRoute RoutePreset', () => {
    it('chooses groomed blue route for cruiser preset and steeper black route for steepest preset', () => {
      const runs: OsmGeoJsonFeature[] = [
        {
          id: 'run-cruiser',
          properties: {
            name: 'Silk Cruiser',
            'piste:difficulty': 'blue',
            'piste:grooming': 'classic',
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [7.75, 46.03],
              [7.758, 46.025],
              [7.76, 46.02],
            ],
          },
        },
        {
          id: 'run-steep',
          properties: {
            name: 'Couloir Direct',
            'piste:difficulty': 'black',
            'piste:grooming': 'backcountry',
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [7.75, 46.03],
              [7.754, 46.025],
              [7.76, 46.02],
            ],
          },
        },
      ];

      const graph = buildLiveOsmGraph(runs, [], {
        sampleElevationM: (_lng, lat) => (lat > 46.026 ? 2900 : lat > 46.022 ? 2600 : 2300),
      });

      const cruiser = findLiveOsmRoute(graph, {
        fromLngLat: [7.75, 46.03],
        toLngLat: [7.76, 46.02],
        preset: 'cruiser',
      });
      const steepest = findLiveOsmRoute(graph, {
        fromLngLat: [7.75, 46.03],
        toLngLat: [7.76, 46.02],
        preset: 'steepest',
      });
      const fastest = findLiveOsmRoute(graph, {
        fromLngLat: [7.75, 46.03],
        toLngLat: [7.76, 46.02],
        preset: 'fastest',
      });

      expect(cruiser?.steps[0]?.name).toBe('Silk Cruiser');
      expect(steepest?.steps[0]?.name).toBe('Couloir Direct');
      expect(fastest).not.toBeNull();
    });
  });
});
