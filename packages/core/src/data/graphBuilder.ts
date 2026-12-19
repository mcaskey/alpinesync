import { buildCurvedCoordinates, haversineMeters } from '../geo.js';
import type {
  DietaryTag,
  LiftType,
  MountainEdge,
  MountainNode,
  MountainPoi,
  OpsStatus,
  PisteDifficulty,
  ResortGraph,
  ResortSummary,
  WeatherSector,
  WebcamFeed,
} from '../types.js';

export interface NodeInput {
  id: string;
  name: string;
  kind: MountainNode['kind'];
  sector: string;
  lng: number;
  lat: number;
  elevationM: number;
  isCrossBorder?: boolean;
}

export interface LiftInput {
  id: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  sector: string;
  liftType: LiftType;
  status?: OpsStatus;
  durationSec?: number;
  baseWaitMin?: number;
  closesAt?: string;
  isCrossBorderReturn?: boolean;
  crossBorderPair?: string;
}

export interface PisteInput {
  id: string;
  name: string;
  number?: string;
  fromNodeId: string;
  toNodeId: string;
  sector: string;
  difficulty: PisteDifficulty;
  status?: OpsStatus;
  durationSec?: number;
  curveOffset?: number;
}

const LIFT_SPEED_MPS: Record<LiftType, number> = {
  cable_car: 10.0,
  funicular: 9.0,
  gondola: 6.0,
  chairlift: 5.0,
  t_bar: 3.2,
  magic_carpet: 1.2,
};

const PISTE_SPEED_MPS: Record<PisteDifficulty, number> = {
  green: 6.5,
  blue: 8.5,
  red: 10.0,
  black: 9.0,
  double_black: 7.5,
  yellow: 7.0,
};

export function createLiftEdge(
  input: LiftInput,
  nodeMap: Map<string, MountainNode>,
): MountainEdge {
  const from = nodeMap.get(input.fromNodeId);
  const to = nodeMap.get(input.toNodeId);
  if (!from || !to) {
    throw new Error(`Missing node for lift ${input.id}: ${input.fromNodeId} -> ${input.toNodeId}`);
  }
  const horiz = haversineMeters(from.lng, from.lat, to.lng, to.lat);
  const dz = to.elevationM - from.elevationM;
  const lengthM = Math.max(120, Math.round(Math.hypot(horiz, dz)));
  const speed = LIFT_SPEED_MPS[input.liftType] ?? 5.0;
  const durationSec = input.durationSec ?? Math.max(90, Math.round(lengthM / speed));

  return {
    id: input.id,
    kind: 'lift',
    name: input.name,
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    sector: input.sector,
    liftType: input.liftType,
    status: input.status ?? 'open',
    lengthM,
    durationSec,
    baseWaitMin: input.baseWaitMin ?? (input.liftType === 'gondola' || input.liftType === 'cable_car' ? 5 : 3),
    closesAt: input.closesAt ?? '16:15',
    isCrossBorderReturn: input.isCrossBorderReturn,
    crossBorderPair: input.crossBorderPair,
    coordinates: buildCurvedCoordinates(from.lng, from.lat, to.lng, to.lat, 0, 1),
  };
}

export function createPisteEdge(
  input: PisteInput,
  nodeMap: Map<string, MountainNode>,
): MountainEdge {
  const from = nodeMap.get(input.fromNodeId);
  const to = nodeMap.get(input.toNodeId);
  if (!from || !to) {
    throw new Error(`Missing node for piste ${input.id}: ${input.fromNodeId} -> ${input.toNodeId}`);
  }
  const horiz = haversineMeters(from.lng, from.lat, to.lng, to.lat);
  const dz = Math.abs(to.elevationM - from.elevationM);
  const curveFactor = 1.18;
  const lengthM = Math.max(180, Math.round(Math.hypot(horiz, dz) * curveFactor));
  const speed = PISTE_SPEED_MPS[input.difficulty] ?? 8.5;
  const durationSec = input.durationSec ?? Math.max(90, Math.round(lengthM / speed));

  return {
    id: input.id,
    kind: 'piste',
    name: input.name,
    number: input.number,
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    sector: input.sector,
    difficulty: input.difficulty,
    status: input.status ?? 'open',
    lengthM,
    durationSec,
    coordinates: buildCurvedCoordinates(
      from.lng,
      from.lat,
      to.lng,
      to.lat,
      input.curveOffset ?? 0.0012,
      4,
    ),
  };
}

