import {
  buildAlpinePisteCoordinates,
  buildLiftCableCoordinates,
  haversineMeters,
} from '../geo.js';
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
  cog_rail: 7.5,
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

const SWITCHBACK_INTENSITY_BY_DIFFICULTY: Record<PisteDifficulty, number> = {
  green: 1.15,
  blue: 1.05,
  red: 0.92,
  black: 0.76,
  double_black: 0.62,
  yellow: 0.84,
};

export function createLiftEdge(
  input: LiftInput,
  nodeMap: Map<string, MountainNode>,
): MountainEdge {
  const from = nodeMap.get(input.fromNodeId);
  const to = nodeMap.get(input.toNodeId);
  if (!from || !to) {
    throw new Error(`Missing node for lift ${input.id}: ${input.fromNodeId} to ${input.toNodeId}`);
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
    baseWaitMin:
      input.baseWaitMin ??
      (input.liftType === 'gondola' || input.liftType === 'cable_car' ? 5 : 3),
    closesAt: input.closesAt ?? '16:15',
    isCrossBorderReturn: input.isCrossBorderReturn,
    crossBorderPair: input.crossBorderPair,
    coordinates: buildLiftCableCoordinates(from.lng, from.lat, to.lng, to.lat, input.id),
  };
}

export function createPisteEdge(
  input: PisteInput,
  nodeMap: Map<string, MountainNode>,
): MountainEdge {
  const from = nodeMap.get(input.fromNodeId);
  const to = nodeMap.get(input.toNodeId);
  if (!from || !to) {
    throw new Error(`Missing node for piste ${input.id}: ${input.fromNodeId} to ${input.toNodeId}`);
  }
  const horiz = haversineMeters(from.lng, from.lat, to.lng, to.lat);
  const dz = Math.abs(to.elevationM - from.elevationM);
  const curveFactor = 1.22;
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
    coordinates: buildAlpinePisteCoordinates(from.lng, from.lat, to.lng, to.lat, {
      seedKey: input.id,
      curveOffset: input.curveOffset,
      switchbackIntensity: SWITCHBACK_INTENSITY_BY_DIFFICULTY[input.difficulty] ?? 1.0,
    }),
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
  crossBorderReturnPair?: string;
  mainGondolaName?: string;
  summitLiftName?: string;
  signatureRunName?: string;
  hutName?: string;
}

function resolveCrossBorderReturnPair(seed: ProceduralResortSeed): string | undefined {
  if (!seed.isCrossBorder) return undefined;
  if (seed.crossBorderReturnPair) return seed.crossBorderReturnPair;
  if (seed.crossBorderLabel?.includes('France') && seed.crossBorderLabel?.includes('Switzerland')) {
    return 'Switzerland to France';
  }
  if (seed.crossBorderLabel?.includes('Austria') && seed.crossBorderLabel?.includes('Switzerland')) {
    return 'Switzerland to Austria';
  }
  return 'Cross-Border Valley Return';
}

