import type { MountainWeatherReport } from './openMeteoService';

export type CompassCardinal = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export interface AlpinePeakInfo {
  id: string;
  name: string;
  elevationM: number;
  lng: number;
  lat: number;
  distanceKm: number;
  bearingDeg: number;
  cardinal: CompassCardinal;
}

export interface OfflineMountainPackMeta {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode?: string;
  center: [number, number];
  baseElevationM: number;
  summitElevationM: number;
  timezone?: string;
  runsCount: number;
  liftsCount: number;
  peaksCount: number;
  sizeBytes: number;
  savedAtMs: number;
}

export interface OfflineMountainPack extends OfflineMountainPackMeta {
  runFeatures: GeoJSON.Feature[];
  liftFeatures: GeoJSON.Feature[];
  peaks: AlpinePeakInfo[];
  weather: MountainWeatherReport | null;
}

export interface BuildOfflineMountainPackInput {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode?: string;
  center: [number, number];
  baseElevationM: number;
  summitElevationM: number;
  timezone?: string;
  runFeatures: GeoJSON.Feature[];
  liftFeatures: GeoJSON.Feature[];
  peaks: AlpinePeakInfo[];
  weather: MountainWeatherReport | null;
  sampleElevationM?: (lng: number, lat: number) => number;
  savedAtMs?: number;
}

const DB_NAME = 'alpinesync-offline-packs-v1';
const DB_VERSION = 1;
const STORE_NAME = 'packs';

const ESSENTIAL_FEATURE_KEYS = [
  'id',
  'name',
  'ref',
  'difficulty',
  'piste:difficulty',
  'piste:grooming',
  'grooming',
  'lift_type',
  'liftType',
  'aerialway',
  'type',
  'status',
  'oneway',
  'uses',
] as const;

const memoryPackStore = new Map<string, OfflineMountainPack>();

const EARTH_RADIUS_M = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function computeCompassBearing(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number,
): number {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  const brng = (toDeg(Math.atan2(y, x)) + 360) % 360;
  return Math.round(brng * 10) / 10;
}

export function bearingToCardinal(deg: number): CompassCardinal {
  const dirs: CompassCardinal[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const normalized = ((deg % 360) + 360) % 360;
  return dirs[Math.round(normalized / 45) % 8];
}

function extractEndpoints(
  geometry: GeoJSON.Geometry | null | undefined,
): { start: [number, number]; end: [number, number] } | null {
  if (!geometry) return null;
  if (geometry.type === 'Point') {
    const [lng, lat] = geometry.coordinates;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    return { start: [lng, lat], end: [lng, lat] };
  }
  if (geometry.type === 'LineString' && geometry.coordinates.length > 0) {
    const first = geometry.coordinates[0];
    const last = geometry.coordinates[geometry.coordinates.length - 1];
    return {
      start: [Number(first[0]), Number(first[1])],
      end: [Number(last[0]), Number(last[1])],
    };
  }
  if (geometry.type === 'MultiLineString' && geometry.coordinates.length > 0) {
    const firstLine = geometry.coordinates[0];
    const lastLine = geometry.coordinates[geometry.coordinates.length - 1];
    if (firstLine.length > 0 && lastLine.length > 0) {
      const first = firstLine[0];
      const last = lastLine[lastLine.length - 1];
      return {
        start: [Number(first[0]), Number(first[1])],
        end: [Number(last[0]), Number(last[1])],
      };
    }
  }
  if (geometry.type === 'Polygon' && geometry.coordinates[0]?.length > 0) {
    const ring = geometry.coordinates[0];
    const first = ring[0];
    const last = ring[ring.length - 1];
    return {
      start: [Number(first[0]), Number(first[1])],
      end: [Number(last[0]), Number(last[1])],
    };
  }
  return null;
}

function sanitizeFeature(
  feature: GeoJSON.Feature,
  fallbackElevM: number,
  sampleElevationM?: (lng: number, lat: number) => number,
): GeoJSON.Feature {
  const srcProps = (feature.properties ?? {}) as Record<string, unknown>;
  const props: Record<string, unknown> = {};

  for (const key of ESSENTIAL_FEATURE_KEYS) {
    if (srcProps[key] !== undefined && srcProps[key] !== null && srcProps[key] !== '') {
      props[key] = srcProps[key];
    }
  }

  const endpoints = extractEndpoints(feature.geometry);
  let startElevM = typeof srcProps._startElevM === 'number' && Number.isFinite(srcProps._startElevM)
    ? Math.round(srcProps._startElevM)
    : fallbackElevM;
  let endElevM = typeof srcProps._endElevM === 'number' && Number.isFinite(srcProps._endElevM)
    ? Math.round(srcProps._endElevM)
    : fallbackElevM;

  if (endpoints && sampleElevationM) {
    const sampledStart = sampleElevationM(endpoints.start[0], endpoints.start[1]);
    if (typeof sampledStart === 'number' && Number.isFinite(sampledStart)) {
      startElevM = Math.round(sampledStart);
    }
    const sampledEnd = sampleElevationM(endpoints.end[0], endpoints.end[1]);
    if (typeof sampledEnd === 'number' && Number.isFinite(sampledEnd)) {
      endElevM = Math.round(sampledEnd);
    }
  }

  props._startElevM = startElevM;
  props._endElevM = endElevM;

  return {
    type: 'Feature',
    id: feature.id,
    geometry: feature.geometry,
    properties: props,
  };
}

function toMeta(pack: OfflineMountainPack): OfflineMountainPackMeta {
  return {
    id: pack.id,
    name: pack.name,
    region: pack.region,
    country: pack.country,
    countryCode: pack.countryCode,
    center: pack.center,
    baseElevationM: pack.baseElevationM,
    summitElevationM: pack.summitElevationM,
    timezone: pack.timezone,
    runsCount: pack.runsCount,
    liftsCount: pack.liftsCount,
    peaksCount: pack.peaksCount,
    sizeBytes: pack.sizeBytes,
    savedAtMs: pack.savedAtMs,
  };
}

export function buildOfflineMountainPack(
  input: BuildOfflineMountainPackInput,
): OfflineMountainPack {
  const midpointElevM = Math.round((input.baseElevationM + input.summitElevationM) / 2);
  const runFeatures = input.runFeatures.map((f) =>
    sanitizeFeature(f, midpointElevM, input.sampleElevationM),
  );
  const liftFeatures = input.liftFeatures.map((f) =>
    sanitizeFeature(f, midpointElevM, input.sampleElevationM),
  );
  const peaks = [...input.peaks];
  const savedAtMs = input.savedAtMs ?? Date.now();

  const draftPack: OfflineMountainPack = {
    id: input.id,
    name: input.name,
    region: input.region,
    country: input.country,
    countryCode: input.countryCode,
    center: input.center,
    baseElevationM: input.baseElevationM,
    summitElevationM: input.summitElevationM,
    timezone: input.timezone,
    runsCount: runFeatures.length,
    liftsCount: liftFeatures.length,
    peaksCount: peaks.length,
    sizeBytes: 0,
    savedAtMs,
    runFeatures,
    liftFeatures,
    peaks,
    weather: input.weather,
  };

  draftPack.sizeBytes = new TextEncoder().encode(JSON.stringify(draftPack)).length;
  return draftPack;
}

function openPacksDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveOfflineMountainPack(
  pack: OfflineMountainPack,
): Promise<OfflineMountainPackMeta> {
  if (typeof indexedDB === 'undefined') {
    memoryPackStore.set(pack.id, pack);
    return toMeta(pack);
  }

  const db = await openPacksDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(pack);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save offline pack'));
    });
    return toMeta(pack);
  } finally {
    db.close();
  }
}

