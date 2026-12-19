import { haversineMeters } from '../geo.js';
import type { ResortGraph, SosPayload } from '../types.js';

export function findNearestNode(
  graph: ResortGraph,
  lng: number,
  lat: number,
): { nodeId: string; name: string; distanceM: number } {
  let bestId = graph.nodes[0]?.id ?? '';
  let bestName = graph.nodes[0]?.name ?? '';
  let bestDist = Infinity;

  for (const node of graph.nodes) {
    const d = haversineMeters(lng, lat, node.lng, node.lat);
    if (d < bestDist) {
      bestDist = d;
      bestId = node.id;
      bestName = node.name;
    }
  }

  return {
    nodeId: bestId,
    name: bestName,
    distanceM: Math.round(bestDist),
  };
}

function findNearestPisteMarker(graph: ResortGraph, lng: number, lat: number): string {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  let bestLabel = '';
  let bestDist = Infinity;

  for (const edge of graph.edges) {
    if (edge.kind !== 'piste') continue;
    const from = nodeMap.get(edge.fromNodeId);
    const to = nodeMap.get(edge.toNodeId);
    if (!from || !to) continue;

    let d = Math.min(
      haversineMeters(lng, lat, from.lng, from.lat),
      haversineMeters(lng, lat, to.lng, to.lat),
    );
    for (const [cLng, cLat] of edge.coordinates) {
      const wpDist = haversineMeters(lng, lat, cLng, cLat);
      if (wpDist < d) d = wpDist;
    }

    if (d < bestDist) {
      bestDist = d;
      bestLabel = edge.number ? `${edge.name} (#${edge.number})` : edge.name;
    }
  }

  return bestLabel || 'Off-Piste Sector';
}

export function buildSosPayload(
  graph: ResortGraph,
  lng: number,
  lat: number,
  elevationM: number,
): SosPayload {
  const nearest = findNearestNode(graph, lng, lat);
  const nearestPisteMarker = findNearestPisteMarker(graph, lng, lat);
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  const formattedCoords = `${Math.abs(lat).toFixed(5)}°${latDir}, ${Math.abs(lng).toFixed(5)}°${lngDir} @ ${Math.round(elevationM)}m`;

  return {
    resortId: graph.summary.id,
    resortName: graph.summary.name,
    patrolPhone: graph.summary.patrolPhone,
    airRescuePhone: graph.summary.airRescuePhone,
    lat,
    lng,
    elevationM: Math.round(elevationM),
    nearestPisteMarker,
    nearestNodeName: nearest.name,
    formattedCoords,
  };
}
