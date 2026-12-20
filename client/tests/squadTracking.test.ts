import { describe, expect, it } from 'vitest';
import type { GroupMember } from '@alpinesync/core';
import { buildLiveOsmGraph, type OsmGeoJsonFeature } from '../src/map/liveOsmRouter';
import {
  buildSquadHeatmapGeoJson,
  buildSquadRoutesGeoJson,
  buildSquadTrackLinesGeoJson,
  buildUserAccuracyCircleGeoJson,
  computeSquadMemberRoutes,
} from '../src/map/squadRoutesEngine';

function makeGraph() {
  const runs: OsmGeoJsonFeature[] = [
    {
      id: 'run-1',
      properties: { name: 'Sunnegga Blue', 'piste:difficulty': 'blue', groomed: true },
      geometry: {
        type: 'LineString',
        coordinates: [
          [7.752, 46.026],
          [7.749, 46.022],
        ],
      },
    },
    {
      id: 'run-2',
      properties: { name: 'Findeln Red', 'piste:difficulty': 'red', groomed: true },
      geometry: {
        type: 'LineString',
        coordinates: [
          [7.749, 46.022],
          [7.746, 46.019],
        ],
      },
    },
  ];
  const lifts: OsmGeoJsonFeature[] = [
    {
      id: 'lift-1',
      properties: { name: 'Sunnegga Express', aerialway: 'funicular' },
      geometry: {
        type: 'LineString',
        coordinates: [
          [7.746, 46.019],
          [7.752, 46.026],
        ],
      },
    },
  ];
  const elevMap = new Map<string, number>([
    ['7.7520,46.0260', 2288],
    ['7.7490,46.0220', 2050],
    ['7.7460,46.0190', 1620],
  ]);
  return buildLiveOsmGraph(runs, lifts, {
    sampleElevationM: (lng, lat) => elevMap.get(`${lng.toFixed(4)},${lat.toFixed(4)}`) ?? 2000,
  });
}

function makeMember(overrides: Partial<GroupMember> = {}): GroupMember {
  return {
    id: 'user-2',
    name: 'Alex Mercer',
    initials: 'AM',
    color: '#1F7A4C',
    resortId: 'zermatt-cervinia',
    sharingActive: true,
    lng: 7.749,
    lat: 46.022,
    elevationM: 2050,
    nearestNodeId: 'n-2',
    runOrLiftLabel: 'Sunnegga Blue',
    batteryPct: 92,
    updatedAtMs: Date.now(),
    heading: {
      state: 'descending',
      bearingDeg: 210,
      speedKmh: 34,
      etaMin: 3,
    },
    ...overrides,
  };
}

describe('squadRoutesEngine', () => {
  it('computes connected OSM routes to active teammates and excludes self', () => {
    const graph = makeGraph();
    const selfMember = makeMember({ id: 'user-1', name: 'Mike', lng: 7.752, lat: 46.026 });
    const teammate = makeMember({ id: 'user-2', name: 'Alex Mercer', lng: 7.746, lat: 46.019 });
    const distant = makeMember({
      id: 'user-3',
      name: 'Elena',
      color: '#D97706',
      lng: 7.9,
      lat: 46.15,
    });

    const emptyGraph = buildLiveOsmGraph([], []);
    const fallbackRoutes = computeSquadMemberRoutes({
      originLngLat: [7.752, 46.026],
      members: [selfMember, teammate],
      selfUserId: 'user-1',
      osmGraph: emptyGraph,
    });
    expect(fallbackRoutes).toHaveLength(1);
    expect(fallbackRoutes[0].isDirectFallback).toBe(true);

    const routes = computeSquadMemberRoutes({
      originLngLat: [7.752, 46.026],
      members: [selfMember, teammate, distant],
      selfUserId: 'user-1',
      osmGraph: graph,
    });
    expect(routes).toHaveLength(2);
    expect(routes[0].memberId).toBe('user-2');
    expect(routes[0].isDirectFallback).toBe(false);
    expect(routes[0].stepsCount).toBeGreaterThanOrEqual(1);
    expect(routes[0].etaMin).toBeGreaterThanOrEqual(1);

    const geo = buildSquadRoutesGeoJson(routes);
    expect(geo.features).toHaveLength(2);
    expect(geo.features[0].properties?.etaLabel).toMatch(/^Alex · \d+m$/);
  });

  it('builds weighted squad heatmap points, splits track segments across gaps, and builds accuracy circle', () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    const members = [makeMember({ id: 'user-2', sharingActive: true, lng: 7.746, lat: 46.019 })];
    const crumbs = [
      {
        id: 1,
        user_id: 'user-2',
        lat: 46.026,
        lng: 7.752,
        elevation_m: 2288,
        speed_kmh: 32,
        recorded_at: '2026-12-20T11:50:00Z',
      },
      {
        id: 2,
        user_id: 'user-2',
        lat: 46.025,
        lng: 7.751,
        elevation_m: 2200,
        speed_kmh: 38,
        recorded_at: '2026-12-20T11:51:00Z',
      },
      {
        id: 3,
        user_id: 'user-2',
        lat: 46.019,
        lng: 7.746,
        elevation_m: 1620,
        speed_kmh: 18,
        recorded_at: '2026-12-20T12:15:00Z',
      },
      {
        id: 4,
        user_id: 'user-3',
        lat: 46.021,
        lng: 7.748,
        elevation_m: 1900,
        speed_kmh: 25,
        recorded_at: '2026-12-20T11:55:00Z',
      },
    ];

    const heatmapAll = buildSquadHeatmapGeoJson(crumbs, members, null, now);
    expect(heatmapAll.features.length).toBe(5);

    const heatmapFiltered = buildSquadHeatmapGeoJson(crumbs, members, 'user-3', now);
    expect(heatmapFiltered.features).toHaveLength(1);

    // Gap > 10 minutes between crumb 2 and crumb 3 should prevent bridging
    const lines = buildSquadTrackLinesGeoJson(crumbs, members, 'user-2');
    expect(lines.features).toHaveLength(1);
    expect((lines.features[0].geometry as GeoJSON.LineString).coordinates).toHaveLength(2);

    const acc = buildUserAccuracyCircleGeoJson({ lng: 7.749, lat: 46.022, accuracyM: 30 });
    expect(acc.features).toHaveLength(1);
    expect((acc.features[0].geometry as GeoJSON.Polygon).coordinates[0]).toHaveLength(41);
  });
});
