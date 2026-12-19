import type {
  InterceptResult,
  LiftType,
  PisteDifficulty,
  RouteResult,
  RouteStep,
} from '@alpinesync/core';

export interface OsmGeoJsonFeature {
  id?: string | number;
  properties?: Record<string, any> | null;
  geometry?: {
    type: string;
    coordinates: any;
  } | null;
}

export interface OsmTopologyNode {
  id: string;
  lng: number;
  lat: number;
  elevationM: number;
  name?: string;
}

export interface OsmTopologyEdge {
  id: string;
  featureId: string;
  kind: 'lift' | 'piste';
  name: string;
  number?: string;
  fromNodeId: string;
  toNodeId: string;
  difficulty?: PisteDifficulty;
  liftType?: LiftType;
  groomed: boolean;
  patrolled: boolean;
  lengthM: number;
  durationSec: number;
  elevationDeltaM: number;
  coordinates: [number, number][];
}

export interface OsmTopologyGraph {
  nodes: OsmTopologyNode[];
  edges: OsmTopologyEdge[];
  nodeMap: Map<string, OsmTopologyNode>;
  adj: Map<string, OsmTopologyEdge[]>;
}

export interface BuildLiveOsmGraphOptions {
  sampleElevationM?: (lng: number, lat: number) => number | undefined;
  clusterRadiusM?: number;
}

export interface LiveOsmRouteRequest {
  fromLngLat: [number, number];
  toLngLat: [number, number];
  maxDifficulty?: PisteDifficulty;
  groomedOnly?: boolean;
  patrolledOnly?: boolean;
  avoidDragLifts?: boolean;
  avoidBlack?: boolean;
  avoidDoubleBlack?: boolean;
  pisteOnly?: boolean;
  closedFeatureIds?: string[] | Set<string>;
}

export interface LiveOsmRouteResult extends RouteResult {
  coordinates: [number, number][];
}

export interface LiveOsmInterceptRequest {
  selfLngLat: [number, number];
  friendLngLat: [number, number];
  friendBearingDeg: number;
  friendSpeedKmh: number;
  preferences?: Omit<LiveOsmRouteRequest, 'fromLngLat' | 'toLngLat'>;
}

export interface LiveOsmInterceptResult extends InterceptResult {
  rendezvousLngLat: [number, number];
  route: LiveOsmRouteResult;
}

const DIFFICULTY_RANK: Record<PisteDifficulty, number> = {
  green: 1,
  blue: 2,
  red: 3,
  black: 4,
  double_black: 5,
  yellow: 6,
};

