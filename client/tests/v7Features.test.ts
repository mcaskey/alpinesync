import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '@alpinesync/core';
import {
  computeTrackFocusTarget,
  densifyReplayTrack,
  parseGpxXml,
} from '../src/lib/gpxExport';
import {
  buildOfflineMountainPack,
  createOfflineElevationSampler,
  deleteOfflineMountainPack,
  listOfflineMountainPacks,
  loadOfflineMountainPack,
  saveOfflineMountainPack,
  type AlpinePeakInfo,
} from '../src/lib/offlinePackService';
import {
  buildLiveOsmGraph,
  computeSlopeDeg,
  findLiveOsmRoute,
  findMultiStopOsmRoute,
  type OsmGeoJsonFeature,
} from '../src/map/liveOsmRouter';

function makeLiftFeature(
  id: string,
  name: string,
  coords: [number, number][],
  liftType = 'gondola',
): OsmGeoJsonFeature {
  return {
    type: 'Feature',
    id,
    geometry: { type: 'LineString', coordinates: coords },
    properties: { id, name, aerialway: liftType },
  };
}

function makeRunFeature(
  id: string,
  name: string,
  coords: [number, number][],
  difficulty = 'red',
): OsmGeoJsonFeature {
  return {
    type: 'Feature',
    id,
    geometry: { type: 'LineString', coordinates: coords },
    properties: { id, name, 'piste:difficulty': difficulty, 'piste:grooming': 'classic' },
  };
}

// Synthetic connected network:
// Base [7.750, 46.000] (1620m) --Lift A--> Mid [7.755, 46.005] (2200m)
// Mid [7.755, 46.005] (2200m) --Lift B--> Summit [7.760, 46.010] (2900m)
// Summit [7.760, 46.010] (2900m) --Run 1--> Mid [7.755, 46.005] (2200m)
// Mid [7.755, 46.005] (2200m) --Run 2--> Base [7.750, 46.000] (1620m)
const BASE: [number, number] = [7.75, 46.0];
const MID: [number, number] = [7.755, 46.005];
const SUMMIT: [number, number] = [7.76, 46.01];
const ISLAND: [number, number] = [7.82, 46.06];

const sampleElev = (lng: number, lat: number): number => {
  if (lat < 46.0025) return 1620;
  if (lat < 46.0075) return 2200;
  return 2900;
};

