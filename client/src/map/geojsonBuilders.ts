import type {
  InterceptResult,
  LiftType,
  OpsStatus,
  PisteDifficulty,
  ResortGraph,
  RouteResult,
  TrackPoint,
} from '@alpinesync/core';

export const PISTE_COLORS: Record<PisteDifficulty, string> = {
  green: '#1F7A4C',
  blue: '#1D5FA8',
  red: '#C8352B',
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
        return {
          type: 'Feature',
          properties: {
            id: edge.id,
            name: edge.name,
            number: edge.number ?? '',
            difficulty,
            status,
            isClosed: status === 'closed' || status === 'wind_hold',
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
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.edges
      .filter((e) => e.kind === 'lift')
      .map((edge) => {
        const status = opsOverrides[edge.id] ?? edge.status;
        return {
          type: 'Feature',
          properties: {
            id: edge.id,
            name: edge.name,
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

/**
 * Generates perpendicular mechanical lift cable cross-ticks & station terminal
 * crossbars so ski lifts/gondolas read unmistakably distinct from ski pistes.
 */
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

    // Base & top bullwheel terminal crossbars
    emitTick(0.03, 30, 'terminal');
    emitTick(0.97, 30, 'terminal');

    // Interior mechanical cable cross-ticks spaced ~165m apart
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

export function buildNodesGeoJson(graph: ResortGraph): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.nodes.map((node) => ({
      type: 'Feature',
      properties: {
        id: node.id,
        name: node.name,
        kind: node.kind,
        sector: node.sector,
        elevationM: node.elevationM,
      },
      geometry: {
        type: 'Point',
        coordinates: [node.lng, node.lat],
      },
    })),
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