function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeBearingDeg(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function angularDiffDeg(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

function polylineLengthM(coords: [number, number][]): number {
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    total += haversineMeters(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
  }
  return Math.max(10, Math.round(total));
}

function mapOsmDifficulty(props: Record<string, any>): PisteDifficulty {
  const raw = String(props['piste:difficulty'] ?? props.difficulty ?? '').toLowerCase();
  switch (raw) {
    case 'novice':
    case 'green':
      return 'green';
    case 'easy':
    case 'blue':
      return 'blue';
    case 'intermediate':
    case 'red':
      return 'red';
    case 'advanced':
    case 'black':
      return 'black';
    case 'expert':
    case 'freeride':
    case 'extreme':
    case 'double_black':
      return 'double_black';
    case 'itinerary':
    case 'skiroute':
    case 'yellow':
      return 'yellow';
    default:
      return 'blue';
  }
}

function mapOsmLiftType(props: Record<string, any>): LiftType {
  const raw = String(props.liftType ?? props.aerialway ?? props.type ?? '').toLowerCase();
  switch (raw) {
    case 'gondola':
      return 'gondola';
    case 'cable_car':
      return 'cable_car';
    case 'funicular':
      return 'funicular';
    case 't-bar':
    case 't_bar':
    case 'j-bar':
    case 'platter':
    case 'drag_lift':
    case 'rope_tow':
      return 't_bar';
    case 'magic_carpet':
      return 'magic_carpet';
    default:
      return 'chairlift';
  }
}

function extractLines(geometry: OsmGeoJsonFeature['geometry']): [number, number][][] {
  if (!geometry || !geometry.coordinates) return [];
  if (geometry.type === 'LineString' && Array.isArray(geometry.coordinates)) {
    const pts = geometry.coordinates
      .filter((c: any) => Array.isArray(c) && c.length >= 2)
      .map((c: any): [number, number] => [Number(c[0]), Number(c[1])]);
    return pts.length >= 2 ? [pts] : [];
  }
  if (geometry.type === 'MultiLineString' && Array.isArray(geometry.coordinates)) {
    const lines: [number, number][][] = [];
    for (const part of geometry.coordinates) {
      if (!Array.isArray(part)) continue;
      const pts = part
        .filter((c: any) => Array.isArray(c) && c.length >= 2)
        .map((c: any): [number, number] => [Number(c[0]), Number(c[1])]);
      if (pts.length >= 2) lines.push(pts);
    }
    return lines;
  }
  return [];
}

function estimateDurationSec(
  kind: 'lift' | 'piste',
  lengthM: number,
  difficulty?: PisteDifficulty,
  liftType?: LiftType,
): number {
  if (kind === 'lift') {
    const speedMs =
      liftType === 'gondola' || liftType === 'cable_car' || liftType === 'funicular'
        ? 6.0
        : liftType === 't_bar' || liftType === 'magic_carpet'
          ? 2.8
          : 4.5;
    return Math.max(45, Math.round(lengthM / speedMs) + 30);
  }
  const skiSpeedMs =
    difficulty === 'green'
      ? 6.5
      : difficulty === 'blue'
        ? 9.0
        : difficulty === 'red'
          ? 11.0
          : 12.5;
  return Math.max(30, Math.round(lengthM / skiSpeedMs));
}

export function buildLiveOsmGraph(
  runFeatures: OsmGeoJsonFeature[],
  liftFeatures: OsmGeoJsonFeature[],
  options: BuildLiveOsmGraphOptions = {},
): OsmTopologyGraph {
  const clusterRadiusM = options.clusterRadiusM ?? 48;
  const sampleElevationM = options.sampleElevationM;

  const nodes: OsmTopologyNode[] = [];
  const nodeMap = new Map<string, OsmTopologyNode>();
  const spatialGrid = new Map<string, OsmTopologyNode[]>();

  // Degree-to-meter cell sizing at ~45 deg reference, exact distance verified with haversineMeters
  const cellLatStep = clusterRadiusM / 111_320;
  const cellLngStep = clusterRadiusM / 78_710;

  const getOrCreateNode = (
    lng: number,
    lat: number,
    elevationM: number,
    hintName?: string,
  ): OsmTopologyNode => {
    const gx = Math.round(lng / cellLngStep);
    const gy = Math.round(lat / cellLatStep);

    let closest: OsmTopologyNode | null = null;
    let closestDist = clusterRadiusM;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = spatialGrid.get(`${gx + dx}:${gy + dy}`);
        if (!bucket) continue;
        for (const candidate of bucket) {
          const d = haversineMeters(lng, lat, candidate.lng, candidate.lat);
          if (d <= closestDist) {
            closestDist = d;
            closest = candidate;
          }
        }
      }
    }

    if (closest) {
      if (!closest.name && hintName) closest.name = hintName;
      return closest;
    }

    const id = `osm-n-${nodes.length + 1}`;
    const node: OsmTopologyNode = {
      id,
      lng,
      lat,
      elevationM: Math.round(elevationM),
      name: hintName,
    };
    nodes.push(node);
    nodeMap.set(id, node);
    const key = `${gx}:${gy}`;
    const bucket = spatialGrid.get(key) ?? [];
    bucket.push(node);
    spatialGrid.set(key, bucket);
    return node;
  };

  const edges: OsmTopologyEdge[] = [];
  const adj = new Map<string, OsmTopologyEdge[]>();

  const pushEdge = (edge: OsmTopologyEdge) => {
    edges.push(edge);
    const list = adj.get(edge.fromNodeId) ?? [];
    list.push(edge);
    adj.set(edge.fromNodeId, list);
  };

  const processFeatures = (features: OsmGeoJsonFeature[], kind: 'piste' | 'lift') => {
    features.forEach((feature, fIdx) => {
      const props = feature.properties ?? {};
      const featureId = String(feature.id ?? props.id ?? `${kind}-${fIdx}`);
      const lines = extractLines(feature.geometry);
      if (lines.length === 0) return;

      const name = String(
        props.name ?? props['piste:name'] ?? props.ref ?? (kind === 'lift' ? 'Alpine Lift' : 'Ski Run'),
      ).trim();
      const number = props.ref ? String(props.ref) : undefined;
      const difficulty = kind === 'piste' ? mapOsmDifficulty(props) : undefined;
      const liftType = kind === 'lift' ? mapOsmLiftType(props) : undefined;
      const groomed =
        kind === 'lift'
          ? true
          : props.groomed !== false &&
            String(props['piste:grooming'] ?? '').toLowerCase() !== 'backcountry';
      const patrolled = props.patrolled !== false;

      lines.forEach((rawCoords, partIdx) => {
        let coords = rawCoords;
        const first = coords[0];
        const last = coords[coords.length - 1];

        const sampledStart = sampleElevationM?.(first[0], first[1]);
        const sampledEnd = sampleElevationM?.(last[0], last[1]);
        const startElev = typeof sampledStart === 'number' ? sampledStart : 2000;
        const endElev = typeof sampledEnd === 'number' ? sampledEnd : 2000;

        let bidirectional = false;

        if (kind === 'piste') {
          if (sampledStart !== undefined && sampledEnd !== undefined) {
            if (endElev > startElev + 8) {
              coords = [...coords].reverse();
            } else if (Math.abs(startElev - endElev) <= 8) {
              bidirectional = true;
            }
          } else if (props.oneway === 'no') {
            bidirectional = true;
          }
        } else {
          if (sampledStart !== undefined && sampledEnd !== undefined && startElev > endElev + 8) {
            coords = [...coords].reverse();
          }
          if (
            liftType === 'gondola' ||
            liftType === 'cable_car' ||
            props.oneway === 'no'
          ) {
            bidirectional = true;
          }
        }

        const cStart = coords[0];
        const cEnd = coords[coords.length - 1];
        const sElev = sampleElevationM?.(cStart[0], cStart[1]) ?? startElev;
        const eElev = sampleElevationM?.(cEnd[0], cEnd[1]) ?? endElev;

        const fromNode = getOrCreateNode(cStart[0], cStart[1], sElev);
        const toNode = getOrCreateNode(cEnd[0], cEnd[1], eElev);
        if (fromNode.id === toNode.id) return;

        const lengthM = polylineLengthM(coords);
        const durationSec = estimateDurationSec(kind, lengthM, difficulty, liftType);
        const elevationDeltaM = Math.round(eElev - sElev);

        pushEdge({
          id: `${featureId}:${partIdx}:fwd`,
          featureId,
          kind,
          name,
          number,
          fromNodeId: fromNode.id,
          toNodeId: toNode.id,
          difficulty,
          liftType,
          groomed,
          patrolled,
          lengthM,
          durationSec,
          elevationDeltaM,
          coordinates: coords,
        });

        if (bidirectional) {
          pushEdge({
            id: `${featureId}:${partIdx}:rev`,
            featureId,
            kind,
            name,
            number,
            fromNodeId: toNode.id,
            toNodeId: fromNode.id,
            difficulty,
            liftType,
            groomed,
            patrolled,
            lengthM,
            durationSec,
            elevationDeltaM: -elevationDeltaM,
            coordinates: [...coords].reverse(),
          });
        }
      });
    });
  };

  processFeatures(runFeatures, 'piste');
  processFeatures(liftFeatures, 'lift');

  return { nodes, edges, nodeMap, adj };
}

