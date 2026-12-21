import { haversineMeters } from '../geo.js';
import type {
  MountainEdge,
  MountainNode,
  OpsStatus,
  PisteDifficulty,
  ResortGraph,
  RoutePreferences,
  RouteRequest,
  RouteResult,
  RouteStep,
} from '../types.js';

const DIFFICULTY_RANK: Record<PisteDifficulty, number> = {
  green: 1,
  blue: 2,
  red: 3,
  black: 4,
  double_black: 5,
  yellow: 6,
};

function getEffectiveStatus(edge: MountainEdge, opsOverrides?: Record<string, OpsStatus>): OpsStatus {
  return opsOverrides?.[edge.id] ?? edge.status;
}

function isEdgeAllowedByPreferences(edge: MountainEdge, prefs: RoutePreferences): boolean {
  if (edge.kind === 'lift') {
    if (prefs.avoidDragLifts && edge.liftType === 't_bar') return false;
    return true;
  }

  const diff = edge.difficulty ?? 'blue';
  if (prefs.pisteOnly && diff === 'yellow') return false;
  if (prefs.avoidBlack && (diff === 'black' || diff === 'double_black')) return false;
  if (prefs.avoidDoubleBlack && (diff === 'double_black' || diff === 'yellow')) return false;
  if (prefs.maxDifficulty) {
    if (DIFFICULTY_RANK[diff] > DIFFICULTY_RANK[prefs.maxDifficulty]) {
      return false;
    }
  }
  return true;
}

function buildInstruction(edge: MountainEdge): string {
  if (edge.kind === 'lift') {
    if (edge.liftType === 'funicular' || edge.liftType === 'cog_rail') {
      return `Take ${edge.name}`;
    }
    return `Ride ${edge.name}`;
  }
  return `Ski ${edge.name}`;
}

function buildPisteMarkerRange(edge: MountainEdge): string | undefined {
  if (edge.kind !== 'piste' || !edge.number) return undefined;
  const endMarkerNum = Math.max(6, Math.min(28, Math.round(edge.lengthM / 150)));
  const paddedEnd = String(endMarkerNum).padStart(2, '0');
  return `Markers ${edge.number}-01 to ${edge.number}-${paddedEnd}`;
}

function runAStar(
  graph: ResortGraph,
  fromNodeId: string,
  toNodeId: string,
  preferences: RoutePreferences,
  waitEstimates: Record<string, number> | undefined,
  opsOverrides: Record<string, OpsStatus> | undefined,
  ignoreClosed: boolean,
): { found: boolean; pathEdges: MountainEdge[]; reason?: string } {
  const nodeMap = new Map<string, MountainNode>(graph.nodes.map((n) => [n.id, n]));
  const startNode = nodeMap.get(fromNodeId);
  const goalNode = nodeMap.get(toNodeId);

  if (!startNode || !goalNode) {
    return { found: false, pathEdges: [], reason: 'Start or destination node not found in resort graph.' };
  }

  if (fromNodeId === toNodeId) {
    return { found: true, pathEdges: [] };
  }

  const adj = new Map<string, MountainEdge[]>();
  for (const edge of graph.edges) {
    if (!isEdgeAllowedByPreferences(edge, preferences)) continue;
    const status = getEffectiveStatus(edge, opsOverrides);
    if (!ignoreClosed && (status === 'closed' || status === 'wind_hold')) continue;

    const list = adj.get(edge.fromNodeId) ?? [];
    list.push(edge);
    adj.set(edge.fromNodeId, list);
  }

  const heuristic = (nodeId: string): number => {
    const n = nodeMap.get(nodeId);
    if (!n) return 0;
    return haversineMeters(n.lng, n.lat, goalNode.lng, goalNode.lat) / 14.0;
  };

  const gScore = new Map<string, number>([[fromNodeId, 0]]);
  const fScore = new Map<string, number>([[fromNodeId, heuristic(fromNodeId)]]);
  const cameFrom = new Map<string, { prevNodeId: string; edge: MountainEdge }>();
  const openSet = new Set<string>([fromNodeId]);
  const closedSet = new Set<string>();

  while (openSet.size > 0) {
    let current = '';
    let bestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        current = id;
      }
    }

    if (current === toNodeId) {
      const pathEdges: MountainEdge[] = [];
      let cursor = toNodeId;
      while (cursor !== fromNodeId) {
        const step = cameFrom.get(cursor);
        if (!step) break;
        pathEdges.unshift(step.edge);
        cursor = step.prevNodeId;
      }
      return { found: true, pathEdges };
    }

    openSet.delete(current);
    closedSet.add(current);

    const neighbors = adj.get(current) ?? [];
    for (const edge of neighbors) {
      if (closedSet.has(edge.toNodeId)) continue;

      const waitMin = edge.kind === 'lift' ? (waitEstimates?.[edge.id] ?? edge.baseWaitMin ?? 0) : 0;
      const edgeCostSec = edge.durationSec + waitMin * 60;
      const tentativeG = (gScore.get(current) ?? Infinity) + edgeCostSec;

      if (tentativeG < (gScore.get(edge.toNodeId) ?? Infinity)) {
        cameFrom.set(edge.toNodeId, { prevNodeId: current, edge });
        gScore.set(edge.toNodeId, tentativeG);
        fScore.set(edge.toNodeId, tentativeG + heuristic(edge.toNodeId));
        openSet.add(edge.toNodeId);
      }
    }
  }

  return {
    found: false,
    pathEdges: [],
    reason: 'No navigable route matches the current lift status and difficulty preferences.',
  };
}

