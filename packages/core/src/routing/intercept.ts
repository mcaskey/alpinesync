import { findRoute } from './astar.js';
import type {
  InterceptRequest,
  InterceptResult,
  MountainNode,
  ResortGraph,
  RoutePreferences,
  RouteResult,
} from '../types.js';

const EMPTY_ROUTE: RouteResult = {
  found: false,
  reason: 'No intercept rendezvous route found.',
  totalDurationSec: 0,
  totalWaitMin: 0,
  totalDistanceM: 0,
  verticalDropM: 0,
  steps: [],
};

const PERMISSIVE_FRIEND_PREFS: RoutePreferences = {
  avoidBlack: false,
  avoidDoubleBlack: false,
  avoidDragLifts: false,
  pisteOnly: false,
};

export function findInterceptRoute(graph: ResortGraph, req: InterceptRequest): InterceptResult {
  const nodeMap = new Map<string, MountainNode>(graph.nodes.map((n) => [n.id, n]));
  const selfNode = nodeMap.get(req.selfNodeId);
  const friendNode = nodeMap.get(req.friendNodeId);

  if (!selfNode || !friendNode) {
    return {
      found: false,
      reason: 'Self or friend node not found in resort graph.',
      rendezvousNodeId: '',
      rendezvousName: '',
      selfEtaMin: 0,
      friendEtaMin: 0,
      waitBufferMin: 0,
      route: EMPTY_ROUTE,
    };
  }

  // Build candidate rendezvous nodes with friend's ETA (in seconds) to each
  const candidates = new Map<string, number>();
  candidates.set(req.friendNodeId, 0);

  if (req.friendTargetNodeId && nodeMap.has(req.friendTargetNodeId)) {
    const friendRoute = findRoute(graph, {
      resortId: req.resortId,
      fromNodeId: req.friendNodeId,
      toNodeId: req.friendTargetNodeId,
      preferences: PERMISSIVE_FRIEND_PREFS,
      waitEstimates: req.waitEstimates,
      opsOverrides: req.opsOverrides,
    });

    if (friendRoute.found) {
      let cumulativeSec = 0;
      const scale =
        req.friendEtaSec && friendRoute.totalDurationSec > 0
          ? req.friendEtaSec / friendRoute.totalDurationSec
          : 1;

      for (const step of friendRoute.steps) {
        cumulativeSec += (step.durationSec + step.waitMin * 60) * scale;
        const existing = candidates.get(step.toNodeId);
        if (existing === undefined || cumulativeSec < existing) {
          candidates.set(step.toNodeId, cumulativeSec);
        }
      }
      if (req.friendEtaSec !== undefined) {
        candidates.set(req.friendTargetNodeId, req.friendEtaSec);
      }
    } else if (req.friendEtaSec !== undefined) {
      candidates.set(req.friendTargetNodeId, req.friendEtaSec);
    }
  } else {
    // No explicit target: evaluate hubs reachable in 1 hop from friend's current position + all huts/junctions
    for (const node of graph.nodes) {
      if (node.id === req.friendNodeId) continue;
      if (node.kind === 'hut' || node.kind === 'junction' || node.kind === 'lift_top' || node.kind === 'village') {
        const friendToHub = findRoute(graph, {
          resortId: req.resortId,
          fromNodeId: req.friendNodeId,
          toNodeId: node.id,
          preferences: PERMISSIVE_FRIEND_PREFS,
          waitEstimates: req.waitEstimates,
          opsOverrides: req.opsOverrides,
        });
        if (friendToHub.found) {
          candidates.set(node.id, friendToHub.totalDurationSec);
        }
      }
    }
  }

  let bestScore = Infinity;
  let bestResult: InterceptResult | null = null;

  for (const [hubId, friendEtaSec] of candidates.entries()) {
    const hubNode = nodeMap.get(hubId);
    if (!hubNode) continue;

    const selfRoute = findRoute(graph, {
      resortId: req.resortId,
      fromNodeId: req.selfNodeId,
      toNodeId: hubId,
      preferences: req.preferences,
      waitEstimates: req.waitEstimates,
      opsOverrides: req.opsOverrides,
    });

    if (!selfRoute.found) continue;

    const selfEtaSec = selfRoute.totalDurationSec;
    const imbalancePenalty = 0.5 * Math.abs(selfEtaSec - friendEtaSec);
    const hubBonus = hubNode.kind === 'hut' || hubNode.kind === 'junction' ? -15 : 0;
    const score = Math.max(selfEtaSec, friendEtaSec) + imbalancePenalty + hubBonus;

    if (score < bestScore) {
      bestScore = score;
      bestResult = {
        found: true,
        rendezvousNodeId: hubNode.id,
        rendezvousName: hubNode.name,
        selfEtaMin: Number((selfEtaSec / 60).toFixed(1)),
        friendEtaMin: Number((friendEtaSec / 60).toFixed(1)),
        waitBufferMin: Number((Math.abs(selfEtaSec - friendEtaSec) / 60).toFixed(1)),
        route: selfRoute,
      };
    }
  }

  if (!bestResult) {
    return {
      found: false,
      reason: 'No shared rendezvous hub is reachable under current preferences and lift status.',
      rendezvousNodeId: '',
      rendezvousName: '',
      selfEtaMin: 0,
      friendEtaMin: 0,
      waitBufferMin: 0,
      route: EMPTY_ROUTE,
    };
  }

  return bestResult;
}
