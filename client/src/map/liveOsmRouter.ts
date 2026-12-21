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
  slopeDeg: number;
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

export type RoutePreset = 'fastest' | 'cruiser' | 'steepest';

export interface RouteElevationSample {
  distanceM: number;
  elevationM: number;
  kind: 'lift' | 'piste';
  difficulty?: PisteDifficulty;
  stepIndex: number;
  slopeDeg?: number;
}

export interface LiveOsmRouteRequest {
  fromLngLat: [number, number];
  toLngLat: [number, number];
  preset?: RoutePreset;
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
  elevationProfile: RouteElevationSample[];
  totalVerticalDropM: number;
  totalVerticalClimbM: number;
  maxSlopeDeg: number;
  legBoundaries?: number[];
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

export function computeSlopeDeg(elevationDeltaM: number, lengthM: number): number {
  return Math.min(
    55,
    Math.round((Math.atan2(Math.abs(elevationDeltaM), Math.max(1, lengthM)) * 180) / Math.PI),
  );
}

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

const INACTIVE_OSM_STATUSES = new Set([
  'abandoned',
  'disused',
  'razed',
  'proposed',
  'construction',
]);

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
  const raw = String(
    props.liftType ?? props.aerialway ?? props.subclass ?? props.class ?? props.type ?? '',
  ).toLowerCase();
  switch (raw) {
    case 'gondola':
      return 'gondola';
    case 'cable_car':
      return 'cable_car';
    case 'funicular':
      return 'funicular';
    case 'cog_rail':
    case 'narrow_gauge':
    case 'rail':
    case 'railway':
    case 'light_rail':
    case 'tram':
      return 'cog_rail';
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
      liftType === 'cog_rail'
        ? 7.5
        : liftType === 'gondola' || liftType === 'cable_car' || liftType === 'funicular'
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
      const status = String(props.status ?? 'operating').toLowerCase();
      if (INACTIVE_OSM_STATUSES.has(status)) return;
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
        const cachedStart =
          typeof props._startElevM === 'number' && Number.isFinite(props._startElevM)
            ? props._startElevM
            : undefined;
        const cachedEnd =
          typeof props._endElevM === 'number' && Number.isFinite(props._endElevM)
            ? props._endElevM
            : undefined;

        const rawStartElev =
          typeof sampledStart === 'number' && Number.isFinite(sampledStart)
            ? sampledStart
            : cachedStart;
        const rawEndElev =
          typeof sampledEnd === 'number' && Number.isFinite(sampledEnd)
            ? sampledEnd
            : cachedEnd;

        const startElev = rawStartElev ?? 2000;
        const endElev = rawEndElev ?? 2000;
        const hasElev = rawStartElev !== undefined && rawEndElev !== undefined;

        let bidirectional = false;
        let wasReversed = false;

        if (kind === 'piste') {
          if (hasElev) {
            if (endElev > startElev + 8) {
              coords = [...coords].reverse();
              wasReversed = true;
            } else if (Math.abs(startElev - endElev) <= 8) {
              bidirectional = true;
            }
          } else if (props.oneway === 'no') {
            bidirectional = true;
          }
        } else {
          if (hasElev && startElev > endElev + 8) {
            coords = [...coords].reverse();
            wasReversed = true;
          }
          if (
            liftType === 'gondola' ||
            liftType === 'cable_car' ||
            liftType === 'cog_rail' ||
            liftType === 'funicular' ||
            props.oneway === 'no'
          ) {
            bidirectional = true;
          }
        }

        const cStart = coords[0];
        const cEnd = coords[coords.length - 1];
        const sampledCStart = sampleElevationM?.(cStart[0], cStart[1]);
        const sampledCEnd = sampleElevationM?.(cEnd[0], cEnd[1]);
        const sElev =
          typeof sampledCStart === 'number' && Number.isFinite(sampledCStart)
            ? sampledCStart
            : wasReversed
              ? endElev
              : startElev;
        const eElev =
          typeof sampledCEnd === 'number' && Number.isFinite(sampledCEnd)
            ? sampledCEnd
            : wasReversed
              ? startElev
              : endElev;

        const fromNode = getOrCreateNode(cStart[0], cStart[1], sElev);
        const toNode = getOrCreateNode(cEnd[0], cEnd[1], eElev);
        if (fromNode.id === toNode.id) return;

        const lengthM = polylineLengthM(coords);
        const durationSec = estimateDurationSec(kind, lengthM, difficulty, liftType);
        const elevationDeltaM = Math.round(eElev - sElev);
        const slopeDeg = computeSlopeDeg(elevationDeltaM, lengthM);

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
          slopeDeg,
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
            slopeDeg,
            coordinates: [...coords].reverse(),
          });
        }
      });
    });
  };

  processFeatures(runFeatures, 'piste');
  processFeatures(liftFeatures, 'lift');

  // Assign meaningful human names to every node lacking node.name
  const outgoingByNode = new Map<string, OsmTopologyEdge[]>();
  const incomingByNode = new Map<string, OsmTopologyEdge[]>();
  for (const edge of edges) {
    const outList = outgoingByNode.get(edge.fromNodeId) ?? [];
    outList.push(edge);
    outgoingByNode.set(edge.fromNodeId, outList);

    const inList = incomingByNode.get(edge.toNodeId) ?? [];
    inList.push(edge);
    incomingByNode.set(edge.toNodeId, inList);
  }

  const isNamedEdge = (edge: OsmTopologyEdge) =>
    Boolean(
      edge.name &&
        edge.name !== 'Alpine Lift' &&
        edge.name !== 'Ski Run' &&
        edge.name !== 'Unnamed',
    );

  for (const node of nodes) {
    if (node.name) continue;
    const outEdges = outgoingByNode.get(node.id) ?? [];
    const inEdges = incomingByNode.get(node.id) ?? [];

    const liftBase = outEdges.find(
      (e) => e.kind === 'lift' && !e.id.endsWith(':rev') && isNamedEdge(e),
    );
    if (liftBase) {
      node.name = `${liftBase.name} Base`;
      continue;
    }

    const liftTop = inEdges.find(
      (e) => e.kind === 'lift' && !e.id.endsWith(':rev') && isNamedEdge(e),
    );
    if (liftTop) {
      node.name = `${liftTop.name} Top`;
      continue;
    }

    const namedPiste =
      outEdges.find((e) => e.kind === 'piste' && isNamedEdge(e)) ??
      inEdges.find((e) => e.kind === 'piste' && isNamedEdge(e));
    if (namedPiste) {
      node.name = `${namedPiste.name} (${node.elevationM} m)`;
      continue;
    }

    node.name = `Alpine Col (${node.elevationM} m)`;
  }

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