export function findRoute(graph: ResortGraph, req: RouteRequest): RouteResult {
  const nodeMap = new Map<string, MountainNode>(graph.nodes.map((n) => [n.id, n]));
  const result = runAStar(
    graph,
    req.fromNodeId,
    req.toNodeId,
    req.preferences,
    req.waitEstimates,
    req.opsOverrides,
    false,
  );

  if (!result.found) {
    return {
      found: false,
      reason: result.reason,
      totalDurationSec: 0,
      totalWaitMin: 0,
      totalDistanceM: 0,
      verticalDropM: 0,
      steps: [],
    };
  }

  // Detect if we rerouted around any closed/wind_hold edges that would have been on the baseline path
  const baseline = runAStar(
    graph,
    req.fromNodeId,
    req.toNodeId,
    req.preferences,
    req.waitEstimates,
    req.opsOverrides,
    true,
  );
  const reroutedAroundClosed: string[] = [];
  if (baseline.found) {
    for (const edge of baseline.pathEdges) {
      const status = getEffectiveStatus(edge, req.opsOverrides);
      if (status === 'closed' || status === 'wind_hold') {
        reroutedAroundClosed.push(edge.name);
      }
    }
  }

  let totalDurationSec = 0;
  let totalWaitMin = 0;
  let totalDistanceM = 0;
  let verticalDropM = 0;

  const steps: RouteStep[] = result.pathEdges.map((edge, idx) => {
    const fromNode = nodeMap.get(edge.fromNodeId)!;
    const toNode = nodeMap.get(edge.toNodeId)!;
    const waitMin = edge.kind === 'lift' ? (req.waitEstimates?.[edge.id] ?? edge.baseWaitMin ?? 0) : 0;
    const elevationDeltaM = toNode.elevationM - fromNode.elevationM;

    totalDurationSec += edge.durationSec + waitMin * 60;
    totalWaitMin += waitMin;
    totalDistanceM += edge.lengthM;
    if (elevationDeltaM < 0) {
      verticalDropM += Math.abs(elevationDeltaM);
    }

    const nextEdge = result.pathEdges[idx + 1];
    const pisteMarkerRange = buildPisteMarkerRange(edge);
    const nextHint = nextEdge ? `Then: ${nextEdge.name}` : undefined;

    return {
      edgeId: edge.id,
      kind: edge.kind,
      name: edge.name,
      number: edge.number,
      fromNodeId: edge.fromNodeId,
      fromName: fromNode.name,
      toNodeId: edge.toNodeId,
      toName: toNode.name,
      instruction: buildInstruction(edge),
      difficulty: edge.difficulty,
      liftType: edge.liftType,
      distanceM: edge.lengthM,
      durationSec: edge.durationSec,
      waitMin,
      elevationDeltaM,
      coordinates: edge.coordinates,
      ...(pisteMarkerRange ? { pisteMarkerRange } : {}),
      ...(nextHint ? { nextHint } : {}),
    };
  });

  return {
    found: true,
    totalDurationSec: Math.round(totalDurationSec),
    totalWaitMin: Number(totalWaitMin.toFixed(1)),
    totalDistanceM: Math.round(totalDistanceM),
    verticalDropM: Math.round(verticalDropM),
    steps,
    reroutedAroundClosed: reroutedAroundClosed.length > 0 ? reroutedAroundClosed : undefined,
  };
}
