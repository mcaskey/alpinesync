import type { MountainEdge, MountainNode, PisteDifficulty } from '@alpinesync/core';

export type PowderTier = 'prime' | 'likely' | 'stash' | 'firm';

export interface PowderRunCandidate {
  edgeId: string;
  name: string;
  difficulty: PisteDifficulty | string;
  groomed: boolean;
  slopeDeg: number;
  aspectDeg: number;
  aspectCardinal: string;
  topElevationM: number;
  verticalDropM: number;
  lengthM: number;
  score: number;
  tier: PowderTier;
  isFreshSnowWindow: boolean;
  reasons: string[];
  coordinates: [number, number][];
  center: [number, number];
}

export interface AttractionMapItem {
  id: string;
  title: string;
  category: string;
  visibility: string;
  lat: number;
  lng: number;
  elevation_m: number;
  kicker_size?: string | null;
  snow_condition?: string | null;
  chat_enabled: boolean;
}

export interface PowderWeatherInput {
  freezingLevelM?: number | null;
  snowfall24hCm?: number;
  snowfall7dCm?: number;
  windDirectionDeg?: number | null;
  windSpeedKmh?: number | null;
  summit?: {
    windDirectionDeg?: number | null;
    windSpeedKmh?: number | null;
  } | null;
}

export interface PowderScoreInput {
  difficulty?: PisteDifficulty | string;
  groomed?: boolean;
  slopeDeg: number;
  aspectDeg: number;
  topElevationM: number;
  mountainLat: number;
  weather?: PowderWeatherInput | null;
}

