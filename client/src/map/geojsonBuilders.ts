import type {
  InterceptResult,
  LiftType,
  LiftWaitEstimate,
  OpsStatus,
  PisteDifficulty,
  ResortGraph,
  RouteResult,
  TrackPoint,
} from '@alpinesync/core';

export const PISTE_COLORS: Record<PisteDifficulty, string> = {
  green: '#18794E',
  blue: '#1862B8',
  red: '#CE2D24',
  black: '#141618',
  double_black: '#0B0C0E',
  yellow: '#B8860B',
};

const METERS_PER_DEG_LAT = 111_320;

interface PolylineSegment {
  from: [number, number];
  to: [number, number];
  lengthM: number;
  cumStartM: number;
  cosLat: number;
  dxM: number;
  dyM: number;
}

function measurePolyline(coords: [number, number][]): {
  segments: PolylineSegment[];
  totalM: number;
} {
  const segments: PolylineSegment[] = [];
  let totalM = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    const from = coords[i];
    const to = coords[i + 1];
    const midLatRad = (((from[1] + to[1]) * 0.5) * Math.PI) / 180;
    const cosLat = Math.max(0.2, Math.cos(midLatRad));
    const dxM = (to[0] - from[0]) * cosLat * METERS_PER_DEG_LAT;
    const dyM = (to[1] - from[1]) * METERS_PER_DEG_LAT;
    const lengthM = Math.hypot(dxM, dyM);
    if (lengthM > 0.01) {
      segments.push({
        from,
        to,
        lengthM,
        cumStartM: totalM,
        cosLat,
        dxM,
        dyM,
      });
      totalM += lengthM;
    }
  }

  return { segments, totalM };
}

function samplePointAndNormalAtFraction(
  measured: { segments: PolylineSegment[]; totalM: number },
  fraction: number,
): { point: [number, number]; normalMetersToLngLat: (halfMeters: number) => [number, number] } | null {
  if (measured.segments.length === 0 || measured.totalM <= 0) {
    return null;
  }

  const targetM = Math.max(0, Math.min(1, fraction)) * measured.totalM;
  let seg = measured.segments[measured.segments.length - 1];
  for (const candidate of measured.segments) {
    if (targetM <= candidate.cumStartM + candidate.lengthM) {
      seg = candidate;
      break;
    }
  }

  const localT = Math.max(0, Math.min(1, (targetM - seg.cumStartM) / seg.lengthM));
  const lng = seg.from[0] + (seg.to[0] - seg.from[0]) * localT;
  const lat = seg.from[1] + (seg.to[1] - seg.from[1]) * localT;

  const nx = -seg.dyM / seg.lengthM;
  const ny = seg.dxM / seg.lengthM;

  return {
    point: [lng, lat],
    normalMetersToLngLat: (halfMeters: number): [number, number] => [
      (nx * halfMeters) / (METERS_PER_DEG_LAT * seg.cosLat),
      (ny * halfMeters) / METERS_PER_DEG_LAT,
    ],
  };
}

export function getPolylineMidpoint(coordinates: [number, number][]): [number, number] | null {
  if (!coordinates || coordinates.length === 0) return null;
  if (coordinates.length === 1) return coordinates[0];

  const measured = measurePolyline(coordinates);
  const sampled = samplePointAndNormalAtFraction(measured, 0.5);
  if (sampled) {
    return [Number(sampled.point[0].toFixed(6)), Number(sampled.point[1].toFixed(6))];
  }
  return coordinates[Math.floor(coordinates.length / 2)];
}

/**
 * Computes an intelligent 3D camera bearing looking UP-MOUNTAIN from the lowest
 * valley base/village toward the highest summit peak so slopes face the viewer
 * and peaks rise dramatically against the horizon sky.
 */
export function computeUpMountainBearing(graph: ResortGraph): number {
  const lowestNode = [...graph.nodes].sort((a, b) => a.elevationM - b.elevationM)[0];
  const highestPeak = [...graph.peaks].sort((a, b) => b.elevationM - a.elevationM)[0];
  const highestNode = [...graph.nodes].sort((a, b) => b.elevationM - a.elevationM)[0];

  const from = lowestNode
    ? { lng: lowestNode.lng, lat: lowestNode.lat }
    : { lng: graph.summary.center[0], lat: graph.summary.center[1] - 0.02 };

  const to =
    highestPeak && (!highestNode || highestPeak.elevationM >= highestNode.elevationM)
      ? { lng: highestPeak.lng, lat: highestPeak.lat }
      : highestNode
        ? { lng: highestNode.lng, lat: highestNode.lat }
        : { lng: graph.summary.center[0], lat: graph.summary.center[1] + 0.02 };

  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const lat1 = (from.lat * Math.PI) / 180;
  const lat2 = (to.lat * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) return -18;

  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return deg > 180 ? deg - 360 : deg;
}

