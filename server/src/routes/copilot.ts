import { Router, type Request } from 'express';

export interface CopilotRouterOptions {
  fetchImpl?: typeof fetch;
}

export interface LocalSpotInput {
  name: string;
  subtitle?: string;
  lat: number;
  lng: number;
  kind?: string;
}

export interface CopilotPlaceResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  distanceM: number;
  category: string;
  dietaryNote?: string;
  source: 'local' | 'photon' | 'nominatim' | 'overpass';
}

export interface CopilotPowderRun {
  id?: string;
  name: string;
  difficulty?: string;
  score?: number;
  aspect?: string;
  elevationM?: number;
  lat?: number;
  lng?: number;
  notes?: string;
}

export interface CopilotContextSnapshot {
  mountainName?: string;
  activeMountain?: {
    id?: string;
    name?: string;
    center?: [number, number];
    baseElevationM?: number;
    summitElevationM?: number;
  };
  weather?: {
    snow72hCm?: number;
    summitTempC?: number;
    windKmh?: number;
    windDirDeg?: number;
    freezingLevelM?: number;
    condition?: string;
  };
  activeLayers?: {
    showPowderRuns?: boolean;
    showAvalancheLayers?: boolean;
    showAttractions?: boolean;
    is3D?: boolean;
    basemapMode?: string;
    compassMode?: string;
  };
  powderRuns?: CopilotPowderRun[];
  localFeatures?: Array<{
    id?: string;
    name: string;
    kind?: string;
    difficulty?: string;
    lat?: number;
    lng?: number;
  }>;
  attractions?: LocalSpotInput[];
  squadMembers?: Array<{
    name: string;
    status?: string;
    lat?: number;
    lng?: number;
  }>;
  userPosition?: {
    lat: number;
    lng: number;
    elevationM?: number;
  };
}

export type CopilotAction =
  | {
      type: 'set_map_layers';
      showPowderRuns?: boolean;
      showAvalancheLayers?: boolean;
      showAttractions?: boolean;
      is3D?: boolean;
      basemapMode?: 'topo' | 'satellite' | 'night';
      compassMode?: 'heading' | 'north' | 'mountain';
    }
  | {
      type: 'navigate_to';
      name: string;
      lat: number;
      lng: number;
      place?: CopilotPlaceResult;
    }
  | {
      type: 'fly_to';
      name: string;
      lat: number;
      lng: number;
      zoom?: number;
    }
  | {
      type: 'switch_mountain';
      mountainQuery: string;
    }
  | {
      type: 'open_panel';
      panel: string;
    }
  | {
      type: 'clear_route';
    }
  | {
      type: 'highlight_powder';
      runNames: string[];
    };

const DEFAULT_CHAT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_CHAT_MODEL = 'gemini-4-hydrogen';
const LIVE_MODEL = 'gemini-4-live';
const GEMINI_LIVE_WS_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const USER_AGENT = 'AlpineSync/3.1.0';

const CHAT_RATE_LIMIT = { maxRequests: 30, windowMs: 10 * 60 * 1000 };
const LIVE_TOKEN_RATE_LIMIT = { maxRequests: 8, windowMs: 10 * 60 * 1000 };
const MAX_PLACE_DISTANCE_M = 25_000;
const DEDUP_PROXIMITY_M = 80;

const ALLOWED_LIVE_ORIGINS = new Set([
  'alpinesync.vercel.app',
  'localhost',
  '127.0.0.1',
  '[::1]',
]);