function getEdgeCost(edge: OsmTopologyEdge, preset: RoutePreset = 'fastest'): number {
  const base = edge.durationSec;
  if (preset === 'fastest') return base;

  let multiplier = 1;
  if (preset === 'cruiser') {
    if (edge.kind === 'lift') {
      if (edge.liftType === 't_bar') {
        multiplier *= 2.2;
      }
    } else {
      const diff = edge.difficulty ?? 'blue';
      if (diff === 'black' || diff === 'double_black' || diff === 'yellow') {
        multiplier *= 4.5;
      } else if ((diff === 'green' || diff === 'blue') && edge.groomed) {
        multiplier *= 0.82;
      }
      if (!edge.groomed) {
        multiplier *= 2.8;
      }
    }
  } else if (preset === 'steepest') {
    if (edge.kind === 'lift') {
      if (edge.liftType === 'gondola' || edge.liftType === 'cable_car') {
        multiplier *= 0.85;
      }
    } else {
      const diff = edge.difficulty ?? 'blue';
      if (diff === 'red' || diff === 'black' || diff === 'double_black') {
        multiplier *= 0.68;
      } else if (diff === 'green') {
        multiplier *= 1.9;
      }
    }
  }

  return Math.max(1, base * multiplier);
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

  const preset: RoutePreset = req.preset ?? 'fastest';
  const heuristicDivisor = preset === 'fastest' ? 14.0 : 20.0;

  const heuristic = (nodeId: string): number => {
    const n = graph.nodeMap.get(nodeId);
    if (!n) return 0;
    return haversineMeters(n.lng, n.lat, goal.lng, goal.lat) / heuristicDivisor;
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

      const tentativeG = (gScore.get(current) ?? Infinity) + getEdgeCost(edge, preset);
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

function buildRouteElevationProfile(
  graph: OsmTopologyGraph,
  path: OsmTopologyEdge[],
  totalDistanceM: number,
): RouteElevationSample[] {
  if (path.length === 0) return [];

  const targetTotalSamples = Math.min(80, Math.max(20, path.length * 6));
  const safeTotalDist = Math.max(1, totalDistanceM);

  // Allocate sample counts per step so total stays within 20..80
  const rawCounts = path.map((edge) =>
    Math.max(2, Math.round((edge.lengthM / safeTotalDist) * targetTotalSamples)),
  );
  let sumCounts = rawCounts.reduce((acc, n) => acc + n, 0);
  while (sumCounts > 80) {
    let maxIdx = 0;
    for (let i = 1; i < rawCounts.length; i++) {
      if (rawCounts[i] > rawCounts[maxIdx]) maxIdx = i;
    }
    if (rawCounts[maxIdx] <= 1) break;
    rawCounts[maxIdx] -= 1;
    sumCounts -= 1;
  }

  const samples: RouteElevationSample[] = [];
  let cumDistM = 0;

  path.forEach((edge, stepIndex) => {
    const fromNode = graph.nodeMap.get(edge.fromNodeId);
    const toNode = graph.nodeMap.get(edge.toNodeId);
    const fromElev = fromNode?.elevationM ?? 2000;
    const toElev = toNode?.elevationM ?? fromElev + edge.elevationDeltaM;
    const stepSamples = rawCounts[stepIndex] ?? 2;

    for (let i = 0; i < stepSamples; i++) {
      // Avoid duplicating exact boundary point between consecutive steps except first/last
      if (stepIndex > 0 && i === 0 && stepSamples > 1) continue;
      const t = stepSamples === 1 ? 1 : i / (stepSamples - 1);
      samples.push({
        distanceM: Math.round(cumDistM + t * edge.lengthM),
        elevationM: Math.round(fromElev + t * (toElev - fromElev)),
        kind: edge.kind,
        difficulty: edge.difficulty,
        stepIndex,
        slopeDeg: edge.slopeDeg,
      });
    }

    cumDistM += edge.lengthM;
  });

  return samples;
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
    elevationProfile: [],
    totalVerticalDropM: 0,
    totalVerticalClimbM: 0,
    maxSlopeDeg: 0,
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
  let totalVerticalClimbM = 0;
  let maxSlopeDeg = 0;
  const coordinates: [number, number][] = [];

  const steps: RouteStep[] = path.map((edge, idx) => {
    totalDurationSec += edge.durationSec;
    totalDistanceM += edge.lengthM;
    if (edge.elevationDeltaM < 0) {
      verticalDropM += Math.abs(edge.elevationDeltaM);
    } else if (edge.elevationDeltaM > 0) {
      totalVerticalClimbM += edge.elevationDeltaM;
    }
    if (edge.kind === 'piste' && edge.slopeDeg > maxSlopeDeg) {
      maxSlopeDeg = edge.slopeDeg;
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
    const nextEdge = idx < path.length - 1 ? path[idx + 1] : undefined;
    const nextHint = nextEdge
      ? nextEdge.kind === 'lift'
        ? `Ride ${nextEdge.name}`
        : `Ski ${nextEdge.name}`
      : undefined;

    return {
      edgeId: edge.id,
      kind: edge.kind,
      name: edge.name,
      number: edge.number,
      fromNodeId: edge.fromNodeId,
      fromName: fromNode?.name || (fromNode ? `Station (${fromNode.elevationM} m)` : 'Station'),
      toNodeId: edge.toNodeId,
      toName: toNode?.name || (toNode ? `Station (${toNode.elevationM} m)` : 'Station'),
      instruction,
      difficulty: edge.difficulty,
      liftType: edge.liftType,
      distanceM: edge.lengthM,
      durationSec: edge.durationSec,
      waitMin: 0,
      elevationDeltaM: edge.elevationDeltaM,
      coordinates: edge.coordinates,
      nextHint,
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

  const elevationProfile = buildRouteElevationProfile(graph, path, totalDistanceM);

  return {
    found: true,
    totalDurationSec,
    totalWaitMin: 0,
    totalDistanceM,
    verticalDropM,
    steps,
    coordinates,
    elevationProfile,
    totalVerticalDropM: verticalDropM,
    totalVerticalClimbM,
    maxSlopeDeg,
    reroutedAroundClosed,
  };
}

export function findMultiStopOsmRoute(
  graph: OsmTopologyGraph,
  request: Omit<LiveOsmRouteRequest, 'fromLngLat' | 'toLngLat'> & {
    waypoints: [number, number][];
  },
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
    elevationProfile: [],
    totalVerticalDropM: 0,
    totalVerticalClimbM: 0,
    maxSlopeDeg: 0,
  });

  if (request.waypoints.length < 2) {
    return emptyResult('At least 2 waypoints are required for a multi-stop route.');
  }

  const { waypoints, ...routePrefs } = request;
  if (waypoints.length === 2) {
    return findLiveOsmRoute(graph, {
      ...routePrefs,
      fromLngLat: waypoints[0],
      toLngLat: waypoints[1],
    });
  }

  const allSteps: RouteStep[] = [];
  const allCoordinates: [number, number][] = [];
  const allProfile: RouteElevationSample[] = [];
  const legBoundaries: number[] = [];
  const bypassedSet = new Set<string>();

  let totalDurationSec = 0;
  let totalWaitMin = 0;
  let totalDistanceM = 0;
  let verticalDropM = 0;
  let totalVerticalClimbM = 0;
  let maxSlopeDeg = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const leg = findLiveOsmRoute(graph, {
      ...routePrefs,
      fromLngLat: waypoints[i],
      toLngLat: waypoints[i + 1],
    });
    if (!leg.found) {
      return emptyResult(leg.reason ?? `No connected route for leg ${i + 1}.`);
    }

    if (i > 0) {
      legBoundaries.push(allSteps.length);
      if (allSteps.length > 0 && leg.steps.length > 0 && !allSteps[allSteps.length - 1].nextHint) {
        const nextStep = leg.steps[0];
        allSteps[allSteps.length - 1] = {
          ...allSteps[allSteps.length - 1],
          nextHint: nextStep.kind === 'lift' ? `Ride ${nextStep.name}` : `Ski ${nextStep.name}`,
        };
      }
    }

    const stepOffset = allSteps.length;
    allSteps.push(...leg.steps);

    for (const pt of leg.coordinates) {
      const prev = allCoordinates[allCoordinates.length - 1];
      if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
        allCoordinates.push(pt);
      }
    }

    for (const sample of leg.elevationProfile) {
      const dist = totalDistanceM + sample.distanceM;
      const lastSample = allProfile[allProfile.length - 1];
      if (i > 0 && lastSample && dist === lastSample.distanceM) {
        continue;
      }
      allProfile.push({
        ...sample,
        distanceM: dist,
        stepIndex: stepOffset + sample.stepIndex,
      });
    }

    totalDurationSec += leg.totalDurationSec;
    totalWaitMin += leg.totalWaitMin;
    totalDistanceM += leg.totalDistanceM;
    verticalDropM += leg.verticalDropM;
    totalVerticalClimbM += leg.totalVerticalClimbM;
    if (leg.maxSlopeDeg > maxSlopeDeg) {
      maxSlopeDeg = leg.maxSlopeDeg;
    }
    if (leg.reroutedAroundClosed) {
      for (const name of leg.reroutedAroundClosed) {
        bypassedSet.add(name);
      }
    }
  }

  return {
    found: true,
    totalDurationSec,
    totalWaitMin,
    totalDistanceM,
    verticalDropM,
    steps: allSteps,
    coordinates: allCoordinates,
    elevationProfile: allProfile,
    totalVerticalDropM: verticalDropM,
    totalVerticalClimbM,
    maxSlopeDeg,
    reroutedAroundClosed: bypassedSet.size > 0 ? Array.from(bypassedSet) : undefined,
    legBoundaries,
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
    elevationProfile: [],
    totalVerticalDropM: 0,
    totalVerticalClimbM: 0,
    maxSlopeDeg: 0,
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
      rendezvousName: candidateTarget.name || `Station (${candidateTarget.elevationM} m)`,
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
    rendezvousName: candidateTarget.name || `Station (${candidateTarget.elevationM} m)`,
    rendezvousLngLat: [candidateTarget.lng, candidateTarget.lat],
    selfEtaMin,
    friendEtaMin,
    waitBufferMin: Math.abs(selfEtaMin - friendEtaMin),
    route,
  };
}