export function findNearestOsmNode(
  graph: OsmTopologyGraph,
  lngLat: [number, number],
): OsmTopologyNode | null {
  let best: OsmTopologyNode | null = null;
  let bestDist = Infinity;
  for (const node of graph.nodes) {
    const d = haversineMeters(lngLat[0], lngLat[1], node.lng, node.lat);
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

function isEdgeAllowed(
  edge: OsmTopologyEdge,
  req: Omit<LiveOsmRouteRequest, 'fromLngLat' | 'toLngLat'>,
  closedSet: Set<string>,
  ignoreClosed: boolean,
): boolean {
  if (!ignoreClosed && (closedSet.has(edge.featureId) || closedSet.has(edge.id))) {
    return false;
  }

  if (edge.kind === 'lift') {
    if (req.avoidDragLifts && edge.liftType === 't_bar') return false;
    return true;
  }

  if (req.groomedOnly && !edge.groomed) return false;
  if (req.patrolledOnly && !edge.patrolled) return false;

  const diff = edge.difficulty ?? 'blue';
  if (req.pisteOnly && diff === 'yellow') return false;
  if (req.avoidBlack && (diff === 'black' || diff === 'double_black')) return false;
  if (req.avoidDoubleBlack && (diff === 'double_black' || diff === 'yellow')) return false;
  if (req.maxDifficulty && DIFFICULTY_RANK[diff] > DIFFICULTY_RANK[req.maxDifficulty]) {
    return false;
  }

  return true;
}

function runOsmAStar(
  graph: OsmTopologyGraph,
  fromNodeId: string,
  toNodeId: string,
  req: Omit<LiveOsmRouteRequest, 'fromLngLat' | 'toLngLat'>,
  closedSet: Set<string>,
  ignoreClosed: boolean,
): OsmTopologyEdge[] | null {
  const goal = graph.nodeMap.get(toNodeId);
  if (!goal) return null;
  if (fromNodeId === toNodeId) return [];

  const heuristic = (nodeId: string): number => {
    const n = graph.nodeMap.get(nodeId);
    if (!n) return 0;
    return haversineMeters(n.lng, n.lat, goal.lng, goal.lat) / 14.0;
  };

  const gScore = new Map<string, number>([[fromNodeId, 0]]);
  const fScore = new Map<string, number>([[fromNodeId, heuristic(fromNodeId)]]);
  const cameFrom = new Map<string, { prevNodeId: string; edge: OsmTopologyEdge }>();
  const openSet = new Set<string>([fromNodeId]);
  const closedNodes = new Set<string>();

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
      const path: OsmTopologyEdge[] = [];
      let cursor = toNodeId;
      while (cursor !== fromNodeId) {
        const prev = cameFrom.get(cursor);
        if (!prev) break;
        path.unshift(prev.edge);
        cursor = prev.prevNodeId;
      }
      return path;
    }

    openSet.delete(current);
    closedNodes.add(current);

    const neighbors = graph.adj.get(current) ?? [];
    for (const edge of neighbors) {
      if (closedNodes.has(edge.toNodeId)) continue;
      if (!isEdgeAllowed(edge, req, closedSet, ignoreClosed)) continue;

      const tentativeG = (gScore.get(current) ?? Infinity) + edge.durationSec;
      if (tentativeG < (gScore.get(edge.toNodeId) ?? Infinity)) {
        cameFrom.set(edge.toNodeId, { prevNodeId: current, edge });
        gScore.set(edge.toNodeId, tentativeG);
        fScore.set(edge.toNodeId, tentativeG + heuristic(edge.toNodeId));
        openSet.add(edge.toNodeId);
      }
    }
  }

  return null;
}

