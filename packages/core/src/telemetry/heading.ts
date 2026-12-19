import { getResortGraph } from '../data/resorts50.js';
import { angularDiffDeg, computeBearingDeg, haversineMeters } from '../geo.js';
import type { GroupMember, HeadingIntent, MountainEdge, MountainNode, ResortGraph } from '../types.js';

function pointToSegmentDistanceM(
  lng: number,
  lat: number,
  aLng: number,
  aLat: number,
  bLng: number,
  bLat: number,
): number {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const px = lng * cosLat;
  const py = lat;
  const ax = aLng * cosLat;
  const ay = aLat;
  const bx = bLng * cosLat;
  const by = bLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  }
  const projLng = aLng + (bLng - aLng) * t;
  const projLat = aLat + (bLat - aLat) * t;
  return haversineMeters(lng, lat, projLng, projLat);
}

function pointToEdgePolylineScore(
  lng: number,
  lat: number,
  bearingDeg: number,
  edge: MountainEdge,
  from: MountainNode,
  to: MountainNode,
): { distM: number; angleDiff: number } {
  const overallBearing = computeBearingDeg(from.lng, from.lat, to.lng, to.lat);
  let bestDistM = pointToSegmentDistanceM(lng, lat, from.lng, from.lat, to.lng, to.lat);
  let bestAngleDiff = angularDiffDeg(bearingDeg, overallBearing);

  const coords = edge.coordinates;
  if (coords && coords.length >= 2) {
    for (let i = 0; i < coords.length - 1; i++) {
      const [aLng, aLat] = coords[i];
      const [bLng, bLat] = coords[i + 1];
      const segDist = pointToSegmentDistanceM(lng, lat, aLng, aLat, bLng, bLat);
      if (segDist <= bestDistM + 8) {
        const segBearing = computeBearingDeg(aLng, aLat, bLng, bLat);
        const segAngle = Math.min(
          angularDiffDeg(bearingDeg, segBearing),
          angularDiffDeg(bearingDeg, overallBearing),
        );
        if (segDist < bestDistM) {
          bestDistM = segDist;
        }
        if (segAngle < bestAngleDiff) {
          bestAngleDiff = segAngle;
        }
      }
    }
  }

  return { distM: bestDistM, angleDiff: bestAngleDiff };
}

function interpolateAlongPolyline(
  coords: [number, number][],
  from: MountainNode,
  to: MountainNode,
  t: number,
): { lng: number; lat: number; elevationM: number; bearingDeg: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const elevationM = Math.round(from.elevationM + (to.elevationM - from.elevationM) * clamped);
  if (!coords || coords.length < 2) {
    return {
      lng: Number((from.lng + (to.lng - from.lng) * clamped).toFixed(5)),
      lat: Number((from.lat + (to.lat - from.lat) * clamped).toFixed(5)),
      elevationM,
      bearingDeg: computeBearingDeg(from.lng, from.lat, to.lng, to.lat),
    };
  }

  const scaled = clamped * (coords.length - 1);
  const idx = Math.min(coords.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const [aLng, aLat] = coords[idx];
  const [bLng, bLat] = coords[idx + 1];
  return {
    lng: Number((aLng + (bLng - aLng) * frac).toFixed(5)),
    lat: Number((aLat + (bLat - aLat) * frac).toFixed(5)),
    elevationM,
    bearingDeg: computeBearingDeg(aLng, aLat, bLng, bLat),
  };
}

function findNearestNodeInternal(
  graph: ResortGraph,
  lng: number,
  lat: number,
): { node: MountainNode; distanceM: number } {
  let bestNode = graph.nodes[0];
  let bestDist = Infinity;
  for (const node of graph.nodes) {
    const d = haversineMeters(lng, lat, node.lng, node.lat);
    if (d < bestDist) {
      bestDist = d;
      bestNode = node;
    }
  }
  return { node: bestNode, distanceM: bestDist };
}

export function predictHeadingIntent(
  graph: ResortGraph,
  lng: number,
  lat: number,
  speedKmh: number,
  bearingDeg: number,
): HeadingIntent {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const { node: nearest, distanceM: nearestDistM } = findNearestNodeInternal(graph, lng, lat);

  if (speedKmh < 2.5) {
    if (nearest.kind === 'hut' && nearestDistM < 250) {
      return {
        state: 'at_hut',
        edgeName: nearest.name,
        targetNodeId: nearest.id,
        targetName: nearest.name,
        etaMin: 0,
        bearingDeg,
        speedKmh,
        summary: `At ${nearest.name}`,
      };
    }
    const hasOutgoingLift = graph.edges.some((e) => e.kind === 'lift' && e.fromNodeId === nearest.id);
    if ((nearest.kind === 'lift_base' || hasOutgoingLift) && nearestDistM < 200) {
      return {
        state: 'lift_queue',
        edgeName: nearest.name,
        targetNodeId: nearest.id,
        targetName: nearest.name,
        etaMin: 0,
        bearingDeg,
        speedKmh,
        summary: `In lift queue at ${nearest.name}`,
      };
    }
    return {
      state: 'stationary',
      edgeName: nearest.name,
      targetNodeId: nearest.id,
      targetName: nearest.name,
      etaMin: 0,
      bearingDeg,
      speedKmh,
      summary: `Stationary near ${nearest.name}`,
    };
  }

  let bestEdge: MountainEdge | null = null;
  let bestScore = Infinity;

  for (const edge of graph.edges) {
    const from = nodeMap.get(edge.fromNodeId);
    const to = nodeMap.get(edge.toNodeId);
    if (!from || !to) continue;

    const { distM, angleDiff } = pointToEdgePolylineScore(lng, lat, bearingDeg, edge, from, to);

    let speedPenalty = 0;
    if (edge.kind === 'lift' && speedKmh > 35) speedPenalty = 800;
    if (edge.kind === 'piste' && speedKmh < 8) speedPenalty = 400;

    const score = distM + angleDiff * 18 + speedPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestEdge = edge;
    }
  }

  if (!bestEdge) {
    return {
      state: 'stationary',
      edgeName: nearest.name,
      targetNodeId: nearest.id,
      targetName: nearest.name,
      etaMin: 0,
      bearingDeg,
      speedKmh,
      summary: `Near ${nearest.name}`,
    };
  }

  const target = nodeMap.get(bestEdge.toNodeId)!;
  const remainingM = haversineMeters(lng, lat, target.lng, target.lat);
  const speedMps = Math.max(2.0, speedKmh / 3.6);
  const rawEtaMin = Math.round(remainingM / speedMps / 60);
  const etaMin = Math.max(1, Math.min(Math.ceil(bestEdge.durationSec / 60) + 2, rawEtaMin));

  if (bestEdge.kind === 'lift') {
    return {
      state: 'riding_lift',
      edgeId: bestEdge.id,
      edgeName: bestEdge.name,
      targetNodeId: target.id,
      targetName: target.name,
      etaMin,
      bearingDeg,
      speedKmh,
      summary: `Riding ${bestEdge.name} - Arriving ${target.name} in ~${etaMin} min`,
    };
  }

  return {
    state: 'descending',
    edgeId: bestEdge.id,
    edgeName: bestEdge.name,
    targetNodeId: target.id,
    targetName: target.name,
    etaMin,
    bearingDeg,
    speedKmh,
    summary: `Descending ${bestEdge.name} - Arriving ${target.name} in ~${etaMin} min`,
  };
}

export function createDemoMembersForResort(_resortId: string): GroupMember[] {
  return [];
}