export function formatCleanEdgeTitle(name: string, number?: string): string {
  const trimmed = name
    .replace(/^(?:Green|Blue|Red|Black|Double Black|Yellow)\s+#?\d*\s*[-·:]?\s*/i, '')
    .trim();
  const base = trimmed.length > 0 ? trimmed : name.trim();
  if (!number) return base;
  if (base.includes(`#${number}`)) return base;
  return `#${number} ${base}`;
}

function formatElevLabel(elevationM: number, unitSystem: 'metric' | 'imperial'): string {
  if (unitSystem === 'imperial') {
    return `${Math.round(elevationM * 3.28084).toLocaleString('en-US')} ft`;
  }
  return `${Math.round(elevationM).toLocaleString('en-US')} m`;
}

export function buildPistesGeoJson(
  graph: ResortGraph,
  opsOverrides: Record<string, OpsStatus>,
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.edges
      .filter((e) => e.kind === 'piste')
      .map((edge) => {
        const status = opsOverrides[edge.id] ?? edge.status;
        const difficulty: PisteDifficulty = edge.difficulty ?? 'blue';
        const isClosed = status === 'closed' || status === 'wind_hold';
        const cleanTitle = formatCleanEdgeTitle(edge.name, edge.number);
        const displayLabel = isClosed ? `${cleanTitle} (Closed)` : cleanTitle;
        return {
          type: 'Feature',
          properties: {
            id: edge.id,
            name: edge.name,
            number: edge.number ?? '',
            displayLabel,
            difficulty,
            status,
            isClosed,
            isGrooming: status === 'grooming',
            isYellow: difficulty === 'yellow',
            color: PISTE_COLORS[difficulty],
            fromNodeId: edge.fromNodeId,
            toNodeId: edge.toNodeId,
          },
          geometry: {
            type: 'LineString',
            coordinates: edge.coordinates,
          },
        };
      }),
  };
}

export function buildLiftsGeoJson(
  graph: ResortGraph,
  opsOverrides: Record<string, OpsStatus>,
  waitEstimates: Record<string, LiftWaitEstimate> = {},
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.edges
      .filter((e) => e.kind === 'lift')
      .map((edge) => {
        const status = opsOverrides[edge.id] ?? edge.status;
        const waitBadge = waitEstimates[edge.id]?.badge;
        const statusSuffix =
          status === 'wind_hold'
            ? ' · Wind Hold'
            : status === 'closed'
              ? ' · Closed'
              : waitBadge
                ? ` · ${waitBadge}`
                : '';
        return {
          type: 'Feature',
          properties: {
            id: edge.id,
            name: edge.name,
            displayLabel: `▲ ${edge.name}${statusSuffix}`,
            liftType: edge.liftType ?? 'chairlift',
            status,
            fromNodeId: edge.fromNodeId,
            toNodeId: edge.toNodeId,
          },
          geometry: {
            type: 'LineString',
            coordinates: edge.coordinates,
          },
        };
      }),
  };
}

function getPylonTickHalfMeters(liftType: LiftType): number {
  switch (liftType) {
    case 'cable_car':
    case 'funicular':
    case 'cog_rail':
    case 'gondola':
      return 23;
    case 'chairlift':
      return 18;
    case 't_bar':
    case 'magic_carpet':
    default:
      return 14;
  }
}

export function buildLiftTicksGeoJson(
  graph: ResortGraph,
  opsOverrides: Record<string, OpsStatus>,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];

  for (const edge of graph.edges) {
    if (edge.kind !== 'lift' || edge.coordinates.length < 2) continue;

    const status = opsOverrides[edge.id] ?? edge.status;
    const liftType: LiftType = edge.liftType ?? 'chairlift';
    const measured = measurePolyline(edge.coordinates);
    if (measured.totalM <= 20) continue;

    const emitTick = (fraction: number, halfMeters: number, tickKind: 'terminal' | 'pylon') => {
      const sampled = samplePointAndNormalAtFraction(measured, fraction);
      if (!sampled) return;
      const [dLng, dLat] = sampled.normalMetersToLngLat(halfMeters);
      const [cx, cy] = sampled.point;
      features.push({
        type: 'Feature',
        properties: {
          id: edge.id,
          liftType,
          status,
          tickKind,
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [Number((cx - dLng).toFixed(6)), Number((cy - dLat).toFixed(6))],
            [Number((cx + dLng).toFixed(6)), Number((cy + dLat).toFixed(6))],
          ],
        },
      });
    };

    emitTick(0.03, 30, 'terminal');
    emitTick(0.97, 30, 'terminal');

    const interiorCount = Math.max(3, Math.min(14, Math.round(measured.totalM / 165)));
    const pylonHalfM = getPylonTickHalfMeters(liftType);
    for (let i = 1; i <= interiorCount; i++) {
      const fraction = 0.08 + (i / (interiorCount + 1)) * 0.84;
      emitTick(fraction, pylonHalfM, 'pylon');
    }
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