export async function listOfflineMountainPacks(): Promise<OfflineMountainPackMeta[]> {
  if (typeof indexedDB === 'undefined') {
    return Array.from(memoryPackStore.values())
      .map(toMeta)
      .sort((a, b) => b.savedAtMs - a.savedAtMs);
  }

  const db = await openPacksDb();
  try {
    const packs = await new Promise<OfflineMountainPack[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineMountainPack[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to list offline packs'));
    });
    return packs.map(toMeta).sort((a, b) => b.savedAtMs - a.savedAtMs);
  } finally {
    db.close();
  }
}

export async function loadOfflineMountainPack(
  id: string,
): Promise<OfflineMountainPack | null> {
  if (typeof indexedDB === 'undefined') {
    return memoryPackStore.get(id) ?? null;
  }

  const db = await openPacksDb();
  try {
    return await new Promise<OfflineMountainPack | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as OfflineMountainPack | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to load offline pack'));
    });
  } finally {
    db.close();
  }
}

export async function deleteOfflineMountainPack(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') {
    memoryPackStore.delete(id);
    return;
  }

  const db = await openPacksDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete offline pack'));
    });
  } finally {
    db.close();
  }
}

export function createOfflineElevationSampler(
  pack: OfflineMountainPack,
): (lng: number, lat: number) => number {
  const midpointElevM = Math.round((pack.baseElevationM + pack.summitElevationM) / 2);
  const endpoints: Array<{ lng: number; lat: number; elevM: number }> = [];

  for (const feature of [...pack.runFeatures, ...pack.liftFeatures]) {
    const pts = extractEndpoints(feature.geometry);
    if (!pts) continue;
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    if (typeof props._startElevM === 'number' && Number.isFinite(props._startElevM)) {
      endpoints.push({ lng: pts.start[0], lat: pts.start[1], elevM: props._startElevM });
    }
    if (typeof props._endElevM === 'number' && Number.isFinite(props._endElevM)) {
      endpoints.push({ lng: pts.end[0], lat: pts.end[1], elevM: props._endElevM });
    }
  }

  return (lng: number, lat: number): number => {
    let bestDistM = 250;
    let bestElevM: number | null = null;
    for (const pt of endpoints) {
      const dist = haversineMeters(lng, lat, pt.lng, pt.lat);
      if (dist <= bestDistM) {
        bestDistM = dist;
        bestElevM = pt.elevM;
      }
    }
    return bestElevM ?? midpointElevM;
  };
}
