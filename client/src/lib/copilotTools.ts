import { apiUrl } from './api';

export interface CopilotPlaceResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  distanceM?: number;
  category?: string;
  dietaryNote?: string;
  source?: string;
}

export type CopilotBasemapMode = 'winter' | 'satellite' | 'topo' | 'night';
export type CopilotCompassMode = 'heading' | 'north' | 'mountain';
export type CopilotPanelId =
  | 'sos'
  | 'channels'
  | 'add_attraction'
  | 'downloads'
  | 'explore'
  | 'weather';

export type CopilotAction =
  | {
      type: 'set_map_layers';
      showPowderRuns?: boolean;
      showAvalancheLayers?: boolean;
      showAttractions?: boolean;
      is3D?: boolean;
      basemapMode?: CopilotBasemapMode;
      compassMode?: CopilotCompassMode;
      squadHeatmap?: boolean;
      autoRoutes?: boolean;
      reason?: string;
    }
  | {
      type: 'navigate_to';
      targetName: string;
      lat: number;
      lng: number;
      subtitle?: string;
      mode?: 'ski' | 'walk' | 'drive';
    }
  | {
      type: 'fly_to';
      label: string;
      lat: number;
      lng: number;
      zoom?: number;
      pitch?: number;
    }
  | {
      type: 'switch_mountain';
      mountainQuery: string;
    }
  | {
      type: 'open_panel';
      panel: CopilotPanelId;
    }
  | {
      type: 'clear_route';
    }
  | {
      type: 'highlight_powder';
      runIds: string[];
      title?: string;
    };

export interface CopilotPowderRunSummary {
  edgeId: string;
  name: string;
  difficulty: string;
  score: number;
  tier: string;
  aspectCardinal: string;
  slopeDeg: number;
  topElevationM: number;
  center: [number, number];
  reasons?: string[];
}

export interface CopilotAvalancheSlopeBand {
  range: string;
  label: string;
  tone: 'caution' | 'moderate' | 'prime' | 'extreme';
}

export interface CopilotAvalancheBrief {
  summary: string;
  windAspectWarning?: string;
  slopeScale: CopilotAvalancheSlopeBand[];
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: CopilotAction[];
  places?: CopilotPlaceResult[];
  powderRuns?: CopilotPowderRunSummary[];
  avalancheBrief?: CopilotAvalancheBrief;
  provider?: string;
  model?: string;
  createdAt: number;
}

export interface CopilotLocalFeature {
  id?: string;
  name: string;
  kind: string;
  subtitle?: string;
  difficulty?: string;
  lat: number;
  lng: number;
  elevationM?: number;
}

export interface CopilotAttraction {
  id: string;
  title: string;
  category: string;
  lat: number;
  lng: number;
  elevation_m?: number | null;
  snow_condition?: string | null;
}

export interface CopilotWeatherSnapshot {
  snowfall24hCm?: number;
  snowfall72hCm?: number;
  snowfall7dCm?: number;
  summitTempC?: number | null;
  baseTempC?: number | null;
  windSpeedKmh?: number | null;
  windDirectionDeg?: number | null;
  freezingLevelM?: number | null;
  condition?: string;
}

export interface CopilotContextSnapshot {
  activeMountain: {
    id?: string;
    name: string;
    center: [number, number];
    baseElevationM?: number;
    summitElevationM?: number;
  };
  weather?: CopilotWeatherSnapshot | null;
  activeLayers: {
    showPowderRuns: boolean;
    showAvalancheLayers: boolean;
    showAttractions: boolean;
    is3D: boolean;
    basemapMode: string;
    compassMode: string;
    squadHeatmap?: boolean;
    autoRoutes?: boolean;
  };
  powderRuns: CopilotPowderRunSummary[];
  localFeatures: CopilotLocalFeature[];
  attractions: CopilotAttraction[];
  userPosition?: {
    lat: number;
    lng: number;
    elevationM?: number | null;
  } | null;
  squadMembersCount?: number;
}

export interface CopilotChatResponse {
  reply: string;
  actions: CopilotAction[];
  places: CopilotPlaceResult[];
  powderRuns: CopilotPowderRunSummary[];
  provider: string;
  model: string;
  avalancheBrief?: CopilotAvalancheBrief;
}

export interface CopilotLiveTokenResponse {
  token: string;
  model: string;
  wsUrl: string;
  defaultVoice: string;
  expiresAt: string;
}

