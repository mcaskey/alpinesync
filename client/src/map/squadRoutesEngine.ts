import type { GroupMember } from '@alpinesync/core';
import type { TrackCrumbRow } from '../lib/socialService';
import {
  findLiveOsmRoute,
  type LiveOsmRouteRequest,
  type LiveOsmRouteResult,
  type OsmTopologyGraph,
  type RoutePreset,
} from './liveOsmRouter';

export interface SquadMemberRoute {
  memberId: string;
  memberName: string;
  memberInitials: string;
  color: string;
  route: LiveOsmRouteResult | null;
  coordinates: [number, number][];
  etaMin: number;
  distanceM: number;
  verticalDropM: number;
  isDirectFallback: boolean;
  midpoint: [number, number];
  stepsCount: number;
}

const SQUAD_ROUTE_PALETTE = [
  '#1D5FA8',
  '#1F7A4C',
  '#D97706',
  '#7C3AED',
  '#0E7490',
  '#BE185D',
  '#4F46E5',
  '#B45309',
] as const;

function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getPolylineMidpoint(coords: [number, number][]): [number, number] {
  if (coords.length === 0) return [0, 0];
  return coords[Math.floor(coords.length / 2)];
}

export function computeSquadMemberRoutes(params: {
  originLngLat: [number, number];
  members: GroupMember[];
  selfUserId?: string | null;
  osmGraph: OsmTopologyGraph;
  routePreset?: RoutePreset;
  preferences?: Omit<LiveOsmRouteRequest, 'fromLngLat' | 'toLngLat' | 'preset'>;
  maxMembers?: number;
}): SquadMemberRoute[] {
  const {
    originLngLat,
    members,
    selfUserId = null,
    osmGraph,
    routePreset = 'fastest',
    preferences = {},
    maxMembers = 8,
  } = params;

  const candidates = members
    .filter(
      (m) =>
        m.id !== selfUserId &&
        m.sharingActive &&
        Number.isFinite(m.lng) &&
        Number.isFinite(m.lat),
    )
    .slice(0, maxMembers);

  return candidates.map((member, idx) => {
    const color = member.color || SQUAD_ROUTE_PALETTE[idx % SQUAD_ROUTE_PALETTE.length];
    const target: [number, number] = [member.lng, member.lat];

    if (osmGraph.edges.length > 0) {
      const osmRoute = findLiveOsmRoute(osmGraph, {
        ...preferences,
        fromLngLat: originLngLat,
        toLngLat: target,
        preset: routePreset,
      });

      if (osmRoute.found && osmRoute.coordinates.length >= 2) {
        return {
          memberId: member.id,
          memberName: member.name,
          memberInitials: member.initials,
          color,
          route: osmRoute,
          coordinates: osmRoute.coordinates,
          etaMin: Math.max(1, Math.round(osmRoute.totalDurationSec / 60)),
          distanceM: osmRoute.totalDistanceM,
          verticalDropM: osmRoute.verticalDropM,
          isDirectFallback: false,
          midpoint: getPolylineMidpoint(osmRoute.coordinates),
          stepsCount: osmRoute.steps.length,
        };
      }
    }

    const directDistM = Math.max(20, Math.round(haversineMeters(originLngLat[0], originLngLat[1], target[0], target[1])));
    const directEtaMin = Math.max(1, Math.round(directDistM / 360));
    const directCoords: [number, number][] = [originLngLat, target];
    return {
      memberId: member.id,
      memberName: member.name,
      memberInitials: member.initials,
      color,
      route: null,
      coordinates: directCoords,
      etaMin: directEtaMin,
      distanceM: directDistM,
      verticalDropM: 0,
      isDirectFallback: true,
      midpoint: [
        (originLngLat[0] + target[0]) / 2,
        (originLngLat[1] + target[1]) / 2,
      ],
      stepsCount: 0,
    };
  });
}

export function buildSquadRoutesGeoJson(
  routes: SquadMemberRoute[],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = routes
    .filter((r) => r.coordinates.length >= 2)
    .map((r) => {
      const firstName = r.memberName.split(/\s+/)[0] || r.memberName;
      return {
        type: 'Feature',
        properties: {
          memberId: r.memberId,
          memberName: r.memberName,
          color: r.color,
          etaMin: r.etaMin,
          distanceM: r.distanceM,
          isDirectFallback: r.isDirectFallback,
          etaLabel: `${firstName} · ${r.etaMin}m`,
        },
        geometry: {
          type: 'LineString',
          coordinates: r.coordinates,
        },
      };
    });

  return { type: 'FeatureCollection', features };
}