export function findLiveOsmRoute(
  graph: OsmTopologyGraph,
  request: LiveOsmRouteRequest,
): LiveOsmRouteResult {
  const emptyResult = (reason: string): LiveOsmRouteResult => ({
    found: false,
    reason,
    totalDurationSec: 0,
    totalWaitMin: 0,
    totalDistanceM: 0,
    verticalDropM: 0,
    steps: [],
    coordinates: [],
  });

  if (graph.nodes.length === 0 || graph.edges.length === 0) {
    return emptyResult('No live OpenSkiMap runs or lifts loaded in this viewport.');
  }

  const startNode = findNearestOsmNode(graph, request.fromLngLat);
  const goalNode = findNearestOsmNode(graph, request.toLngLat);
  if (!startNode || !goalNode) {
    return emptyResult('Could not snap start or destination to live trail network.');
  }

  const closedSet = new Set<string>(
    request.closedFeatureIds ? Array.from(request.closedFeatureIds) : [],
  );

  const path = runOsmAStar(graph, startNode.id, goalNode.id, request, closedSet, false);
  if (!path) {
    return emptyResult('No connected ski/lift route matches your terrain preferences.');
  }

  let totalDurationSec = 0;
  let totalDistanceM = 0;
  let verticalDropM = 0;
  const coordinates: [number, number][] = [];

  const steps: RouteStep[] = path.map((edge) => {
    totalDurationSec += edge.durationSec;
    totalDistanceM += edge.lengthM;
    if (edge.elevationDeltaM < 0) {
      verticalDropM += Math.abs(edge.elevationDeltaM);
    }

    for (let i = 0; i < edge.coordinates.length; i++) {
      const pt = edge.coordinates[i];
      const prev = coordinates[coordinates.length - 1];
      if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
        coordinates.push(pt);
      }
    }

    const fromNode = graph.nodeMap.get(edge.fromNodeId);
    const toNode = graph.nodeMap.get(edge.toNodeId);
    const instruction =
      edge.kind === 'lift'
        ? edge.liftType === 'funicular'
          ? `Take ${edge.name}`
          : `Ride ${edge.name}`
        : `Ski ${edge.name}`;

    return {
      edgeId: edge.id,
      kind: edge.kind,
      name: edge.name,
      number: edge.number,
      fromNodeId: edge.fromNodeId,
      fromName: fromNode?.name || 'Junction',
      toNodeId: edge.toNodeId,
      toName: toNode?.name || 'Junction',
      instruction,
      difficulty: edge.difficulty,
      liftType: edge.liftType,
      distanceM: edge.lengthM,
      durationSec: edge.durationSec,
      waitMin: 0,
      elevationDeltaM: edge.elevationDeltaM,
      coordinates: edge.coordinates,
    };
  });

  // Check if any closed features existed and we successfully routed around them
  let reroutedAroundClosed: string[] | undefined;
  if (closedSet.size > 0) {
    const unrestricted = runOsmAStar(graph, startNode.id, goalNode.id, request, closedSet, true);
    if (unrestricted) {
      const bypassed = unrestricted
        .filter((e) => closedSet.has(e.featureId) || closedSet.has(e.id))
        .map((e) => e.name);
      if (bypassed.length > 0) {
        reroutedAroundClosed = Array.from(new Set(bypassed));
      }
    }
  }

  return {
    found: true,
    totalDurationSec,
    totalWaitMin: 0,
    totalDistanceM,
    verticalDropM,
    steps,
    coordinates,
    reroutedAroundClosed,
  };
}