export interface CopilotStatusResponse {
  ok: boolean;
  geminiChatAvailable: boolean;
  geminiLiveAvailable: boolean;
  metalConfigured: boolean;
  chatModel: string;
  liveModel: string;
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters: {
    type: 'OBJECT';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const COPILOT_FUNCTION_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: 'set_map_layers',
    description:
      'Toggle or configure AlpineSync map layers, 3D terrain, basemap style, compass mode, or squad overlays.',
    parameters: {
      type: 'OBJECT',
      properties: {
        show_powder_runs: {
          type: 'BOOLEAN',
          description: 'Show or hide the ranked powder run overlay.',
        },
        show_avalanche_layers: {
          type: 'BOOLEAN',
          description: 'Show or hide the avalanche slope-angle & terrain-trap layers.',
        },
        show_attractions: {
          type: 'BOOLEAN',
          description: 'Show or hide community mountain attractions and stashes.',
        },
        is_3d: {
          type: 'BOOLEAN',
          description: 'Enable 3D terrain perspective (true) or flat 2D map (false).',
        },
        basemap_mode: {
          type: 'STRING',
          enum: ['winter', 'satellite', 'topo', 'night'],
          description: 'Map basemap visual style.',
        },
        compass_mode: {
          type: 'STRING',
          enum: ['heading', 'north', 'mountain'],
          description: 'Map camera compass orientation mode.',
        },
        squad_heatmap: {
          type: 'BOOLEAN',
          description: 'Show or hide squad activity heatmap.',
        },
        auto_routes: {
          type: 'BOOLEAN',
          description: 'Show or hide automatic squad intercept routes.',
        },
        reason: {
          type: 'STRING',
          description: 'Brief explanation for the layer change.',
        },
      },
    },
  },
  {
    name: 'get_powder_report',
    description:
      'Return the top-scored powder runs and snow preservation context for the active mountain.',
    parameters: {
      type: 'OBJECT',
      properties: {
        min_score: {
          type: 'NUMBER',
          description: 'Optional minimum powder score threshold (0-100).',
        },
        difficulty: {
          type: 'STRING',
          description: 'Optional piste difficulty filter (green, blue, red, black, yellow).',
        },
        limit: {
          type: 'NUMBER',
          description: 'Maximum number of runs to highlight (default 5).',
        },
      },
    },
  },
  {
    name: 'search_places_and_navigate',
    description:
      'Search for local restaurants, vegan lunch spots, lodges, lifts, or mountain places near the active resort and optionally route to the best match.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Search query such as "vegan lunch", "coffee", or a specific place name.',
        },
        place_hints: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Up to 4 real known local place names near the active mountain.',
        },
        dietary: {
          type: 'STRING',
          description: 'Optional dietary requirement such as "vegan" or "gluten-free".',
        },
        auto_navigate: {
          type: 'BOOLEAN',
          description: 'Whether to immediately start navigation to the top result.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'fly_to_location',
    description: 'Smoothly pan and zoom the 3D mountain map to specific coordinates.',
    parameters: {
      type: 'OBJECT',
      properties: {
        label: {
          type: 'STRING',
          description: 'Human-readable label for the target location.',
        },
        lat: {
          type: 'NUMBER',
          description: 'Latitude in decimal degrees.',
        },
        lng: {
          type: 'NUMBER',
          description: 'Longitude in decimal degrees.',
        },
        zoom: {
          type: 'NUMBER',
          description: 'Optional map zoom level (12-17).',
        },
        pitch: {
          type: 'NUMBER',
          description: 'Optional 3D camera pitch in degrees (0-70).',
        },
      },
      required: ['label', 'lat', 'lng'],
    },
  },
  {
    name: 'switch_mountain',
    description: 'Switch the active ski resort or mountain area by name or ID.',
    parameters: {
      type: 'OBJECT',
      properties: {
        mountain_query: {
          type: 'STRING',
          description: 'Name or slug of the ski resort or mountain to load.',
        },
      },
      required: ['mountain_query'],
    },
  },
  {
    name: 'get_mountain_status',
    description:
      'Read current live weather, snowfall, wind, freezing level, and active layer status for the active mountain.',
    parameters: {
      type: 'OBJECT',
      properties: {
        include_squad: {
          type: 'BOOLEAN',
          description: 'Include squad member count and overlay status.',
        },
      },
    },
  },
  {
    name: 'open_app_panel',
    description: 'Open an AlpineSync app panel or tool drawer.',
    parameters: {
      type: 'OBJECT',
      properties: {
        panel: {
          type: 'STRING',
          enum: ['sos', 'channels', 'add_attraction', 'downloads', 'explore', 'weather'],
          description: 'Target panel identifier to open.',
        },
      },
      required: ['panel'],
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

export function buildCopilotSystemPrompt(ctx: CopilotContextSnapshot): string {
  const m = ctx.activeMountain;
  const w = ctx.weather;
  const weatherLine = w
    ? `Weather: 24h snow ${w.snowfall24hCm ?? 0}cm, 72h snow ${w.snowfall72hCm ?? 0}cm, summit temp ${w.summitTempC ?? 'n/a'}C, wind ${w.windSpeedKmh ?? 'n/a'} km/h @ ${w.windDirectionDeg ?? 'n/a'}deg, freezing level ${w.freezingLevelM ?? 'n/a'}m.`
    : 'Weather: live telemetry unavailable.';

  const topRuns = ctx.powderRuns
    .slice(0, 5)
    .map(
      (r) =>
        `${r.name} (${r.difficulty}, score ${r.score}/100, ${r.aspectCardinal}, ${Math.round(r.slopeDeg)}deg, ${Math.round(r.topElevationM)}m)`,
    )
    .join('; ');

  const localSample = ctx.localFeatures
    .slice(0, 12)
    .map((f) => `${f.name} [${f.kind}]`)
    .join(', ');

  const attractionSample = ctx.attractions
    .slice(0, 8)
    .map((a) => `${a.title} [${a.category}]`)
    .join(', ');

  return [
    'You are Alpine Copilot, a concise, safety-first alpine ski & backcountry voice assistant inside AlpineSync.',
    `Active mountain: ${m.name} (center lng=${m.center[0].toFixed(4)}, lat=${m.center[1].toFixed(4)}, base=${m.baseElevationM ?? 'n/a'}m, summit=${m.summitElevationM ?? 'n/a'}m).`,
    weatherLine,
    `Active layers: powder=${ctx.activeLayers.showPowderRuns}, avalanche=${ctx.activeLayers.showAvalancheLayers}, attractions=${ctx.activeLayers.showAttractions}, 3D=${ctx.activeLayers.is3D}, basemap=${ctx.activeLayers.basemapMode}, compass=${ctx.activeLayers.compassMode}.`,
    topRuns ? `Top powder runs: ${topRuns}.` : 'Top powder runs: none scored.',
    localSample ? `Loaded local features: ${localSample}.` : '',
    attractionSample ? `Community attractions: ${attractionSample}.` : '',
    'Rules:',
    '1. Keep spoken responses crisp (1-3 sentences), natural, and grounded ONLY in provided context or tool results.',
    '2. When asked about powder AND avalanche/slope layers, call set_map_layers(show_powder_runs=true, show_avalanche_layers=true) AND get_powder_report.',
    '3. When asked for food, vegan lunch, or places, ALWAYS call search_places_and_navigate with up to 4 real known local place_hints near the active mountain. Never fabricate coordinates.',
    '4. Never give false safety guarantees on avalanche terrain; cite slope angle bands (30-45 deg prime avalanche) and wind loading.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function fetchCopilotJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Copilot HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function fetchCopilotStatus(): Promise<CopilotStatusResponse> {
  return fetchCopilotJson<CopilotStatusResponse>('/api/copilot/status');
}

export function sendCopilotChat(payload: {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  context: CopilotContextSnapshot;
  metalBaseUrl?: string;
  preferMetal?: boolean;
}): Promise<CopilotChatResponse> {
  return fetchCopilotJson<CopilotChatResponse>('/api/copilot/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function searchCopilotPlaces(payload: {
  query: string;
  placeHints?: string[];
  mountainName: string;
  center: [number, number];
  dietary?: string;
  localSpots?: Array<{
    name: string;
    subtitle?: string;
    lat: number;
    lng: number;
    kind?: string;
  }>;
}): Promise<{ places: CopilotPlaceResult[] }> {
  return fetchCopilotJson<{ places: CopilotPlaceResult[] }>('/api/copilot/places', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchLiveVoiceToken(): Promise<CopilotLiveTokenResponse> {
  return fetchCopilotJson<CopilotLiveTokenResponse>('/api/copilot/live-token', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
