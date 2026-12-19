import type {
  InterceptResult,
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
          id: edge.id,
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
          id: edge.id,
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

export function buildNodesGeoJson(graph: ResortGraph): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: graph.nodes.map((node) => ({
      type: 'Feature',
      id: node.id,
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