describe('v7 Features', () => {
  describe('liveOsmRouter step labels, nextHint, and slope', () => {
    it('omits generic Junction labels, populates nextHint, and computes valid maxSlopeDeg', () => {
      const lifts = [
        makeLiftFeature('lift-a', 'Matterhorn Express', [BASE, MID]),
        makeLiftFeature('lift-b', 'Glacier Ride', [MID, SUMMIT]),
      ];
      const runs = [
        makeRunFeature('run-1', 'Glacier Bowl', [SUMMIT, MID], 'red'),
        makeRunFeature('run-2', 'Valley Home', [MID, BASE], 'blue'),
      ];

      const graph = buildLiveOsmGraph(runs, lifts, { sampleElevationM: sampleElev });
      const route = findLiveOsmRoute(graph, {
        fromLngLat: SUMMIT,
        toLngLat: BASE,
        preset: 'fastest',
      });

      expect(route.found).toBe(true);
      expect(route.steps.length).toBeGreaterThanOrEqual(2);
      for (const step of route.steps) {
        expect(step.fromName).not.toContain('Junction');
        expect(step.toName).not.toContain('Junction');
      }
      expect(route.steps[0].nextHint).toBeTruthy();
      expect(route.maxSlopeDeg).toBeGreaterThan(0);
      expect(route.maxSlopeDeg).toBeLessThan(90);

      // Direct computeSlopeDeg sanity check
      expect(computeSlopeDeg(0, 100)).toBe(0);
      expect(computeSlopeDeg(100, 100)).toBe(45);
      expect(computeSlopeDeg(100, 0)).toBeGreaterThanOrEqual(0);
      expect(computeSlopeDeg(100, 0)).toBeLessThanOrEqual(55);
    });
  });

  describe('findMultiStopOsmRoute (3-waypoint A -> Via -> C)', () => {
    it('stitches 2 legs with continuous elevationProfile distances, step indices, and legBoundaries', () => {
      const lifts = [
        makeLiftFeature('lift-a', 'Base Gondola', [BASE, MID]),
        makeLiftFeature('lift-b', 'Summit Chair', [MID, SUMMIT]),
      ];
      const runs = [
        makeRunFeature('run-1', 'Upper Ridge', [SUMMIT, MID], 'red'),
        makeRunFeature('run-2', 'Lower Cruising', [MID, BASE], 'blue'),
      ];

      const graph = buildLiveOsmGraph(runs, lifts, { sampleElevationM: sampleElev });
      const multi = findMultiStopOsmRoute(graph, {
        waypoints: [BASE, SUMMIT, BASE],
        preset: 'fastest',
      });

      expect(multi.found).toBe(true);
      expect(multi.steps.length).toBeGreaterThanOrEqual(4);
      expect(multi.legBoundaries).toBeDefined();
      expect(multi.legBoundaries!.length).toBe(1);
      expect(multi.legBoundaries![0]).toBeGreaterThan(0);
      expect(multi.legBoundaries![0]).toBeLessThan(multi.steps.length);

      // Continuous monotonic elevationProfile distances and valid stepIndex bounds
      expect(multi.elevationProfile.length).toBeGreaterThan(0);
      for (let i = 1; i < multi.elevationProfile.length; i++) {
        expect(multi.elevationProfile[i].distanceM).toBeGreaterThanOrEqual(
          multi.elevationProfile[i - 1].distanceM,
        );
        expect(multi.elevationProfile[i].stepIndex).toBeGreaterThanOrEqual(0);
        expect(multi.elevationProfile[i].stepIndex).toBeLessThan(multi.steps.length);
      }
    });

    it('fails cleanly when any leg in a multi-stop route is unreachable', () => {
      const lifts = [makeLiftFeature('lift-a', 'Base Gondola', [BASE, MID])];
      const runs = [
        makeRunFeature('run-2', 'Lower Cruising', [MID, BASE], 'blue'),
        makeRunFeature('run-island', 'Isolated Run', [ISLAND, [7.825, 46.065]], 'black'),
      ];
      const graph = buildLiveOsmGraph(runs, lifts, { sampleElevationM: sampleElev });
      const res = findMultiStopOsmRoute(graph, {
        waypoints: [BASE, MID, ISLAND],
        preset: 'fastest',
      });
      expect(res.found).toBe(false);
      expect(res.steps).toHaveLength(0);
    });
  });

  describe('GPX Replay Densification & Focus Target', () => {
    it('interpolates a sparse 4-point GPX track into 120 smooth frames with monotonic timestamps and valid focus target', () => {
      const gpxXml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="AlpineSyncTest">
  <trk><name>Zermatt Test Descent</name><trkseg>
    <trkpt lat="46.0100" lon="7.7600"><ele>2900</ele><time>2026-02-01T10:00:00Z</time></trkpt>
    <trkpt lat="46.0070" lon="7.7570"><ele>2550</ele><time>2026-02-01T10:01:00Z</time></trkpt>
    <trkpt lat="46.0035" lon="7.7535"><ele>2100</ele><time>2026-02-01T10:02:00Z</time></trkpt>
    <trkpt lat="46.0000" lon="7.7500"><ele>1620</ele><time>2026-02-01T10:03:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

      const parsed = parseGpxXml(gpxXml);
      expect(parsed.track).toHaveLength(4);

      const dense: TrackPoint[] = densifyReplayTrack(parsed.track, 120);
      expect(dense).toHaveLength(120);
      expect(dense[0].lng).toBeCloseTo(7.76, 4);
      expect(dense[dense.length - 1].lng).toBeCloseTo(7.75, 4);

      for (let i = 1; i < dense.length; i++) {
        expect(dense[i].timestampMs).toBeGreaterThanOrEqual(dense[i - 1].timestampMs);
      }

      const focus = computeTrackFocusTarget(dense);
      expect(focus).not.toBeNull();
      expect(focus!.lng).toBeCloseTo(7.755, 3);
      expect(focus!.lat).toBeCloseTo(46.005, 3);
      expect(focus!.zoom).toBeGreaterThanOrEqual(11);
      expect(focus!.zoom).toBeLessThanOrEqual(16.5);
    });
  });

  describe('Offline Mountain Pack Service & Offline A* Routing', () => {
    it('builds, saves, lists, loads, samples elevation, routes offline, and deletes packs', async () => {
      const lifts = [
        makeLiftFeature('off-lift-1', 'Offline Gondola', [BASE, MID]),
        makeLiftFeature('off-lift-2', 'Offline Summit', [MID, SUMMIT]),
      ];
      const runs = [
        makeRunFeature('off-run-1', 'Offline Glacier', [SUMMIT, MID], 'red'),
        makeRunFeature('off-run-2', 'Offline Valley', [MID, BASE], 'blue'),
      ];
      const peaks: AlpinePeakInfo[] = [
        {
          id: 'peak-klein-matterhorn',
          name: 'Klein Matterhorn',
          elevationM: 3883,
          lng: SUMMIT[0],
          lat: SUMMIT[1],
          distanceKm: 1.5,
          bearingDeg: 45,
          cardinal: 'NE',
        },
      ];

      const pack = buildOfflineMountainPack({
        id: 'test-zermatt-v7',
        name: 'Zermatt Test Pack',
        region: 'Valais',
        country: 'Switzerland',
        countryCode: 'CH',
        center: MID,
        baseElevationM: 1620,
        summitElevationM: 2900,
        timezone: 'Europe/Zurich',
        runFeatures: runs as unknown as GeoJSON.Feature[],
        liftFeatures: lifts as unknown as GeoJSON.Feature[],
        peaks,
        weather: null,
        sampleElevationM: sampleElev,
      });

      expect(pack.runsCount).toBe(2);
      expect(pack.liftsCount).toBe(2);
      expect(pack.peaksCount).toBe(1);
      expect(pack.sizeBytes).toBeGreaterThan(0);

      await saveOfflineMountainPack(pack);
      const list = await listOfflineMountainPacks();
      expect(list.some((m) => m.id === 'test-zermatt-v7')).toBe(true);

      const loaded = await loadOfflineMountainPack('test-zermatt-v7');
      expect(loaded).not.toBeNull();
      expect(loaded!.name).toBe('Zermatt Test Pack');

      const offlineSampler = createOfflineElevationSampler(loaded!);
      expect(offlineSampler(BASE[0], BASE[1])).toBe(1620);
      expect(offlineSampler(SUMMIT[0], SUMMIT[1])).toBe(2900);

      const offlineGraph = buildLiveOsmGraph(
        loaded!.runFeatures as unknown as OsmGeoJsonFeature[],
        loaded!.liftFeatures as unknown as OsmGeoJsonFeature[],
        { sampleElevationM: offlineSampler },
      );
      const offlineRoute = findLiveOsmRoute(offlineGraph, {
        fromLngLat: BASE,
        toLngLat: SUMMIT,
        preset: 'fastest',
      });
      expect(offlineRoute.found).toBe(true);
      expect(offlineRoute.steps.length).toBeGreaterThanOrEqual(2);

      await deleteOfflineMountainPack('test-zermatt-v7');
      const afterDelete = await loadOfflineMountainPack('test-zermatt-v7');
      expect(afterDelete).toBeNull();
    });
  });
});