export function buildSquadHeatmapGeoJson(
  crumbs: TrackCrumbRow[],
  members: GroupMember[],
  filterUserId: string | null = null,
  nowMs = Date.now(),
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const twelveHoursMs = 12 * 3_600_000;

  for (const c of crumbs) {
    if (filterUserId && c.user_id !== filterUserId) continue;
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue;

    const ageMs = Math.max(0, nowMs - (Date.parse(c.recorded_at) || nowMs));
    const recencyWeight = Math.max(0.25, 1 - ageMs / twelveHoursMs);
    const speedFactor = Math.min(1.5, 0.75 + Math.max(0, c.speed_kmh || 0) / 45);
    const weight = Number((recencyWeight * speedFactor).toFixed(3));

    features.push({
      type: 'Feature',
      properties: {
        userId: c.user_id,
        weight,
      },
      geometry: {
        type: 'Point',
        coordinates: [c.lng, c.lat],
      },
    });
  }

  // Ensure active members always contribute a live anchor heat point if crumbs haven't synced yet
  for (const m of members) {
    if (filterUserId && m.id !== filterUserId) continue;
    if (!m.sharingActive || !Number.isFinite(m.lng) || !Number.isFinite(m.lat)) continue;
    features.push({
      type: 'Feature',
      properties: {
        userId: m.id,
        weight: 1.2,
      },
      geometry: {
        type: 'Point',
        coordinates: [m.lng, m.lat],
      },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function buildSquadTrackLinesGeoJson(
  crumbs: TrackCrumbRow[],
  members: GroupMember[],
  filterUserId: string | null = null,
): GeoJSON.FeatureCollection {
  const colorByUser = new Map<string, string>();
  members.forEach((m, idx) => {
    colorByUser.set(m.id, m.color || SQUAD_ROUTE_PALETTE[idx % SQUAD_ROUTE_PALETTE.length]);
  });

  const grouped = new Map<string, TrackCrumbRow[]>();
  for (const c of crumbs) {
    if (filterUserId && c.user_id !== filterUserId) continue;
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue;
    const list = grouped.get(c.user_id) ?? [];
    list.push(c);
    grouped.set(c.user_id, list);
  }

  const features: GeoJSON.Feature[] = [];
  let userOrder = 0;

  for (const [userId, userCrumbs] of grouped.entries()) {
    const sorted = [...userCrumbs].sort(
      (a, b) => (Date.parse(a.recorded_at) || 0) - (Date.parse(b.recorded_at) || 0),
    );
    const color =
      colorByUser.get(userId) ?? SQUAD_ROUTE_PALETTE[userOrder % SQUAD_ROUTE_PALETTE.length];
    userOrder += 1;

    let segment: [number, number][] = [];
    let prev: TrackCrumbRow | null = null;

    const flush = () => {
      if (segment.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { userId, color },
          geometry: { type: 'LineString', coordinates: segment },
        });
      }
      segment = [];
    };

    for (const curr of sorted) {
      if (prev) {
        const dtMs = Math.abs((Date.parse(curr.recorded_at) || 0) - (Date.parse(prev.recorded_at) || 0));
        const distM = haversineMeters(prev.lng, prev.lat, curr.lng, curr.lat);
        if (dtMs > 10 * 60_000 || distM > 800) {
          flush();
        }
      }
      segment.push([curr.lng, curr.lat]);
      prev = curr;
    }
    flush();
  }

  return { type: 'FeatureCollection', features };
}

export function buildUserAccuracyCircleGeoJson(
  pos: { lng: number; lat: number; accuracyM?: number } | null,
): GeoJSON.FeatureCollection {
  if (!pos || !Number.isFinite(pos.lng) || !Number.isFinite(pos.lat)) {
    return { type: 'FeatureCollection', features: [] };
  }

  const radiusM = Math.max(8, Math.min(120, pos.accuracyM ?? 24));
  const steps = 40;
  const latRad = (pos.lat * Math.PI) / 180;
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.max(0.2, Math.cos(latRad)));

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    ring.push([
      Number((pos.lng + Math.cos(theta) * dLng).toFixed(6)),
      Number((pos.lat + Math.sin(theta) * dLat).toFixed(6)),
    ]);
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { accuracyM: radiusM },
        geometry: { type: 'Polygon', coordinates: [ring] },
      },
    ],
  };
}

export function buildUserAccuracyPointGeoJson(
  pos: { lng: number; lat: number; accuracyM?: number } | null,
): GeoJSON.FeatureCollection {
  if (!pos || !Number.isFinite(pos.lng) || !Number.isFinite(pos.lat)) {
    return { type: 'FeatureCollection', features: [] };
  }

  const radiusM = Math.max(8, Math.min(120, pos.accuracyM ?? 24));
  const cosLat = Math.max(0.2, Math.cos((pos.lat * Math.PI) / 180));
  const mPerPx10 = (156543.03392 * cosLat) / Math.pow(2, 10);
  const mPerPx18 = (156543.03392 * cosLat) / Math.pow(2, 18);
  const radiusZ10 = Math.max(1, Number((radiusM / mPerPx10).toFixed(3)));
  const radiusZ18 = Math.min(320, Math.max(radiusZ10 + 1, Number((radiusM / mPerPx18).toFixed(2))));

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { accuracyM: radiusM, radiusZ10, radiusZ18 },
        geometry: { type: 'Point', coordinates: [pos.lng, pos.lat] },
      },
    ],
  };
}
