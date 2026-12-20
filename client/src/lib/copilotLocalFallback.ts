import type {
  CopilotAction,
  CopilotAvalancheBrief,
  CopilotBasemapMode,
  CopilotChatResponse,
  CopilotCompassMode,
  CopilotContextSnapshot,
  CopilotPanelId,
  CopilotPlaceResult,
  CopilotPowderRunSummary,
} from './copilotTools';

const AVALANCHE_SLOPE_SCALE: CopilotAvalancheBrief['slopeScale'] = [
  { range: '27-30°', label: 'Caution', tone: 'caution' },
  { range: '30-35°', label: 'Moderate', tone: 'moderate' },
  { range: '35-45°', label: 'Prime Avy', tone: 'prime' },
  { range: '45°+', label: 'Extreme', tone: 'extreme' },
];

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function degToCardinal(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  return CARDINALS[Math.round(normalized / 45) % 8];
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function buildAvalancheBrief(ctx: CopilotContextSnapshot): CopilotAvalancheBrief {
  const w = ctx.weather;
  const snow24 = w?.snowfall24hCm ?? 0;
  const snow72 = w?.snowfall72hCm ?? snow24;
  const windKmh = w?.windSpeedKmh ?? null;
  const windDeg = w?.windDirectionDeg ?? null;

  let windAspectWarning: string | undefined;
  if (typeof windDeg === 'number' && Number.isFinite(windDeg)) {
    const windFrom = degToCardinal(windDeg);
    const leeward = degToCardinal(windDeg + 180);
    windAspectWarning = `Wind ${windKmh ?? '--'} km/h from ${windFrom} loads ${leeward}-facing leeward slopes.`;
  }

  const parts: string[] = [
    `Avalanche slope-angle layer enabled for ${ctx.activeMountain.name}.`,
  ];
  if (snow24 > 0 || snow72 > 0) {
    parts.push(`Recent snow: ${snow24}cm (24h) / ${snow72}cm (72h).`);
  }
  if (windAspectWarning) {
    parts.push(windAspectWarning);
  }

  return {
    summary: parts.join(' '),
    windAspectWarning,
    slopeScale: AVALANCHE_SLOPE_SCALE,
  };
}

interface CandidateMatch {
  place: CopilotPlaceResult;
  score: number;
}

function findLocalTarget(query: string, ctx: CopilotContextSnapshot): CopilotPlaceResult | null {
  const cleaned = query
    .toLowerCase()
    .replace(/^(the|a|an)\s+/i, '')
    .replace(/[.?!]+$/, '')
    .trim();
  if (!cleaned) return null;

  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  const refLat = ctx.userPosition?.lat ?? ctx.activeMountain.center[1];
  const refLng = ctx.userPosition?.lng ?? ctx.activeMountain.center[0];

  const candidates: CandidateMatch[] = [];

  for (const feat of ctx.localFeatures) {
    const hay = `${feat.name} ${feat.subtitle ?? ''} ${feat.kind}`.toLowerCase();
    let score = 0;
    if (feat.name.toLowerCase() === cleaned) score += 100;
    else if (feat.name.toLowerCase().includes(cleaned)) score += 60;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 18;
    }
    if (score > 0) {
      candidates.push({
        score,
        place: {
          id: feat.id || `feat:${feat.name.toLowerCase().replace(/\s+/g, '-')}`,
          name: feat.name,
          subtitle: feat.subtitle || `${feat.kind}${feat.difficulty ? ` · ${feat.difficulty}` : ''}`,
          lat: feat.lat,
          lng: feat.lng,
          distanceM: haversineMeters(refLat, refLng, feat.lat, feat.lng),
          category: feat.kind,
          source: 'offline-map',
        },
      });
    }
  }

  for (const attr of ctx.attractions) {
    const hay = `${attr.title} ${attr.category} ${attr.snow_condition ?? ''}`.toLowerCase();
    let score = 0;
    if (attr.title.toLowerCase() === cleaned) score += 100;
    else if (attr.title.toLowerCase().includes(cleaned)) score += 60;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 18;
    }
    if (score > 0) {
      candidates.push({
        score,
        place: {
          id: attr.id,
          name: attr.title,
          subtitle: attr.category.replace(/_/g, ' '),
          lat: attr.lat,
          lng: attr.lng,
          distanceM: haversineMeters(refLat, refLng, attr.lat, attr.lng),
          category: attr.category,
          source: 'community-attraction',
        },
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.place ?? null;
}

export function runLocalCopilotFallback(
  prompt: string,
  ctx: CopilotContextSnapshot,
): CopilotChatResponse {
  const text = prompt.trim();
  const actions: CopilotAction[] = [];
  const places: CopilotPlaceResult[] = [];
  let powderRuns: CopilotPowderRunSummary[] = [];
  let avalancheBrief: CopilotAvalancheBrief | undefined;
  const replyParts: string[] = [];

  const layerPatch: Extract<CopilotAction, { type: 'set_map_layers' }> = {
    type: 'set_map_layers',
  };
  let hasLayerPatch = false;
  const layerReasons: string[] = [];

  // 1. Powder queries
  const wantsPowder = /\b(powder|pow|fresh\s*snow|stash|stashes|deep\s*snow|untouched)\b/i.test(
    text,
  );
  if (wantsPowder) {
    layerPatch.showPowderRuns = true;
    hasLayerPatch = true;
    layerReasons.push('powder runs');
    powderRuns = ctx.powderRuns.slice(0, 4);
    if (powderRuns.length > 0) {
      actions.push({
        type: 'highlight_powder',
        runIds: powderRuns.map((r) => r.edgeId),
        title: 'Top Powder Runs',
      });
      const summaryList = powderRuns
        .slice(0, 3)
        .map((r) => `${r.name} (${r.score}/100, ${r.aspectCardinal})`)
        .join(', ');
      replyParts.push(`Powder layer is on. Top picks at ${ctx.activeMountain.name}: ${summaryList}.`);
    } else {
      replyParts.push(
        `Powder layer is on for ${ctx.activeMountain.name}; no scored powder candidates are loaded yet.`,
      );
    }
  }

  // 2. Avalanche / slope angle queries
  const wantsAvalanche = /\b(avalanche|avy|slope\s*angle|steep|slide|terrain\s*trap)\b/i.test(
    text,
  );
  if (wantsAvalanche) {
    layerPatch.showAvalancheLayers = true;
    hasLayerPatch = true;
    layerReasons.push('avalanche slope layers');
    avalancheBrief = buildAvalancheBrief(ctx);
    replyParts.push(avalancheBrief.summary);
  }

  // 3. 3D / 2D terrain
  if (/\b(3d|three[- ]?d)\b/i.test(text) && !/\b2d\b/i.test(text)) {
    layerPatch.is3D = true;
    hasLayerPatch = true;
    layerReasons.push('3D terrain');
    replyParts.push('Switched map to 3D terrain view.');
  } else if (/\b(2d|flat\s*map)\b/i.test(text)) {
    layerPatch.is3D = false;
    hasLayerPatch = true;
    layerReasons.push('2D map');
    replyParts.push('Switched map to 2D flat view.');
  }

  // 4. Basemap modes
  let basemapMode: CopilotBasemapMode | undefined;
  if (/\bsatellite\b/i.test(text)) basemapMode = 'satellite';
  else if (/\btopo(graphic)?\b/i.test(text)) basemapMode = 'topo';
  else if (/\bnight\b/i.test(text)) basemapMode = 'night';
  else if (/\bwinter\b/i.test(text) && /\b(map|basemap|style|mode)\b/i.test(text)) {
    basemapMode = 'winter';
  }
  if (basemapMode) {
    layerPatch.basemapMode = basemapMode;
    hasLayerPatch = true;
    layerReasons.push(`${basemapMode} basemap`);
    replyParts.push(`Switched basemap to ${basemapMode}.`);
  }

  // 5. Compass modes
  let compassMode: CopilotCompassMode | undefined;
  if (/\b(compass|orient|orientation)\b/i.test(text) || /\b(heading|north\s*up|mountain\s*mode)\b/i.test(text)) {
    if (/\bheading\b/i.test(text)) compassMode = 'heading';
    else if (/\bnorth\b/i.test(text)) compassMode = 'north';
    else if (/\bmountain\b/i.test(text)) compassMode = 'mountain';
  }
  if (compassMode) {
    layerPatch.compassMode = compassMode;
    hasLayerPatch = true;
    layerReasons.push(`${compassMode} compass`);
    replyParts.push(`Compass mode set to ${compassMode}.`);
  }

  // 6. Squad heatmap / auto-routes
  if (/\b(squad\s*heatmap|heatmap)\b/i.test(text)) {
    const turnOff = /\b(hide|off|disable)\b/i.test(text);
    layerPatch.squadHeatmap = !turnOff;
    hasLayerPatch = true;
    layerReasons.push('squad heatmap');
    replyParts.push(`Squad heatmap ${turnOff ? 'hidden' : 'enabled'}.`);
  }
  if (/\b(auto[- ]?routes?|intercept\s*routes?)\b/i.test(text)) {
    const turnOff = /\b(hide|off|disable)\b/i.test(text);
    layerPatch.autoRoutes = !turnOff;
    hasLayerPatch = true;
    layerReasons.push('auto-routes');
    replyParts.push(`Squad auto-routes ${turnOff ? 'hidden' : 'enabled'}.`);
  }

  if (hasLayerPatch) {
    layerPatch.reason = layerReasons.join(', ');
    actions.unshift(layerPatch);
  }

  // 7. Clear route
  if (/\b(clear\s*route|cancel\s*route|stop\s*nav(?:igation)?|end\s*route|clear\s*navigation)\b/i.test(text)) {
    actions.push({ type: 'clear_route' });
    replyParts.push('Cleared active navigation route.');
  }

  // 8. Open panels
  const panelChecks: Array<[RegExp, CopilotPanelId, string]> = [
    [/\b(open|show)\s+(?:the\s+)?sos\b|\bsos\s+panel\b|\bemergency\b/i, 'sos', 'SOS'],
    [/\b(open|show)\s+(?:the\s+)?channels?\b|\bmountain\s+chat\b/i, 'channels', 'Channels'],
    [/\b(open|show)\s+(?:the\s+)?add\s+attraction\b|\bdrop\s+(?:a\s+)?spot\b/i, 'add_attraction', 'Add Attraction'],
    [/\b(open|show)\s+(?:the\s+)?downloads?\b|\boffline\s+packs?\b/i, 'downloads', 'Downloads'],
  ];
  for (const [re, panel, label] of panelChecks) {
    if (re.test(text)) {
      actions.push({ type: 'open_panel', panel });
      replyParts.push(`Opened ${label} panel.`);
    }
  }

  // 9. Local navigation ("navigate to ...", "take me to ...", "route to ...")
  const navMatch = text.match(
    /\b(?:navigate|take\s+me|route|directions?|guide\s+me|go)\s+to\s+(.+)/i,
  );
  if (navMatch?.[1]) {
    const rawTarget = navMatch[1].trim();
    const match = findLocalTarget(rawTarget, ctx);
    if (match) {
      places.push(match);
      actions.push({
        type: 'navigate_to',
        targetName: match.name,
        lat: match.lat,
        lng: match.lng,
        subtitle: match.subtitle,
      });
      replyParts.push(`Routing to ${match.name} (${match.subtitle}).`);
    } else {
      replyParts.push(
        `Offline mode could not find "${rawTarget}" in loaded features for ${ctx.activeMountain.name}. Reconnect to search external places.`,
      );
    }
  }

  // 10. Weather / mountain status
  if (
    /\b(weather|wind|snowfall|summit|temp|temperature|freezing|conditions?)\b/i.test(text) &&
    !wantsAvalanche
  ) {
    const w = ctx.weather;
    if (w) {
      replyParts.push(
        `${ctx.activeMountain.name}: 24h snow ${w.snowfall24hCm ?? 0}cm, summit ${w.summitTempC ?? '--'}°C, wind ${w.windSpeedKmh ?? '--'} km/h, freezing level ${w.freezingLevelM ?? '--'}m.`,
      );
    } else {
      replyParts.push(`Live weather telemetry for ${ctx.activeMountain.name} is unavailable offline.`);
    }
  }

  if (replyParts.length === 0) {
    replyParts.push(
      `Offline Copilot ready for ${ctx.activeMountain.name}. Ask to show powder runs, avalanche layers, 3D terrain, basemap modes, or navigate to a loaded run, lift, or attraction.`,
    );
  }

  return {
    reply: replyParts.join(' '),
    actions,
    places,
    powderRuns,
    provider: 'offline-engine',
    model: 'alpinesync-local-v1',
    avalancheBrief,
  };
}