export const COPILOT_FUNCTION_DECLARATIONS = [
  {
    name: 'set_map_layers',
    description:
      'Toggle or configure AlpineSync map layers (powder runs, avalanche 30-45 deg slope layers, attractions, 3D terrain, basemap mode, compass mode).',
    parameters: {
      type: 'OBJECT',
      properties: {
        show_powder_runs: { type: 'BOOLEAN', description: 'Show or hide ranked powder runs overlay.' },
        show_avalanche_layers: {
          type: 'BOOLEAN',
          description: 'Show or hide avalanche slope angle (27-45+ deg) hazard layers.',
        },
        show_attractions: { type: 'BOOLEAN', description: 'Show or hide lodges, dining, and POIs.' },
        is_3d: { type: 'BOOLEAN', description: 'Enable or disable 3D terrain extrusion.' },
        basemap_mode: {
          type: 'STRING',
          enum: ['topo', 'satellite', 'night'],
          description: 'Map basemap style.',
        },
        compass_mode: {
          type: 'STRING',
          enum: ['heading', 'north', 'mountain'],
          description: 'Map camera compass orientation mode.',
        },
      },
    },
  },
  {
    name: 'get_powder_report',
    description:
      'Retrieve top ranked powder runs and current snow/wind/freezing-level weather report from the active mountain context.',
    parameters: {
      type: 'OBJECT',
      properties: {
        difficulty: {
          type: 'STRING',
          description: 'Optional filter such as green, blue, black, or double_black.',
        },
        limit: { type: 'NUMBER', description: 'Maximum number of runs to return (default 5).' },
      },
    },
  },
  {
    name: 'search_places_and_navigate',
    description:
      'Resolve real nearby places, restaurants, cafes, or mountain huts using OpenStreetMap around the active resort and optionally route to the best match.',
    parameters: {
      type: 'OBJECT',
      required: ['query'],
      properties: {
        query: { type: 'STRING', description: 'Search query (e.g. "vegan lunch", "coffee", "pharmacy").' },
        place_hints: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description:
            'Up to 4 real known local venue names near the active mountain to resolve in parallel.',
        },
        dietary: {
          type: 'STRING',
          description: 'Optional dietary requirement such as "vegan" or "vegetarian".',
        },
        auto_navigate: {
          type: 'BOOLEAN',
          description: 'Whether to immediately start navigation to the top matched place (default true).',
        },
      },
    },
  },
  {
    name: 'fly_to_location',
    description: 'Fly the 3D map camera to a known coordinate from context or tool results.',
    parameters: {
      type: 'OBJECT',
      required: ['name', 'lat', 'lng'],
      properties: {
        name: { type: 'STRING' },
        lat: { type: 'NUMBER' },
        lng: { type: 'NUMBER' },
        zoom: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'switch_mountain',
    description: 'Switch the active ski resort or mountain.',
    parameters: {
      type: 'OBJECT',
      required: ['mountain_query'],
      properties: {
        mountain_query: { type: 'STRING', description: 'Name of the resort or mountain.' },
      },
    },
  },
  {
    name: 'get_mountain_status',
    description: 'Get live weather, elevation, active layers, and squad summary for the current mountain.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'open_app_panel',
    description: 'Open an AlpineSync app panel or sheet.',
    parameters: {
      type: 'OBJECT',
      required: ['panel'],
      properties: {
        panel: {
          type: 'STRING',
          enum: ['sos', 'channels', 'add_attraction', 'downloads', 'squad', 'weather'],
        },
      },
    },
  },
  {
    name: 'clear_route',
    description: 'Clear the currently active navigation route on the map.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
];

function getGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

function getChatModel(): string {
  return (process.env.GOOGLE_GEMINI_COPILOT_MODEL || DEFAULT_CHAT_MODEL).trim();
}

function getEnvMetalUrl(): string {
  return (process.env.GOOGLE_METAL_URL || process.env.SMART_LLM_BASE_URL || '').trim();
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();

  return (key: string, nowMs = Date.now()): boolean => {
    const cutoff = nowMs - windowMs;
    const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      buckets.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    buckets.set(key, recent);
    return true;
  };
}

export function haversineDistanceM(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizePlaceName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isPrivateOrMetadataIp(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === '0.0.0.0' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv4 checks
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 0) return true;
  }

  // IPv6 link-local / unique-local
  if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }

  return false;
}

export function validateMetalBaseUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid metalBaseUrl format.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalhost = host === '127.0.0.1' || host === 'localhost' || host === '[::1]';

  if (parsed.protocol === 'https:') {
    if (isPrivateOrMetadataIp(host)) {
      return { ok: false, error: 'metalBaseUrl cannot target private or metadata IP addresses.' };
    }
  } else if (parsed.protocol === 'http:') {
    if (!isLocalhost) {
      return {
        ok: false,
        error: 'http:// metalBaseUrl is only allowed for localhost or 127.0.0.1; use https:// for remote hosts.',
      };
    }
  } else {
    return { ok: false, error: 'metalBaseUrl must use https:// or http://localhost.' };
  }

  const normalized = parsed.toString().replace(/\/+$/, '');
  return { ok: true, url: normalized };
}

function isOriginAllowedForLiveToken(req: Request): boolean {
  const originHeader = req.get('origin') || req.get('referer');
  if (!originHeader) {
    return true; // Native mobile apps / non-browser requests without Origin
  }

  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol === 'capacitor:' && parsed.hostname === 'localhost') {
      return true;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (hostname.startsWith('alpinesync') && hostname.endsWith('.vercel.app')) {
      return true;
    }
    return ALLOWED_LIVE_ORIGINS.has(hostname);
  } catch {
    return false;
  }
}

function formatWindAspectBrief(weather?: CopilotContextSnapshot['weather']): string {
  const parts = [
    'Avalanche Slope Key: 27-30° Caution, 30-35° Moderate, 35-45° Prime Avy, 45°+ Extreme.',
  ];
  if (weather?.windDirDeg !== undefined && weather?.windKmh !== undefined) {
    const leewardDeg = (weather.windDirDeg + 180) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const windFrom = dirs[Math.round(weather.windDirDeg / 45) % 8];
    const leewardAspect = dirs[Math.round(leewardDeg / 45) % 8];
    parts.push(
      `Wind ${Math.round(weather.windKmh)} km/h from ${windFrom} (${Math.round(weather.windDirDeg)}°) — watch wind-loaded ${leewardAspect} leeward aspects.`,
    );
  }
  if (weather?.snow72hCm !== undefined) {
    parts.push(`72h snow: ${weather.snow72hCm} cm.`);
  }
  return parts.join(' ');
}