export function findLiveOsmIntercept(
  graph: OsmTopologyGraph,
  request: LiveOsmInterceptRequest,
): LiveOsmInterceptResult {
  const emptyRoute: LiveOsmRouteResult = {
    found: false,
    reason: 'No live intercept route found.',
    totalDurationSec: 0,
    totalWaitMin: 0,
    totalDistanceM: 0,
    verticalDropM: 0,
    steps: [],
    coordinates: [],
  };

  const friendNode = findNearestOsmNode(graph, request.friendLngLat);
  const selfNode = findNearestOsmNode(graph, request.selfLngLat);
  if (!friendNode || !selfNode) {
    return {
      found: false,
      reason: 'Could not snap riders to live OpenSkiMap network.',
      rendezvousNodeId: '',
      rendezvousName: '',
      rendezvousLngLat: request.friendLngLat,
      selfEtaMin: 0,
      friendEtaMin: 0,
      waitBufferMin: 0,
      route: emptyRoute,
    };
  }

  // Predict friend's next hub along their current bearing
  const outgoing = graph.adj.get(friendNode.id) ?? [];
  let predictedEdge: OsmTopologyEdge | null = null;
  let bestScore = Infinity;

  for (const edge of outgoing) {
    const target = graph.nodeMap.get(edge.toNodeId);
    if (!target) continue;
    const edgeBearing = computeBearingDeg(friendNode.lng, friendNode.lat, target.lng, target.lat);
    const angleDiff = angularDiffDeg(request.friendBearingDeg, edgeBearing);
    const speedMatchPenalty =
      request.friendSpeedKmh > 25 && edge.kind === 'lift' ? 40 : 0;
    const score = angleDiff + speedMatchPenalty;
    if (score < bestScore) {
      bestScore = score;
      predictedEdge = edge;
    }
  }

  const candidateTarget = predictedEdge
    ? graph.nodeMap.get(predictedEdge.toNodeId) ?? friendNode
    : friendNode;

  const friendSpeedMs = Math.max(2.5, request.friendSpeedKmh / 3.6);
  const friendDistM = haversineMeters(
    request.friendLngLat[0],
    request.friendLngLat[1],
    candidateTarget.lng,
    candidateTarget.lat,
  );
  const friendEtaSec = predictedEdge
    ? Math.min(predictedEdge.durationSec, Math.round(friendDistM / friendSpeedMs))
    : 0;

  const route = findLiveOsmRoute(graph, {
    ...(request.preferences ?? {}),
    fromLngLat: request.selfLngLat,
    toLngLat: [candidateTarget.lng, candidateTarget.lat],
  });

  if (!route.found) {
    return {
      found: false,
      reason: route.reason ?? 'No live intercept route found.',
      rendezvousNodeId: candidateTarget.id,
      rendezvousName: candidateTarget.name || 'Predicted Junction',
      rendezvousLngLat: [candidateTarget.lng, candidateTarget.lat],
      selfEtaMin: 0,
      friendEtaMin: Math.max(1, Math.round(friendEtaSec / 60)),
      waitBufferMin: 0,
      route,
    };
  }

  const selfEtaMin = Math.max(1, Math.round(route.totalDurationSec / 60));
  const friendEtaMin = Math.max(1, Math.round(friendEtaSec / 60));

  return {
    found: true,
    rendezvousNodeId: candidateTarget.id,
    rendezvousName: candidateTarget.name || 'Trail Junction',
    rendezvousLngLat: [candidateTarget.lng, candidateTarget.lat],
    selfEtaMin,
    friendEtaMin,
    waitBufferMin: Math.abs(selfEtaMin - friendEtaMin),
    route,
  };
}