export interface PowderScoreResult {
  score: number;
  tier: PowderTier;
  aspectCardinal: string;
  isFreshSnowWindow: boolean;
  reasons: string[];
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function aspectToCardinal(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return CARDINALS[idx];
}

export function computeRunAspectDeg(coordinates: [number, number][]): number {
  if (coordinates.length < 2) return 0;
  const [lng1, lat1] = coordinates[0];
  const [lng2, lat2] = coordinates[coordinates.length - 1];
  const toRad = (d: number) => (d * Math.PI) / 180;
  const lat1Rad = toRad(lat1);
  const lat2Rad = toRad(lat2);
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(lat2Rad);
  const x =
    Math.cos(lat1Rad) * Math.sin(lat2Rad) -
    Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function scoreToPowderTier(score: number): PowderTier {
  if (score >= 72) return 'prime';
  if (score >= 52) return 'likely';
  if (score >= 36) return 'stash';
  return 'firm';
}

export function scorePowderPotential(input: PowderScoreInput): PowderScoreResult {
  const reasons: string[] = [];
  let score = 0;

  const difficulty = input.difficulty ?? 'blue';
  const groomed = input.groomed ?? difficulty !== 'yellow';
  const aspectCardinal = aspectToCardinal(input.aspectDeg);

  // 1. Ungroomed / freeride / backcountry
  if (!groomed || difficulty === 'yellow') {
    score += 32;
    reasons.push('Ungroomed / freeride terrain');
  } else if (difficulty === 'black' || difficulty === 'double_black') {
    score += 18;
    reasons.push('Steep black-diamond pitch');
  } else if (difficulty === 'red') {
    score += 10;
    reasons.push('Advanced red terrain');
  } else if (difficulty === 'blue') {
    score += 4;
  }

  // 2. Pitch sweet spot
  if (input.slopeDeg >= 22 && input.slopeDeg <= 35) {
    score += 20;
    reasons.push('Optimal 22-35° powder pitch');
  } else if (
    (input.slopeDeg >= 16 && input.slopeDeg < 22) ||
    (input.slopeDeg > 35 && input.slopeDeg <= 42)
  ) {
    score += 12;
    reasons.push('Good powder pitch');
  }
  if (input.slopeDeg >= 30) {
    reasons.push('30°+ avalanche terrain');
  }

  // 3. Freezing level preservation
  const freezingLevelM = input.weather?.freezingLevelM;
  if (typeof freezingLevelM === 'number' && Number.isFinite(freezingLevelM)) {
    if (input.topElevationM >= freezingLevelM + 300) {
      score += 20;
      reasons.push('Cold snow well above freezing level');
    } else if (input.topElevationM >= freezingLevelM) {
      score += 12;
      reasons.push('Above freezing level');
    }
  }

  // 4. Polar-shaded aspect + leeward wind loading
  const isNorthernHemisphere = input.mountainLat >= 0;
  const polarAspects = isNorthernHemisphere ? ['N', 'NE', 'NW'] : ['S', 'SE', 'SW'];
  if (polarAspects.includes(aspectCardinal)) {
    score += 10;
    reasons.push(
      isNorthernHemisphere ? 'Polar-shaded N/NE/NW aspect' : 'Polar-shaded S/SE/SW aspect',
    );
  }

  const windSpeedKmh =
    input.weather?.summit?.windSpeedKmh ?? input.weather?.windSpeedKmh ?? 0;
  const windDirectionDeg =
    input.weather?.summit?.windDirectionDeg ?? input.weather?.windDirectionDeg ?? null;
  if (
    typeof windSpeedKmh === 'number' &&
    windSpeedKmh >= 15 &&
    typeof windDirectionDeg === 'number' &&
    Number.isFinite(windDirectionDeg)
  ) {
    const leewardDeg = (windDirectionDeg + 180) % 360;
    const angularDelta = Math.abs((((input.aspectDeg - leewardDeg) % 360) + 540) % 360 - 180);
    if (angularDelta <= 60) {
      score += 8;
      reasons.push('Leeward wind-loaded aspect');
    }
  }

  // 5. Live snowfall
  const snowfall24hCm = Math.max(0, input.weather?.snowfall24hCm ?? 0);
  const snowfall7dCm = Math.max(0, input.weather?.snowfall7dCm ?? 0);
  if (snowfall24hCm >= 15) {
    score += 10;
    reasons.push('Heavy 24h snowfall');
  } else if (snowfall24hCm >= 5) {
    score += 6;
    reasons.push('Fresh 24h snowfall');
  } else if (snowfall7dCm >= 15) {
    score += 4;
    reasons.push('Recent 7d snowpack');
  }

  const isFreshSnowWindow = snowfall24hCm >= 3 || snowfall7dCm >= 8;
  if (snowfall24hCm === 0 && snowfall7dCm === 0) {
    reasons.push('Best Snow Preservation');
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score: clampedScore,
    tier: scoreToPowderTier(clampedScore),
    aspectCardinal,
    isFreshSnowWindow,
    reasons,
  };
}

export interface PowderGraphInput {
  nodes: Array<Pick<MountainNode, 'id' | 'elevationM'>>;
  edges: Array<
    Pick<
      MountainEdge,
      'id' | 'name' | 'kind' | 'coordinates' | 'fromNodeId' | 'toNodeId' | 'lengthM'
    > & { status?: string; difficulty?: PisteDifficulty | string; groomed?: boolean }
  >;
}

export function rankPotentialPowderRuns(
  osmGraph: PowderGraphInput,
  weather: PowderWeatherInput | null | undefined,
  mountainLat: number,
  limit = 25,
): PowderRunCandidate[] {
  const nodeMap = new Map(osmGraph.nodes.map((node) => [node.id, node]));
  const candidates: PowderRunCandidate[] = [];

  for (const edge of osmGraph.edges) {
    if (edge.kind !== 'piste' || edge.status === 'closed' || edge.coordinates.length < 2) {
      continue;
    }

    const fromNode = nodeMap.get(edge.fromNodeId);
    const toNode = nodeMap.get(edge.toNodeId);
    const topElevationM = Math.max(fromNode?.elevationM ?? 0, toNode?.elevationM ?? 0);
    const bottomElevationM = Math.min(
      fromNode?.elevationM ?? topElevationM,
      toNode?.elevationM ?? topElevationM,
    );
    const verticalDropM = Math.max(0, topElevationM - bottomElevationM);
    const lengthM = Math.max(1, edge.lengthM || 1);
    const slopeDeg =
      Math.round(((Math.asin(Math.min(1, verticalDropM / lengthM)) * 180) / Math.PI) * 10) / 10;

    const aspectDeg = computeRunAspectDeg(edge.coordinates);
    const difficulty = edge.difficulty ?? 'blue';
    const explicitGroomed = (edge as MountainEdge & { groomed?: boolean }).groomed;
    const groomed =
      explicitGroomed !== undefined ? Boolean(explicitGroomed) : difficulty !== 'yellow';

    const scored = scorePowderPotential({
      difficulty,
      groomed,
      slopeDeg,
      aspectDeg,
      topElevationM,
      mountainLat,
      weather,
    });

    const midIdx = Math.floor(edge.coordinates.length / 2);
    const center = edge.coordinates[midIdx] ?? edge.coordinates[0];

    candidates.push({
      edgeId: edge.id,
      name: edge.name,
      difficulty,
      groomed,
      slopeDeg,
      aspectDeg,
      aspectCardinal: scored.aspectCardinal,
      topElevationM,
      verticalDropM,
      lengthM,
      score: scored.score,
      tier: scored.tier,
      isFreshSnowWindow: scored.isFreshSnowWindow,
      reasons: scored.reasons,
      coordinates: edge.coordinates,
      center,
    });
  }

  candidates.sort((a, b) => b.score - a.score || b.verticalDropM - a.verticalDropM);
  return candidates.slice(0, Math.max(0, limit));
}

export function buildPowderRunsGeoJson(
  candidates: PowderRunCandidate[],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const run of candidates) {
    if (run.coordinates.length < 2) continue;
    features.push({
      type: 'Feature',
      properties: {
        edgeId: run.edgeId,
        name: run.name,
        difficulty: run.difficulty,
        groomed: run.groomed,
        slopeDeg: run.slopeDeg,
        aspectDeg: run.aspectDeg,
        aspectCardinal: run.aspectCardinal,
        topElevationM: run.topElevationM,
        verticalDropM: run.verticalDropM,
        lengthM: run.lengthM,
        score: run.score,
        tier: run.tier,
        isFreshSnowWindow: run.isFreshSnowWindow,
        label: `${run.name} (${run.score})`,
      },
      geometry: {
        type: 'LineString',
        coordinates: run.coordinates,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function buildAttractionsGeoJson(
  attractions: AttractionMapItem[],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const item of attractions) {
    if (!Number.isFinite(item.lng) || !Number.isFinite(item.lat)) continue;
    features.push({
      type: 'Feature',
      properties: {
        id: item.id,
        title: item.title,
        category: item.category,
        visibility: item.visibility,
        elevation_m: item.elevation_m,
        kicker_size: item.kicker_size ?? null,
        snow_condition: item.snow_condition ?? null,
        chat_enabled: item.chat_enabled,
      },
      geometry: {
        type: 'Point',
        coordinates: [item.lng, item.lat],
      },
    });
  }
  return { type: 'FeatureCollection', features };
}