export interface ProceduralResortSeed {
  id: string;
  name: string;
  region: string;
  country: string;
  continent: 'NA' | 'EU';
  center: [number, number];
  baseElevationM: number;
  summitElevationM: number;
  patrolPhone: string;
  airRescuePhone?: string;
  timezone: string;
  isCrossBorder?: boolean;
  crossBorderLabel?: string;
  mainGondolaName?: string;
  summitLiftName?: string;
  signatureRunName?: string;
  hutName?: string;
}

export function buildProceduralResortGraph(seed: ProceduralResortSeed, index: number): ResortGraph {
  const [cLng, cLat] = seed.center;
  const baseEl = seed.baseElevationM;
  const sumEl = seed.summitElevationM;
  const midEl = Math.round(baseEl + (sumEl - baseEl) * 0.42);
  const ridgeEl = Math.round(baseEl + (sumEl - baseEl) * 0.72);
  const eastEl = Math.round(baseEl + (sumEl - baseEl) * 0.65);

  const nodes: MountainNode[] = [
    {
      id: `${seed.id}-base`,
      name: `${seed.name} Base Village`,
      kind: 'village',
      sector: 'Base',
      lng: Number((cLng - 0.012).toFixed(5)),
      lat: Number((cLat - 0.012).toFixed(5)),
      elevationM: baseEl,
    },
    {
      id: `${seed.id}-mid`,
      name: 'Mid-Mountain Lodge',
      kind: 'junction',
      sector: 'Mid-Mountain',
      lng: Number((cLng - 0.003).toFixed(5)),
      lat: Number((cLat - 0.003).toFixed(5)),
      elevationM: midEl,
    },
    {
      id: `${seed.id}-hut`,
      name: seed.hutName ?? `${seed.name} Alpine Hut`,
      kind: 'hut',
      sector: 'Mid-Mountain',
      lng: Number((cLng + 0.005).toFixed(5)),
      lat: Number((cLat - 0.005).toFixed(5)),
      elevationM: Math.round(midEl + (ridgeEl - midEl) * 0.3),
    },
    {
      id: `${seed.id}-ridge`,
      name: 'Alpine Ridge',
      kind: 'lift_top',
      sector: 'Upper Bowl',
      lng: Number((cLng + 0.004).toFixed(5)),
      lat: Number((cLat + 0.006).toFixed(5)),
      elevationM: ridgeEl,
    },
    {
      id: `${seed.id}-east`,
      name: 'East Bowl Saddle',
      kind: 'junction',
      sector: 'East Bowl',
      lng: Number((cLng + 0.015).toFixed(5)),
      lat: Number((cLat + 0.002).toFixed(5)),
      elevationM: eastEl,
    },
    {
      id: `${seed.id}-summit`,
      name: `${seed.name} Summit`,
      kind: 'summit',
      sector: 'Summit',
      lng: Number((cLng + 0.010).toFixed(5)),
      lat: Number((cLat + 0.014).toFixed(5)),
      elevationM: sumEl,
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const mainGondola = seed.mainGondolaName ?? `${seed.name} Express Gondola`;
  const summitLift = seed.summitLiftName ?? 'Summit Express';
  const sigRun = seed.signatureRunName ?? 'Summit Panorama';

  const edges: MountainEdge[] = [
    createLiftEdge(
      {
        id: `${seed.id}-lift-main`,
        name: mainGondola,
        fromNodeId: `${seed.id}-base`,
        toNodeId: `${seed.id}-mid`,
        sector: 'Base',
        liftType: 'gondola',
        baseWaitMin: 4 + (index % 4),
        closesAt: '16:30',
      },
      nodeMap,
    ),
    createLiftEdge(
      {
        id: `${seed.id}-lift-ridge`,
        name: 'Ridge Quad',
        fromNodeId: `${seed.id}-mid`,
        toNodeId: `${seed.id}-ridge`,
        sector: 'Mid-Mountain',
        liftType: 'chairlift',
        baseWaitMin: 3 + (index % 3),
        closesAt: '16:15',
      },
      nodeMap,
    ),
    createLiftEdge(
      {
        id: `${seed.id}-lift-east`,
        name: 'East Bowl Chair',
        fromNodeId: `${seed.id}-hut`,
        toNodeId: `${seed.id}-east`,
        sector: 'East Bowl',
        liftType: 'chairlift',
        baseWaitMin: 2,
        closesAt: '16:00',
      },
      nodeMap,
    ),
    createLiftEdge(
      {
        id: `${seed.id}-lift-summit`,
        name: summitLift,
        fromNodeId: `${seed.id}-ridge`,
        toNodeId: `${seed.id}-summit`,
        sector: 'Summit',
        liftType: index % 3 === 0 ? 't_bar' : 'chairlift',
        baseWaitMin: 5,
        closesAt: '15:45',
      },
      nodeMap,
    ),
    createLiftEdge(
      {
        id: `${seed.id}-lift-east-summit`,
        name: 'Glacier Link T-Bar',
        fromNodeId: `${seed.id}-east`,
        toNodeId: `${seed.id}-summit`,
        sector: 'Summit',
        liftType: 't_bar',
        baseWaitMin: 4,
        closesAt: '15:45',
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-home-green`,
        name: 'Meadow Cruiser',
        number: '1',
        fromNodeId: `${seed.id}-mid`,
        toNodeId: `${seed.id}-base`,
        sector: 'Base',
        difficulty: 'green',
        curveOffset: 0.0014,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-hut-blue`,
        name: 'Timberline Blue',
        number: '4',
        fromNodeId: `${seed.id}-ridge`,
        toNodeId: `${seed.id}-hut`,
        sector: 'Mid-Mountain',
        difficulty: 'blue',
        curveOffset: -0.0012,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-hut-mid`,
        name: 'Lodge Connector',
        number: '5',
        fromNodeId: `${seed.id}-hut`,
        toNodeId: `${seed.id}-mid`,
        sector: 'Mid-Mountain',
        difficulty: 'blue',
        curveOffset: 0.0008,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-ridge-mid`,
        name: sigRun,
        number: '12',
        fromNodeId: `${seed.id}-ridge`,
        toNodeId: `${seed.id}-mid`,
        sector: 'Upper Bowl',
        difficulty: 'red',
        curveOffset: 0.0016,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-summit-ridge`,
        name: 'Apex Bowl',
        number: '21',
        fromNodeId: `${seed.id}-summit`,
        toNodeId: `${seed.id}-ridge`,
        sector: 'Summit',
        difficulty: 'black',
        curveOffset: -0.0015,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-summit-east`,
        name: 'East Chute',
        number: '28',
        fromNodeId: `${seed.id}-summit`,
        toNodeId: `${seed.id}-east`,
        sector: 'East Bowl',
        difficulty: 'double_black',
        curveOffset: 0.0018,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-east-base`,
        name: 'Valley Return',
        number: '8',
        fromNodeId: `${seed.id}-east`,
        toNodeId: `${seed.id}-base`,
        sector: 'East Bowl',
        difficulty: 'blue',
        curveOffset: -0.002,
      },
      nodeMap,
    ),
  ];

  const pois: MountainPoi[] = [
    {
      id: `${seed.id}-poi-hut`,
      name: seed.hutName ?? `${seed.name} Alpine Hut`,
      kind: 'restaurant',
      sector: 'Mid-Mountain',
      nodeId: `${seed.id}-hut`,
      lng: nodes[2].lng,
      lat: nodes[2].lat,
      elevationM: nodes[2].elevationM,
      hours: '09:00-16:00',
      isOpenNow: true,
      dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'] as DietaryTag[],
      summary: 'Sun terrace mountain hut with plant-based bowls, gluten-free soup, and walk-in seating.',
    },
    {
      id: `${seed.id}-poi-patrol`,
      name: `${seed.name} Ski Patrol`,
      kind: 'patrol',
      sector: 'Upper Bowl',
      nodeId: `${seed.id}-ridge`,
      lng: nodes[3].lng,
      lat: nodes[3].lat,
      elevationM: nodes[3].elevationM,
      hours: '08:30-17:00',
      isOpenNow: true,
      phone: seed.patrolPhone,
      dietaryTags: [],
      summary: 'On-mountain ski patrol first-aid and emergency dispatch.',
    },
    {
      id: `${seed.id}-poi-view`,
      name: `${seed.name} Summit Overlook`,
      kind: 'viewpoint',
      sector: 'Summit',
      nodeId: `${seed.id}-summit`,
      lng: nodes[5].lng,
      lat: nodes[5].lat,
      elevationM: nodes[5].elevationM,
      hours: '08:30-16:00',
      isOpenNow: true,
      dietaryTags: [],
      summary: '360-degree alpine panorama deck.',
    },
  ];

  const weather: WeatherSector[] = [
    {
      sector: 'Base',
      summitTempC: -3 - (index % 4),
      baseTempC: 1 - (index % 3),
      windKmh: 12 + (index % 10),
      windDirection: 'NW',
      visibilityKm: 18,
      snowDepthCm: 145 + (index % 50),
      newSnow24hCm: 8 + (index % 14),
      avalancheLevel: 2,
    },
    {
      sector: 'Summit',
      summitTempC: -9 - (index % 5),
      baseTempC: -2,
      windKmh: 24 + (index % 16),
      windDirection: 'W',
      visibilityKm: 12,
      snowDepthCm: 230 + (index % 70),
      newSnow24hCm: 14 + (index % 18),
      avalancheLevel: 3,
    },
  ];

  const webcams: WebcamFeed[] = [
    {
      id: `${seed.id}-cam-base`,
      name: `${seed.name} Base`,
      sector: 'Base',
      elevationM: baseEl,
      visibility: 'Clear',
      windKmh: 11,
      tempC: 0,
      updatedAt: '5m ago',
      skyHue: '#7dd3fc',
    },
    {
      id: `${seed.id}-cam-summit`,
      name: `${seed.name} Summit`,
      sector: 'Summit',
      elevationM: sumEl,
      visibility: index % 4 === 0 ? 'Partly Cloudy' : 'Clear',
      windKmh: 26,
      tempC: -9,
      updatedAt: '2m ago',
      skyHue: '#38bdf8',
    },
  ];

  const lngs = nodes.map((n) => n.lng);
  const lats = nodes.map((n) => n.lat);
  const liftCount = edges.filter((e) => e.kind === 'lift').length;
  const pisteCount = edges.filter((e) => e.kind === 'piste').length;

  const summary: ResortSummary = {
    id: seed.id,
    name: seed.name,
    region: seed.region,
    country: seed.country,
    continent: seed.continent,
    center: seed.center,
    bounds: [
      Math.min(...lngs) - 0.01,
      Math.min(...lats) - 0.01,
      Math.max(...lngs) + 0.01,
      Math.max(...lats) + 0.01,
    ],
    baseElevationM: baseEl,
    summitElevationM: sumEl,
    patrolPhone: seed.patrolPhone,
    airRescuePhone: seed.airRescuePhone,
    timezone: seed.timezone,
    isCrossBorder: seed.isCrossBorder,
    crossBorderLabel: seed.crossBorderLabel,
    liftCount,
    pisteCount,
    packSizeKb: 180 + (index % 90),
  };

  return {
    summary,
    nodes,
    edges,
    pois,
    webcams,
    weather,
    peaks: [
      {
        name: `${seed.name} Peak`,
        lng: nodes[5].lng,
        lat: nodes[5].lat,
        elevationM: sumEl,
      },
    ],
  };
}