export function buildProceduralResortGraph(seed: ProceduralResortSeed, index: number): ResortGraph {
  const [cLng, cLat] = seed.center;
  const baseEl = seed.baseElevationM;
  const sumEl = seed.summitElevationM;
  const span = Math.max(300, sumEl - baseEl);

  const beginnerEl = Math.round(baseEl + span * 0.14);
  const westBaseEl = Math.round(baseEl + span * 0.08);
  const midEl = Math.round(baseEl + span * 0.42);
  const hutEl = Math.round(baseEl + span * 0.49);
  const westLodgeEl = Math.round(baseEl + span * 0.54);
  const ridgeEl = Math.round(baseEl + span * 0.76);
  const bowlMidEl = Math.round(baseEl + span * 0.66);
  const eastBaseEl = Math.round(baseEl + span * 0.34);
  const eastSaddleEl = Math.round(baseEl + span * 0.71);

  const nodes: MountainNode[] = [
    {
      id: `${seed.id}-base`,
      name: `${seed.name} Base Village`,
      kind: 'village',
      sector: 'Base',
      lng: Number((cLng - 0.013).toFixed(5)),
      lat: Number((cLat - 0.015).toFixed(5)),
      elevationM: baseEl,
    },
    {
      id: `${seed.id}-beginner`,
      name: `${seed.name} Learning Meadow`,
      kind: 'junction',
      sector: 'Base',
      lng: Number((cLng - 0.006).toFixed(5)),
      lat: Number((cLat - 0.012).toFixed(5)),
      elevationM: beginnerEl,
    },
    {
      id: `${seed.id}-west-base`,
      name: 'West Creek Station',
      kind: 'lift_base',
      sector: 'Base',
      lng: Number((cLng - 0.022).toFixed(5)),
      lat: Number((cLat - 0.008).toFixed(5)),
      elevationM: westBaseEl,
    },
    {
      id: `${seed.id}-mid`,
      name: 'Mid-Mountain Lodge',
      kind: 'junction',
      sector: 'Mid-Mountain',
      lng: Number((cLng - 0.004).toFixed(5)),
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
      elevationM: hutEl,
    },
    {
      id: `${seed.id}-west-lodge`,
      name: 'Timberline Panorama Bistro',
      kind: 'hut',
      sector: 'Mid-Mountain',
      lng: Number((cLng - 0.016).toFixed(5)),
      lat: Number((cLat + 0.003).toFixed(5)),
      elevationM: westLodgeEl,
    },
    {
      id: `${seed.id}-ridge`,
      name: 'Alpine Ridge',
      kind: 'lift_top',
      sector: 'Upper Bowl',
      lng: Number((cLng + 0.003).toFixed(5)),
      lat: Number((cLat + 0.007).toFixed(5)),
      elevationM: ridgeEl,
    },
    {
      id: `${seed.id}-bowl-mid`,
      name: 'High Bowl Bench',
      kind: 'junction',
      sector: 'Upper Bowl',
      lng: Number((cLng - 0.006).toFixed(5)),
      lat: Number((cLat + 0.009).toFixed(5)),
      elevationM: bowlMidEl,
    },
    {
      id: `${seed.id}-east-base`,
      name: seed.isCrossBorder ? 'Border Valley Station' : 'East Valley Station',
      kind: 'lift_base',
      sector: 'East Bowl',
      lng: Number((cLng + 0.024).toFixed(5)),
      lat: Number((cLat - 0.002).toFixed(5)),
      elevationM: eastBaseEl,
      isCrossBorder: seed.isCrossBorder,
    },
    {
      id: `${seed.id}-east`,
      name: seed.isCrossBorder ? 'Border Saddle Terrace' : 'East Bowl Saddle',
      kind: 'hut',
      sector: 'East Bowl',
      lng: Number((cLng + 0.017).toFixed(5)),
      lat: Number((cLat + 0.006).toFixed(5)),
      elevationM: eastSaddleEl,
      isCrossBorder: seed.isCrossBorder,
    },
    {
      id: `${seed.id}-summit`,
      name: `${seed.name} Summit`,
      kind: 'summit',
      sector: 'Upper Bowl',
      lng: Number((cLng + 0.009).toFixed(5)),
      lat: Number((cLat + 0.017).toFixed(5)),
      elevationM: sumEl,
    },
  ];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const mainGondola = seed.mainGondolaName ?? `${seed.name} Express Gondola`;
  const summitLift = seed.summitLiftName ?? 'Summit Express';
  const sigRun = seed.signatureRunName ?? 'Summit Panorama';
  const crossBorderPair = resolveCrossBorderReturnPair(seed);

  // Exact 18 lifts/pistes (7 lifts + 11 pistes) across 4 sectors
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
        id: `${seed.id}-lift-meadow`,
        name: 'Learning Meadow Quad',
        fromNodeId: `${seed.id}-base`,
        toNodeId: `${seed.id}-beginner`,
        sector: 'Base',
        liftType: 'chairlift',
        baseWaitMin: 2,
        closesAt: '16:30',
      },
      nodeMap,
    ),
    createLiftEdge(
      {
        id: `${seed.id}-lift-west`,
        name: 'Timberline Express',
        fromNodeId: `${seed.id}-west-base`,
        toNodeId: `${seed.id}-west-lodge`,
        sector: 'Mid-Mountain',
        liftType: 'chairlift',
        baseWaitMin: 3,
        closesAt: '16:15',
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
        id: `${seed.id}-lift-bowl`,
        name: 'High Bowl Express',
        fromNodeId: `${seed.id}-mid`,
        toNodeId: `${seed.id}-bowl-mid`,
        sector: 'Upper Bowl',
        liftType: index % 4 === 0 ? 't_bar' : 'chairlift',
        baseWaitMin: 3,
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
        sector: 'Upper Bowl',
        liftType: index % 3 === 0 ? 'cable_car' : 'chairlift',
        baseWaitMin: 5,
        closesAt: '15:45',
      },
      nodeMap,
    ),
    createLiftEdge(
      {
        id: `${seed.id}-lift-east`,
        name: seed.isCrossBorder ? 'Border Saddle Return Gondola' : 'East Bowl Gondola',
        fromNodeId: `${seed.id}-east-base`,
        toNodeId: `${seed.id}-east`,
        sector: 'East Bowl',
        liftType: 'gondola',
        baseWaitMin: 4,
        closesAt: seed.isCrossBorder ? '15:35' : '16:00',
        isCrossBorderReturn: seed.isCrossBorder,
        crossBorderPair,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-beginner-green`,
        name: 'Park Meadow Green',
        number: '1',
        fromNodeId: `${seed.id}-beginner`,
        toNodeId: `${seed.id}-base`,
        sector: 'Base',
        difficulty: 'green',
        curveOffset: 0.0009,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-home-green`,
        name: 'Meadow Cruiser',
        number: '2',
        fromNodeId: `${seed.id}-mid`,
        toNodeId: `${seed.id}-beginner`,
        sector: 'Base',
        difficulty: 'green',
        curveOffset: 0.0014,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-west-blue`,
        name: 'Creekside Blue',
        number: '3',
        fromNodeId: `${seed.id}-west-lodge`,
        toNodeId: `${seed.id}-west-base`,
        sector: 'Mid-Mountain',
        difficulty: 'blue',
        curveOffset: -0.0013,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-west-return`,
        name: 'Village Glide',
        number: '3B',
        fromNodeId: `${seed.id}-west-base`,
        toNodeId: `${seed.id}-base`,
        sector: 'Base',
        difficulty: 'green',
        curveOffset: 0.001,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-ridge-west`,
        name: 'Timberline Traverse',
        number: '6',
        fromNodeId: `${seed.id}-ridge`,
        toNodeId: `${seed.id}-west-lodge`,
        sector: 'Mid-Mountain',
        difficulty: 'blue',
        curveOffset: -0.0012,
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
        curveOffset: 0.0012,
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
        id: `${seed.id}-piste-bowl-chute`,
        name: 'High Bowl Chute',
        number: '19',
        fromNodeId: `${seed.id}-bowl-mid`,
        toNodeId: `${seed.id}-mid`,
        sector: 'Upper Bowl',
        difficulty: index % 2 === 0 ? 'black' : 'double_black',
        curveOffset: -0.0014,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-summit-ridge`,
        name: sigRun,
        number: '12',
        fromNodeId: `${seed.id}-summit`,
        toNodeId: `${seed.id}-ridge`,
        sector: 'Upper Bowl',
        difficulty: 'red',
        curveOffset: 0.0015,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-summit-east`,
        name: seed.isCrossBorder ? 'Border Glacier Descent' : 'East Bowl Run',
        number: '24',
        fromNodeId: `${seed.id}-summit`,
        toNodeId: `${seed.id}-east-base`,
        sector: 'East Bowl',
        difficulty: index % 3 === 0 ? 'yellow' : 'red',
        curveOffset: 0.0018,
      },
      nodeMap,
    ),
    createPisteEdge(
      {
        id: `${seed.id}-piste-east-hut`,
        name: 'Saddle Panorama',
        number: '8',
        fromNodeId: `${seed.id}-east`,
        toNodeId: `${seed.id}-hut`,
        sector: 'East Bowl',
        difficulty: 'blue',
        curveOffset: -0.0015,
      },
      nodeMap,
    ),
  ];

  const hutNode = nodeMap.get(`${seed.id}-hut`)!;
  const westLodgeNode = nodeMap.get(`${seed.id}-west-lodge`)!;
  const eastNode = nodeMap.get(`${seed.id}-east`)!;
  const midNode = nodeMap.get(`${seed.id}-mid`)!;
  const ridgeNode = nodeMap.get(`${seed.id}-ridge`)!;
  const summitNode = nodeMap.get(`${seed.id}-summit`)!;

  const pois: MountainPoi[] = [
    {
      id: `${seed.id}-poi-hut`,
      name: hutNode.name,
      kind: 'restaurant',
      sector: 'Mid-Mountain',
      nodeId: hutNode.id,
      lng: hutNode.lng,
      lat: hutNode.lat,
      elevationM: hutNode.elevationM,
      hours: '09:00-16:15',
      isOpenNow: true,
      dietaryTags: ['vegan', 'vegetarian', 'gluten_free', 'walk_in_friendly'] as DietaryTag[],
      pedestrianAccessible: true,
      specialtyDish: 'Roasted Root Vegetable & Quinoa Alpine Bowl',
      summary: 'Gondola-accessible sun terrace with plant-based bowls, gluten-free soup, and walk-in seating.',
    },
    {
      id: `${seed.id}-poi-bistro`,
      name: westLodgeNode.name,
      kind: 'restaurant',
      sector: 'Mid-Mountain',
      nodeId: westLodgeNode.id,
      lng: westLodgeNode.lng,
      lat: westLodgeNode.lat,
      elevationM: westLodgeNode.elevationM,
      hours: '11:00-15:30',
      isOpenNow: true,
      dietaryTags: ['vegetarian', 'gluten_free'] as DietaryTag[],
      pedestrianAccessible: false,
      specialtyDish: 'Mountain Herb Polenta & Aged Cheese Fondue (Reservations)',
      summary: 'Table-service timber chalet on Creekside Blue; reservations recommended for lunch.',
    },
    {
      id: `${seed.id}-poi-saddle`,
      name: seed.isCrossBorder ? `${seed.name} Border Saddle Café` : `${seed.name} Saddle Sun Deck`,
      kind: 'restaurant',
      sector: 'East Bowl',
      nodeId: eastNode.id,
      lng: eastNode.lng,
      lat: eastNode.lat,
      elevationM: eastNode.elevationM,
      hours: '09:30-15:45',
      isOpenNow: true,
      dietaryTags: ['vegetarian', 'walk_in_friendly'] as DietaryTag[],
      pedestrianAccessible: true,
      specialtyDish: 'Artisan Barley Soup Kettle & Warm Apple Strudel',
      summary: 'Panoramic gondola-top espresso bar and walk-in deck overlooking the eastern bowl.',
    },
    {
      id: `${seed.id}-poi-wc-mid`,
      name: 'Mid-Mountain Station Restrooms',
      kind: 'restroom',
      sector: 'Mid-Mountain',
      nodeId: midNode.id,
      lng: midNode.lng,
      lat: midNode.lat,
      elevationM: midNode.elevationM,
      hours: '08:30-16:45',
      isOpenNow: true,
      dietaryTags: [],
      pedestrianAccessible: true,
      summary: 'Heated gondola terminal restrooms, water refill station, and boot warmers.',
    },
    {
      id: `${seed.id}-poi-wc-ridge`,
      name: 'Alpine Ridge Summit WC',
      kind: 'restroom',
      sector: 'Upper Bowl',
      nodeId: ridgeNode.id,
      lng: ridgeNode.lng,
      lat: ridgeNode.lat,
      elevationM: ridgeNode.elevationM,
      hours: '08:45-16:00',
      isOpenNow: true,
      dietaryTags: [],
      pedestrianAccessible: false,
      summary: 'Upper bowl lift-top public restrooms adjacent to ski patrol.',
    },
    {
      id: `${seed.id}-poi-patrol`,
      name: `${seed.name} Ski Patrol`,
      kind: 'patrol',
      sector: 'Upper Bowl',
      nodeId: ridgeNode.id,
      lng: ridgeNode.lng,
      lat: ridgeNode.lat,
      elevationM: ridgeNode.elevationM,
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
      sector: 'Upper Bowl',
      nodeId: summitNode.id,
      lng: summitNode.lng,
      lat: summitNode.lat,
      elevationM: summitNode.elevationM,
      hours: '08:30-16:00',
      isOpenNow: true,
      dietaryTags: [],
      pedestrianAccessible: true,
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
      sector: 'Mid-Mountain',
      summitTempC: -5 - (index % 4),
      baseTempC: -1 - (index % 3),
      windKmh: 17 + (index % 12),
      windDirection: 'W',
      visibilityKm: 16,
      snowDepthCm: 185 + (index % 60),
      newSnow24hCm: 11 + (index % 16),
      avalancheLevel: 2,
    },
    {
      sector: 'Upper Bowl',
      summitTempC: -9 - (index % 5),
      baseTempC: -3,
      windKmh: 24 + (index % 16),
      windDirection: 'W',
      visibilityKm: 12,
      snowDepthCm: 230 + (index % 70),
      newSnow24hCm: 14 + (index % 18),
      avalancheLevel: 3,
    },
    {
      sector: 'East Bowl',
      summitTempC: -7 - (index % 4),
      baseTempC: -2,
      windKmh: 20 + (index % 14),
      windDirection: 'NW',
      visibilityKm: 15,
      snowDepthCm: 205 + (index % 65),
      newSnow24hCm: 12 + (index % 15),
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
      id: `${seed.id}-cam-mid`,
      name: `${seed.name} Mid-Mountain`,
      sector: 'Mid-Mountain',
      elevationM: midEl,
      visibility: 'Clear',
      windKmh: 16,
      tempC: -4,
      updatedAt: '3m ago',
      skyHue: '#60a5fa',
    },
    {
      id: `${seed.id}-cam-summit`,
      name: `${seed.name} Summit`,
      sector: 'Upper Bowl',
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
    packSizeKb: 220 + (index % 110),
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
        lng: summitNode.lng,
        lat: summitNode.lat,
        elevationM: sumEl,
      },
    ],
  };
}