export function buildSelectedEdgeGeoJson(
  graph: ResortGraph,
  selectedEdgeId?: string | null,
): GeoJSON.FeatureCollection {
  if (!selectedEdgeId) {
    return { type: 'FeatureCollection', features: [] };
  }

  const edge = graph.edges.find((e) => e.id === selectedEdgeId);
  if (!edge) {
    return { type: 'FeatureCollection', features: [] };
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          id: edge.id,
          kind: edge.kind,
          name: edge.name,
        },
        geometry: {
          type: 'LineString',
          coordinates: edge.coordinates,
        },
      },
    ],
  };
}

export function buildNodesGeoJson(
  graph: ResortGraph,
  unitSystem: 'metric' | 'imperial' = 'metric',
  selectedNodeId?: string | null,
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.nodes.map((node) => {
      const isMajor = node.kind === 'summit' || node.kind === 'village';
      const isMid = node.kind === 'hut' || node.kind === 'lift_top';
      const sortKey = isMajor ? 2 : isMid ? 5 : 8;
      const elevStr = formatElevLabel(node.elevationM, unitSystem);
      const label = isMajor ? `${node.name}\n${elevStr}` : node.name;

      return {
        type: 'Feature',
        properties: {
          id: node.id,
          name: node.name,
          label,
          kind: node.kind,
          sector: node.sector,
          elevationM: node.elevationM,
          isMajor,
          sortKey,
          isSelected: node.id === selectedNodeId,
        },
        geometry: {
          type: 'Point',
          coordinates: [node.lng, node.lat],
        },
      };
    }),
  };
}

export function buildPeaksGeoJson(
  graph: ResortGraph,
  unitSystem: 'metric' | 'imperial' = 'metric',
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.peaks.map((peak, idx) => ({
      type: 'Feature',
      properties: {
        id: `peak-${idx}`,
        name: peak.name,
        elevationM: peak.elevationM,
        label: `▲ ${peak.name}\n${formatElevLabel(peak.elevationM, unitSystem)}`,
      },
      geometry: {
        type: 'Point',
        coordinates: [peak.lng, peak.lat],
      },
    })),
  };
}

export function buildPoisGeoJson(
  graph: ResortGraph,
  selectedPoiId?: string | null,
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.pois.map((poi) => {
      const prefix =
        poi.kind === 'restroom'
          ? 'WC · '
          : poi.kind === 'patrol'
            ? 'Patrol · '
            : '';
      const sortKey =
        poi.id === selectedPoiId
          ? 1
          : poi.kind === 'restaurant' || poi.kind === 'viewpoint'
            ? 10
            : poi.kind === 'patrol'
              ? 12
              : 16;
      return {
        type: 'Feature',
        properties: {
          id: poi.id,
          name: poi.name,
          label: `${prefix}${poi.name}`,
          kind: poi.kind,
          isOpenNow: poi.isOpenNow,
          isSelected: poi.id === selectedPoiId,
          sortKey,
        },
        geometry: {
          type: 'Point',
          coordinates: [poi.lng, poi.lat],
        },
      };
    }),
  };
}

export function buildActiveRouteGeoJson(
  activeRoute: RouteResult | null,
  activeStepIndex: number,
): GeoJSON.FeatureCollection {
  if (!activeRoute || !activeRoute.found || activeRoute.steps.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  return {
    type: 'FeatureCollection',
    features: activeRoute.steps.map((step, idx) => ({
      type: 'Feature',
      properties: {
        edgeId: step.edgeId,
        kind: step.kind,
        isActiveStep: idx === activeStepIndex,
        stepIndex: idx,
      },
      geometry: {
        type: 'LineString',
        coordinates: step.coordinates,
      },
    })),
  };
}

export function buildInterceptGeoJson(interceptResult: InterceptResult | null): GeoJSON.FeatureCollection {
  if (!interceptResult || !interceptResult.found || !interceptResult.route.found) {
    return { type: 'FeatureCollection', features: [] };
  }

  return {
    type: 'FeatureCollection',
    features: interceptResult.route.steps.map((step, idx) => ({
      type: 'Feature',
      properties: {
        edgeId: step.edgeId,
        stepIndex: idx,
        rendezvousName: interceptResult.rendezvousName,
      },
      geometry: {
        type: 'LineString',
        coordinates: step.coordinates,
      },
    })),
  };
}

export function buildReplayGeoJson(
  replayTrack: TrackPoint[] | null,
  replayIndex: number,
): GeoJSON.FeatureCollection {
  if (!replayTrack || replayTrack.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }

  const clampedIdx = Math.max(0, Math.min(replayIndex, replayTrack.length - 1));
  const fullCoords = replayTrack.map((pt) => [pt.lng, pt.lat]);
  const travelledCoords = replayTrack.slice(0, clampedIdx + 1).map((pt) => [pt.lng, pt.lat]);

  const features: GeoJSON.Feature[] = [
    {
      type: 'Feature',
      properties: { segment: 'full' },
      geometry: {
        type: 'LineString',
        coordinates: fullCoords,
      },
    },
  ];

  if (travelledCoords.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { segment: 'travelled' },
      geometry: {
        type: 'LineString',
        coordinates: travelledCoords,
      },
    });
  }

  return { type: 'FeatureCollection', features };
}