export interface ResolvePlacesParams {
  query: string;
  placeHints?: string[];
  mountainName?: string;
  center: [number, number]; // [lng, lat]
  dietary?: string;
  localSpots?: LocalSpotInput[];
}

export async function resolveCopilotPlaces(
  params: ResolvePlacesParams,
  fetchImpl: typeof fetch = fetch,
): Promise<CopilotPlaceResult[]> {
  const [centerLng, centerLat] = params.center;
  const isVegan = params.dietary?.toLowerCase() === 'vegan' || /vegan/i.test(params.query);
  const queryTokens = normalizePlaceName(params.query)
    .split(' ')
    .filter((t) => t.length > 1);
  const hints = (params.placeHints ?? [])
    .map((h) => h.trim())
    .filter(Boolean)
    .slice(0, 4);

  const candidates: CopilotPlaceResult[] = [];

  // 1. Search localSpots first
  for (let i = 0; i < (params.localSpots ?? []).length; i++) {
    const spot = params.localSpots![i];
    if (
      !spot ||
      typeof spot.lat !== 'number' ||
      typeof spot.lng !== 'number' ||
      !Number.isFinite(spot.lat) ||
      !Number.isFinite(spot.lng)
    ) {
      continue;
    }
    const dist = haversineDistanceM(centerLat, centerLng, spot.lat, spot.lng);
    if (dist > MAX_PLACE_DISTANCE_M) continue;

    const haystack = normalizePlaceName(`${spot.name} ${spot.subtitle ?? ''} ${spot.kind ?? ''}`);
    const matchesQuery =
      queryTokens.length === 0 ||
      queryTokens.some((t) => haystack.includes(t)) ||
      hints.some((h) => haystack.includes(normalizePlaceName(h)));

    if (matchesQuery) {
      candidates.push({
        id: `local:${i}:${normalizePlaceName(spot.name).replace(/\s+/g, '-')}`,
        name: spot.name,
        subtitle: spot.subtitle || params.mountainName || 'Local spot',
        lat: spot.lat,
        lng: spot.lng,
        distanceM: Math.round(dist),
        category: spot.kind || 'local',
        ...(isVegan && /vegan|plant/i.test(haystack) ? { dietaryNote: 'Vegan-friendly (local)' } : {}),
        source: 'local',
      });
    }
  }

  // 2. Build search queries: query + up to 4 placeHints
  const searchStrings: string[] = [];
  const seenQ = new Set<string>();
  const addSearch = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const withMountain =
      params.mountainName && !trimmed.toLowerCase().includes(params.mountainName.toLowerCase())
        ? `${trimmed} ${params.mountainName}`
        : trimmed;
    const key = withMountain.toLowerCase();
    if (!seenQ.has(key)) {
      seenQ.add(key);
      searchStrings.push(withMountain);
    }
  };

  for (const hint of hints) addSearch(hint);
  addSearch(params.query);

  // Parallel Photon lookup
  const photonHits: CopilotPlaceResult[] = [];
  await Promise.all(
    searchStrings.map(async (q) => {
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${centerLat}&lon=${centerLng}&limit=4`;
        const res = await fetchImpl(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: Record<string, unknown>;
          }>;
        };
        for (const feat of data.features ?? []) {
          const coords = feat.geometry?.coordinates;
          const props = feat.properties ?? {};
          if (!coords || coords.length < 2) continue;
          const [lng, lat] = coords;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const dist = haversineDistanceM(centerLat, centerLng, lat, lng);
          if (dist > MAX_PLACE_DISTANCE_M) continue;

          const name = String(props.name || props.street || props.city || q).trim();
          const category = String(props.osm_value || props.osm_key || 'place');
          const subtitleParts = [
            props.osm_value ? String(props.osm_value) : '',
            props.street ? String(props.street) : '',
            props.city ? String(props.city) : '',
          ].filter(Boolean);
          photonHits.push({
            id: `photon:${props.osm_id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
            name,
            subtitle: subtitleParts.join(' · ') || params.mountainName || 'OpenStreetMap',
            lat,
            lng,
            distanceM: Math.round(dist),
            category,
            source: 'photon',
          });
        }
      } catch {
        // Ignore individual Photon timeout/network errors
      }
    }),
  );

  candidates.push(...photonHits);

  // 3. Nominatim fallback if Photon returned 0 hits
  if (photonHits.length === 0 && searchStrings.length > 0) {
    try {
      const primaryQ = searchStrings[0];
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(primaryQ)}&format=jsonv2&limit=5`;
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const items = (await res.json()) as Array<{
          place_id?: number | string;
          name?: string;
          display_name?: string;
          lat?: string | number;
          lon?: string | number;
          type?: string;
          class?: string;
        }>;
        for (const item of items ?? []) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const dist = haversineDistanceM(centerLat, centerLng, lat, lng);
          if (dist > MAX_PLACE_DISTANCE_M) continue;
          const name = (item.name || item.display_name?.split(',')[0] || primaryQ).trim();
          candidates.push({
            id: `nominatim:${item.place_id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
            name,
            subtitle: item.display_name || params.mountainName || 'Nominatim',
            lat,
            lng,
            distanceM: Math.round(dist),
            category: item.type || item.class || 'place',
            source: 'nominatim',
          });
        }
      }
    } catch {
      // Ignore Nominatim errors
    }
  }

  // 4. Optional short-timeout (2.5s) Overpass diet:vegan lookup
  if (isVegan) {
    try {
      const overpassQuery = `[out:json][timeout:2];(node["diet:vegan"~"yes|only|limited"](around:25000,${centerLat},${centerLng});way["diet:vegan"~"yes|only|limited"](around:25000,${centerLat},${centerLng}););out center 15;`;
      const res = await fetchImpl('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          elements?: Array<{
            id?: number;
            lat?: number;
            lon?: number;
            center?: { lat?: number; lon?: number };
            tags?: Record<string, string>;
          }>;
        };
        for (const el of data.elements ?? []) {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          const tags = el.tags ?? {};
          if (typeof lat !== 'number' || typeof lng !== 'number' || !tags.name) continue;
          const dist = haversineDistanceM(centerLat, centerLng, lat, lng);
          if (dist > MAX_PLACE_DISTANCE_M) continue;
          const veganTag = tags['diet:vegan'];
          const dietaryNote =
            veganTag === 'only'
              ? '100% Vegan (OSM)'
              : veganTag === 'yes'
                ? 'Vegan options (OSM)'
                : 'Limited vegan options (OSM)';
          candidates.push({
            id: `overpass:${el.id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
            name: tags.name,
            subtitle: [tags.amenity || tags.cuisine, tags['addr:street'], tags['addr:city']]
              .filter(Boolean)
              .join(' · ') || 'Vegan-tagged OSM venue',
            lat,
            lng,
            distanceM: Math.round(dist),
            category: tags.amenity || 'restaurant',
            dietaryNote,
            source: 'overpass',
          });
        }
      }
    } catch {
      // Ignore Overpass timeouts
    }
  }

  // 5. Deduplicate by normalized name + proximity (<80m)
  const deduped: CopilotPlaceResult[] = [];
  for (const item of candidates) {
    const norm = normalizePlaceName(item.name);
    const existingIdx = deduped.findIndex(
      (d) =>
        normalizePlaceName(d.name) === norm &&
        haversineDistanceM(d.lat, d.lng, item.lat, item.lng) < DEDUP_PROXIMITY_M,
    );
    if (existingIdx === -1) {
      deduped.push(item);
    } else {
      const existing = deduped[existingIdx];
      // Merge dietaryNote or prefer richer source
      if (!existing.dietaryNote && item.dietaryNote) {
        deduped[existingIdx] = { ...existing, dietaryNote: item.dietaryNote };
      }
    }
  }

  // 6. Score & sort
  const scorePlace = (p: CopilotPlaceResult): number => {
    let score = 0;
    const text = `${p.name} ${p.subtitle} ${p.category} ${p.dietaryNote ?? ''}`.toLowerCase();
    if (isVegan) {
      if (p.dietaryNote) score += 200;
      if (/vegan|plant[- ]based/.test(text)) score += 150;
      if (
        /vegetarian|falafel|thai|indian|asian|ramen|mediterranean|salad|bowl|bakery|cafe|bistro|hut/.test(
          text,
        )
      ) {
        score += 65;
      }
      if (/fondue|raclette|whymper|steakhouse|steak house|butcher|metzgerei|churrasco|grillhouse/.test(text) && !/vegan/.test(text)) {
        score -= 220;
      }
    } else if (p.source === 'local') {
      score += 40;
    }
    // Closer is better
    score -= p.distanceM / 1000;
    return score;
  };

  deduped.sort((a, b) => scorePlace(b) - scorePlace(a));
  return deduped.slice(0, 12);
}

function buildSystemPrompt(ctx: CopilotContextSnapshot): string {
  const mountainName = ctx.activeMountain?.name || ctx.mountainName || 'Active Mountain';
  const center = ctx.activeMountain?.center;
  const weather = ctx.weather;
  const topRuns = (ctx.powderRuns ?? []).slice(0, 6);
  const features = (ctx.localFeatures ?? []).slice(0, 15);
  const attractions = (ctx.attractions ?? []).slice(0, 12);
  const squad = (ctx.squadMembers ?? []).slice(0, 10);

  const lines = [
    'You are Alpine Copilot, a concise, alpine-expert Google-Maps-style ski & backcountry navigation assistant.',
    'Ground ALL facts strictly in the live context below and tool outputs. Never fabricate coordinates; use only tool-returned coordinates or context items.',
    `Active Mountain: ${mountainName}${center ? ` (center lng/lat: ${center[0].toFixed(4)}, ${center[1].toFixed(4)})` : ''}`,
  ];

  if (ctx.activeMountain?.baseElevationM || ctx.activeMountain?.summitElevationM) {
    lines.push(
      `Elevations: base ${ctx.activeMountain.baseElevationM ?? '?'}m, summit ${ctx.activeMountain.summitElevationM ?? '?'}m`,
    );
  }
  if (weather) {
    lines.push(
      `Live Weather: snow72h=${weather.snow72hCm ?? '?'}cm, summitTemp=${weather.summitTempC ?? '?'}°C, wind=${weather.windKmh ?? '?'}km/h dir=${weather.windDirDeg ?? '?'}°, freezingLevel=${weather.freezingLevelM ?? '?'}m`,
    );
  }
  if (ctx.activeLayers) {
    lines.push(`Active Layers: ${JSON.stringify(ctx.activeLayers)}`);
  }
  if (topRuns.length > 0) {
    lines.push(
      `Top Powder Runs: ${topRuns.map((r) => `${r.name} (${r.difficulty ?? 'unknown'}, score=${r.score ?? '?'}, aspect=${r.aspect ?? '?'})`).join('; ')}`,
    );
  }
  if (features.length > 0) {
    lines.push(
      `Loaded Local Features: ${features.map((f) => `${f.name}${f.kind ? ` [${f.kind}]` : ''}`).join(', ')}`,
    );
  }
  if (attractions.length > 0) {
    lines.push(`Loaded Attractions: ${attractions.map((a) => a.name).join(', ')}`);
  }
  if (squad.length > 0) {
    lines.push(`Squad Members: ${squad.map((m) => `${m.name}${m.status ? ` (${m.status})` : ''}`).join(', ')}`);
  }

  lines.push(
    'Tool Rules:',
    `- When asked about powder AND avalanche layers, call BOTH set_map_layers (show_powder_runs: true, show_avalanche_layers: true) AND get_powder_report.`,
    `- When asked for food, vegan lunch, or places, ALWAYS call search_places_and_navigate with up to 4 real known local places near ${mountainName} in place_hints. For vegan requests, NEVER suggest cheese-fondue-only or steakhouse-only venues (such as Whymper-Stube) — pick genuine plant-based/vegan-friendly restaurants, cafes, bakeries, or Asian/Mediterranean/alpine-hut spots with vegan bowls, curries, or soups.`,
    '- Keep replies crisp (1-3 spoken-friendly sentences) confirming actions taken.',
  );

  return lines.join('\n');
}

interface ToolExecutionState {
  actions: CopilotAction[];
  places: CopilotPlaceResult[];
  powderRuns: CopilotPowderRun[];
  avalancheBrief?: string;
}

async function executeCopilotToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: CopilotContextSnapshot,
  state: ToolExecutionState,
  fetchImpl: typeof fetch,
): Promise<Record<string, unknown>> {
  const mountainName = ctx.activeMountain?.name || ctx.mountainName || 'Active Mountain';
  const center: [number, number] = ctx.activeMountain?.center ?? [
    ctx.userPosition?.lng ?? 7.7491,
    ctx.userPosition?.lat ?? 46.0207,
  ];

  switch (name) {
    case 'set_map_layers': {
      const action: CopilotAction = {
        type: 'set_map_layers',
        ...(typeof args.show_powder_runs === 'boolean'
          ? { showPowderRuns: args.show_powder_runs }
          : {}),
        ...(typeof args.show_avalanche_layers === 'boolean'
          ? { showAvalancheLayers: args.show_avalanche_layers }
          : {}),
        ...(typeof args.show_attractions === 'boolean'
          ? { showAttractions: args.show_attractions }
          : {}),
        ...(typeof args.is_3d === 'boolean' ? { is3D: args.is_3d } : {}),
        ...(typeof args.basemap_mode === 'string'
          ? { basemapMode: args.basemap_mode as 'topo' | 'satellite' | 'night' }
          : {}),
        ...(typeof args.compass_mode === 'string'
          ? { compassMode: args.compass_mode as 'heading' | 'north' | 'mountain' }
          : {}),
      };
      state.actions.push(action);

      if (args.show_avalanche_layers === true) {
        state.avalancheBrief = formatWindAspectBrief(ctx.weather);
      }

      return {
        ok: true,
        applied: action,
        ...(state.avalancheBrief ? { avalancheBrief: state.avalancheBrief } : {}),
      };
    }

    case 'get_powder_report': {
      const diffFilter = typeof args.difficulty === 'string' ? args.difficulty.toLowerCase() : '';
      const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(args.limit, 10) : 5;
      const runs = (ctx.powderRuns ?? [])
        .filter((r) => !diffFilter || (r.difficulty ?? '').toLowerCase().includes(diffFilter))
        .slice(0, limit);
      state.powderRuns.push(...runs);
      if (runs.length > 0) {
        state.actions.push({
          type: 'highlight_powder',
          runNames: runs.map((r) => r.name),
        });
      }
      return {
        mountain: mountainName,
        weather: ctx.weather ?? null,
        runs,
      };
    }

    case 'search_places_and_navigate': {
      const query = String(args.query || '').trim();
      const placeHints = Array.isArray(args.place_hints)
        ? args.place_hints.map((h) => String(h)).slice(0, 4)
        : [];
      const dietary = typeof args.dietary === 'string' ? args.dietary : undefined;
      const autoNavigate = args.auto_navigate !== false;

      const resolved = await resolveCopilotPlaces(
        {
          query: query || mountainName,
          placeHints,
          mountainName,
          center,
          dietary,
          localSpots: ctx.attractions,
        },
        fetchImpl,
      );

      state.places.push(...resolved);
      if (resolved.length > 0 && autoNavigate) {
        const top = resolved[0];
        state.actions.push({
          type: 'navigate_to',
          name: top.name,
          lat: top.lat,
          lng: top.lng,
          place: top,
        });
      }

      return {
        count: resolved.length,
        places: resolved.slice(0, 6),
        navigatedTo: resolved.length > 0 && autoNavigate ? resolved[0].name : null,
      };
    }

    case 'fly_to_location': {
      const lat = Number(args.lat);
      const lng = Number(args.lng);
      const locName = String(args.name || 'Target');
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        state.actions.push({
          type: 'fly_to',
          name: locName,
          lat,
          lng,
          ...(typeof args.zoom === 'number' ? { zoom: args.zoom } : {}),
        });
        return { ok: true, name: locName, lat, lng };
      }
      return { ok: false, error: 'Invalid coordinates' };
    }

    case 'switch_mountain': {
      const mountainQuery = String(args.mountain_query || '').trim();
      if (mountainQuery) {
        state.actions.push({ type: 'switch_mountain', mountainQuery });
        return { ok: true, mountainQuery };
      }
      return { ok: false, error: 'Missing mountain_query' };
    }

    case 'get_mountain_status': {
      return {
        mountain: mountainName,
        weather: ctx.weather ?? null,
        activeLayers: ctx.activeLayers ?? null,
        squadCount: ctx.squadMembers?.length ?? 0,
      };
    }

    case 'open_app_panel': {
      const panel = String(args.panel || '').trim();
      if (panel) {
        state.actions.push({ type: 'open_panel', panel });
        return { ok: true, panel };
      }
      return { ok: false, error: 'Missing panel' };
    }

    case 'clear_route': {
      state.actions.push({ type: 'clear_route' });
      return { ok: true };
    }

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: { result: unknown } };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      role?: string;
      parts?: GeminiPart[];
    };
  }>;
}

async function callGeminiGenerateContent(
  model: string,
  apiKey: string,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<{ ok: true; data: GeminiResponse } | { ok: false; status: number; retryable: boolean; error: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const retryable = res.status >= 500 || res.status === 429;
      return {
        ok: false,
        status: res.status,
        retryable,
        error: `Gemini ${model} returned ${res.status}: ${errText.slice(0, 200)}`,
      };
    }

    const data = (await res.json()) as GeminiResponse;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      status: 504,
      retryable: true,
      error: err instanceof Error ? err.message : 'Gemini request failed',
    };
  }
}

export function createCopilotRouter(options: CopilotRouterOptions = {}): Router {
  const fetchImpl = options.fetchImpl ?? fetch;
  const router = Router();
  const checkChatLimit = createRateLimiter(
    CHAT_RATE_LIMIT.maxRequests,
    CHAT_RATE_LIMIT.windowMs,
  );
  const checkLiveTokenLimit = createRateLimiter(
    LIVE_TOKEN_RATE_LIMIT.maxRequests,
    LIVE_TOKEN_RATE_LIMIT.windowMs,
  );

  // 1. GET /api/copilot/status
  router.get('/status', (_req, res) => {
    const apiKey = getGeminiApiKey();
    const metalUrl = getEnvMetalUrl();
    res.json({
      ok: true,
      geminiChatAvailable: Boolean(apiKey),
      geminiLiveAvailable: Boolean(apiKey),
      metalConfigured: Boolean(metalUrl),
      chatModel: getChatModel(),
      liveModel: LIVE_MODEL,
    });
  });

  // 2. POST /api/copilot/places
  router.post('/places', async (req, res) => {
    const body = (req.body ?? {}) as Partial<ResolvePlacesParams>;
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const placeHints = Array.isArray(body.placeHints)
      ? body.placeHints.filter((h): h is string => typeof h === 'string')
      : [];

    if (!query && placeHints.length === 0) {
      res.status(400).json({ error: 'query or placeHints is required.' });
      return;
    }

    if (
      !Array.isArray(body.center) ||
      body.center.length !== 2 ||
      typeof body.center[0] !== 'number' ||
      typeof body.center[1] !== 'number' ||
      !Number.isFinite(body.center[0]) ||
      !Number.isFinite(body.center[1])
    ) {
      res.status(400).json({ error: 'center must be a [lng, lat] numeric tuple.' });
      return;
    }

    const places = await resolveCopilotPlaces(
      {
        query: query || placeHints[0],
        placeHints,
        mountainName: typeof body.mountainName === 'string' ? body.mountainName : undefined,
        center: body.center,
        dietary: typeof body.dietary === 'string' ? body.dietary : undefined,
        localSpots: Array.isArray(body.localSpots) ? body.localSpots : undefined,
      },
      fetchImpl,
    );

    res.json({ places });
  });

  // 3. POST /api/copilot/chat
  router.post('/chat', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkChatLimit(ip)) {
      res.status(429).json({ error: 'Copilot chat rate limit exceeded (30 requests per 10 minutes).' });
      return;
    }

    const body = (req.body ?? {}) as {
      message?: unknown;
      history?: unknown;
      context?: CopilotContextSnapshot;
      metalBaseUrl?: unknown;
      preferMetal?: unknown;
    };

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 1000) {
      res.status(400).json({ error: 'message must be a non-empty string up to 1000 characters.' });
      return;
    }

    if (body.history !== undefined && (!Array.isArray(body.history) || body.history.length > 12)) {
      res.status(400).json({ error: 'history must be an array of at most 12 turns.' });
      return;
    }

    const history = (Array.isArray(body.history) ? body.history : [])
      .filter(
        (h): h is { role: 'user' | 'assistant'; text: string } =>
          Boolean(h) &&
          typeof h === 'object' &&
          (h.role === 'user' || h.role === 'assistant') &&
          typeof h.text === 'string',
      )
      .map((h) => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text.slice(0, 1000) }],
      }));

    // Validate metalBaseUrl upfront for SSRF if provided
    let validatedMetalUrl: string | null = null;
    if (typeof body.metalBaseUrl === 'string' && body.metalBaseUrl.trim().length > 0) {
      const check = validateMetalBaseUrl(body.metalBaseUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      validatedMetalUrl = check.url;
    } else {
      const envMetal = getEnvMetalUrl();
      if (envMetal) {
        const check = validateMetalBaseUrl(envMetal);
        if (check.ok) validatedMetalUrl = check.url;
      }
    }

    const ctx: CopilotContextSnapshot = body.context && typeof body.context === 'object' ? body.context : {};
    const apiKey = getGeminiApiKey();
    const preferMetal = body.preferMetal === true;
    const systemPrompt = buildSystemPrompt(ctx);

    const state: ToolExecutionState = {
      actions: [],
      places: [],
      powderRuns: [],
    };

    // Primary path: Gemini Function Calling Loop
    if (apiKey && !preferMetal) {
      const primaryModel = getChatModel();
      const contents = [...history, { role: 'user', parts: [{ text: message }] }];
      const requestBody = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        tools: [{ functionDeclarations: COPILOT_FUNCTION_DECLARATIONS }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
      };

      let usedModel = primaryModel;
      let geminiResult = await callGeminiGenerateContent(primaryModel, apiKey, requestBody, fetchImpl);

      if (!geminiResult.ok && geminiResult.retryable && primaryModel !== FALLBACK_CHAT_MODEL) {
        usedModel = FALLBACK_CHAT_MODEL;
        geminiResult = await callGeminiGenerateContent(FALLBACK_CHAT_MODEL, apiKey, requestBody, fetchImpl);
      }

      if (geminiResult.ok) {
        const firstParts = geminiResult.data.candidates?.[0]?.content?.parts ?? [];
        const functionCalls = firstParts
          .map((p) => p.functionCall)
          .filter((fc): fc is { name: string; args?: Record<string, unknown> } => Boolean(fc?.name));

        let replyText = firstParts
          .map((p) => p.text ?? '')
          .join(' ')
          .trim();

        if (functionCalls.length > 0) {
          const functionResponses: GeminiPart[] = [];
          for (const fc of functionCalls) {
            const toolResult = await executeCopilotToolCall(
              fc.name,
              fc.args ?? {},
              ctx,
              state,
              fetchImpl,
            );
            functionResponses.push({
              functionResponse: {
                name: fc.name,
                response: { result: toolResult },
              },
            });
          }

          // Second pass for spoken-friendly summary
          const secondContents = [
            ...contents,
            { role: 'model', parts: firstParts },
            { role: 'user', parts: functionResponses },
          ];
          const secondPass = await callGeminiGenerateContent(
            usedModel,
            apiKey,
            {
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: secondContents,
              generationConfig: { temperature: 0.3, maxOutputTokens: 300 },
            },
            fetchImpl,
          );
          if (secondPass.ok) {
            const secondText = (secondPass.data.candidates?.[0]?.content?.parts ?? [])
              .map((p) => p.text ?? '')
              .join(' ')
              .trim();
            if (secondText) {
              replyText = secondText;
            }
          }

          if (!replyText) {
            replyText =
              state.places.length > 0
                ? `Found ${state.places[0].name} (${state.places[0].distanceM}m away) and updated the map.`
                : state.powderRuns.length > 0
                  ? `Showing ${state.powderRuns.length} top powder runs on the map.`
                  : 'Map layers and mountain status updated.';
          }
        }

        res.json({
          reply: replyText || 'Ready to help on the mountain.',
          actions: state.actions,
          places: state.places,
          powderRuns: state.powderRuns,
          provider: 'gemini',
          model: usedModel,
          ...(state.avalancheBrief ? { avalancheBrief: state.avalancheBrief } : {}),
        });
        return;
      }
    }

    // Fallback path: Colab GPU Metal / OpenAI-Compatible endpoint
    if (validatedMetalUrl) {
      const metalModel = process.env.GOOGLE_METAL_MODEL || 'qwen4-35b';
      try {
        const metalRes = await fetchImpl(`${validatedMetalUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: metalModel,
            temperature: 0.3,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content: `${systemPrompt}\nRespond strictly with JSON: {"reply": string, "actions": Array, "placeQuery"?: string, "placeHints"?: string[], "dietary"?: string}.`,
              },
              ...history.map((h) => ({
                role: h.role === 'model' ? 'assistant' : 'user',
                content: h.parts[0].text,
              })),
              { role: 'user', content: message },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (metalRes.ok) {
          const metalJson = (await metalRes.json()) as {
            model?: string;
            choices?: Array<{ message?: { content?: string } }>;
          };
          const rawContent = metalJson.choices?.[0]?.message?.content ?? '{}';
          let parsed: {
            reply?: string;
            actions?: Array<Record<string, unknown>>;
            placeQuery?: string;
            placeHints?: string[];
            dietary?: string;
          } = {};
          try {
            parsed = JSON.parse(rawContent) as typeof parsed;
          } catch {
            parsed = { reply: rawContent };
          }

          if (Array.isArray(parsed.actions)) {
            for (const act of parsed.actions) {
              if (act && typeof act.type === 'string') {
                state.actions.push(act as CopilotAction);
              }
            }
          }

          if (parsed.placeQuery || (Array.isArray(parsed.placeHints) && parsed.placeHints.length > 0)) {
            await executeCopilotToolCall(
              'search_places_and_navigate',
              {
                query: parsed.placeQuery || message,
                place_hints: parsed.placeHints ?? [],
                dietary: parsed.dietary,
              },
              ctx,
              state,
              fetchImpl,
            );
          }

          res.json({
            reply: parsed.reply || 'Updated map from Metal assistant.',
            actions: state.actions,
            places: state.places,
            powderRuns: state.powderRuns,
            provider: 'metal',
            model: metalJson.model || metalModel,
            ...(state.avalancheBrief ? { avalancheBrief: state.avalancheBrief } : {}),
          });
          return;
        }
      } catch {
        // Fall through to 503
      }
    }

    res.status(503).json({
      error: 'Copilot AI backend is unavailable or not configured.',
    });
  });

  // 4. POST /api/copilot/live-token
  router.post('/live-token', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkLiveTokenLimit(ip)) {
      res.status(429).json({ error: 'Live token rate limit exceeded (8 tokens per 10 minutes).' });
      return;
    }

    if (!isOriginAllowedForLiveToken(req)) {
      res.status(403).json({ error: 'Origin not allowed for live voice token.' });
      return;
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      res.status(503).json({ error: 'Gemini Live API key is not configured.' });
      return;
    }

    const nowMs = Date.now();
    const expireTime = new Date(nowMs + 15 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(nowMs + 60 * 1000).toISOString();

    try {
      const upstream = await fetchImpl(
        'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            uses: 1,
            expireTime,
            newSessionExpireTime,
          }),
          signal: AbortSignal.timeout(8000),
        },
      );

      if (!upstream.ok) {
        res.status(502).json({
          error: `Failed to mint Gemini Live ephemeral token (${upstream.status}).`,
        });
        return;
      }

      const data = (await upstream.json()) as { name?: string };
      if (!data.name) {
        res.status(502).json({ error: 'Gemini auth_tokens response missing token name.' });
        return;
      }

      res.json({
        token: data.name,
        model: LIVE_MODEL,
        wsUrl: GEMINI_LIVE_WS_URL,
        defaultVoice: 'Aoede',
        expiresAt: expireTime,
      });
    } catch {
      res.status(502).json({ error: 'Gemini Live token service unreachable.' });
    }
  });

  return router;
}
