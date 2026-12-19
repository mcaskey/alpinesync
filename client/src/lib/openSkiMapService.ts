export type WorldContinent =
  | 'Europe'
  | 'North America'
  | 'Asia'
  | 'South America'
  | 'Oceania'
  | 'Africa';

export interface WorldSkiDestination {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  continent: WorldContinent;
  center: [number, number]; // [lng, lat]
  baseElevationM: number;
  summitElevationM: number;
  timezone: string;
}

export interface GlobalMountainSearchResult {
  id: string;
  source: 'openskimap' | 'openmeteo' | 'curated';
  featureType: 'skiArea' | 'run' | 'lift' | 'peak' | 'place';
  name: string;
  subtitle: string;
  center: [number, number]; // [lng, lat]
  minElevationM?: number;
  maxElevationM?: number;
  country?: string;
  countryCode?: string;
  region?: string;
  timezone?: string;
  difficulty?: string;
  liftType?: string;
  websites?: string[];
  difficultyStats?: Record<string, number>;
}

export const WORLD_SKI_DESTINATIONS: WorldSkiDestination[] = [
  // Europe
  {
    id: 'zermatt-cervinia',
    name: 'Zermatt-Cervinia',
    region: 'Valais / Aosta Valley',
    country: 'Switzerland / Italy',
    countryCode: 'CH',
    continent: 'Europe',
    center: [7.7491, 46.0207],
    baseElevationM: 1620,
    summitElevationM: 3883,
    timezone: 'Europe/Zurich',
  },
  {
    id: 'chamonix',
    name: 'Chamonix-Mont-Blanc',
    region: 'Haute-Savoie',
    country: 'France',
    countryCode: 'FR',
    continent: 'Europe',
    center: [6.8694, 45.9237],
    baseElevationM: 1035,
    summitElevationM: 3842,
    timezone: 'Europe/Paris',
  },
  {
    id: 'courchevel',
    name: 'Courchevel (Les 3 Vallées)',
    region: 'Savoie',
    country: 'France',
    countryCode: 'FR',
    continent: 'Europe',
    center: [6.6347, 45.4153],
    baseElevationM: 1300,
    summitElevationM: 2738,
    timezone: 'Europe/Paris',
  },
  {
    id: 'st-anton',
    name: 'St. Anton am Arlberg',
    region: 'Tyrol',
    country: 'Austria',
    countryCode: 'AT',
    continent: 'Europe',
    center: [10.2637, 47.1296],
    baseElevationM: 1304,
    summitElevationM: 2811,
    timezone: 'Europe/Vienna',
  },
  {
    id: 'verbier',
    name: 'Verbier (4 Vallées)',
    region: 'Valais',
    country: 'Switzerland',
    countryCode: 'CH',
    continent: 'Europe',
    center: [7.2286, 46.0961],
    baseElevationM: 1500,
    summitElevationM: 3330,
    timezone: 'Europe/Zurich',
  },
  {
    id: 'cortina',
    name: "Cortina d'Ampezzo",
    region: 'Veneto / Dolomites',
    country: 'Italy',
    countryCode: 'IT',
    continent: 'Europe',
    center: [12.1357, 46.5405],
    baseElevationM: 1224,
    summitElevationM: 2930,
    timezone: 'Europe/Rome',
  },
  {
    id: 'are',
    name: 'Åre',
    region: 'Jämtland',
    country: 'Sweden',
    countryCode: 'SE',
    continent: 'Europe',
    center: [13.0819, 63.3990],
    baseElevationM: 380,
    summitElevationM: 1274,
    timezone: 'Europe/Stockholm',
  },
  // North America
  {
    id: 'vail',
    name: 'Vail',
    region: 'Colorado',
    country: 'United States',
    countryCode: 'US',
    continent: 'North America',
    center: [-106.3742, 39.6403],
    baseElevationM: 2475,
    summitElevationM: 3527,
    timezone: 'America/Denver',
  },
  {
    id: 'whistler-blackcomb',
    name: 'Whistler Blackcomb',
    region: 'British Columbia',
    country: 'Canada',
    countryCode: 'CA',
    continent: 'North America',
    center: [-122.9574, 50.1163],
    baseElevationM: 653,
    summitElevationM: 2284,
    timezone: 'America/Vancouver',
  },
  {
    id: 'jackson-hole',
    name: 'Jackson Hole',
    region: 'Wyoming',
    country: 'United States',
    countryCode: 'US',
    continent: 'North America',
    center: [-110.8279, 43.5875],
    baseElevationM: 1924,
    summitElevationM: 3185,
    timezone: 'America/Denver',
  },
  {
    id: 'aspen-snowmass',
    name: 'Aspen Snowmass',
    region: 'Colorado',
    country: 'United States',
    countryCode: 'US',
    continent: 'North America',
    center: [-106.9491, 39.2084],
    baseElevationM: 2473,
    summitElevationM: 3813,
    timezone: 'America/Denver',
  },
  {
    id: 'park-city',
    name: 'Park City Mountain',
    region: 'Utah',
    country: 'United States',
    countryCode: 'US',
    continent: 'North America',
    center: [-111.5080, 40.6514],
    baseElevationM: 2073,
    summitElevationM: 3056,
    timezone: 'America/Denver',
  },
  {
    id: 'palisades-tahoe',
    name: 'Palisades Tahoe',
    region: 'California',
    country: 'United States',
    countryCode: 'US',
    continent: 'North America',
    center: [-120.2357, 39.1969],
    baseElevationM: 1890,
    summitElevationM: 2758,
    timezone: 'America/Los_Angeles',
  },
  {
    id: 'mammoth',
    name: 'Mammoth Mountain',
    region: 'California',
    country: 'United States',
    countryCode: 'US',
    continent: 'North America',
    center: [-119.0326, 37.6308],
    baseElevationM: 2424,
    summitElevationM: 3369,
    timezone: 'America/Los_Angeles',
  },
  {
    id: 'revelstoke',
    name: 'Revelstoke Mountain',
    region: 'British Columbia',
    country: 'Canada',
    countryCode: 'CA',
    continent: 'North America',
    center: [-118.1631, 50.9585],
    baseElevationM: 512,
    summitElevationM: 2225,
    timezone: 'America/Vancouver',
  },
  // Asia
  {
    id: 'niseko-united',
    name: 'Niseko United',
    region: 'Hokkaido',
    country: 'Japan',
    countryCode: 'JP',
    continent: 'Asia',
    center: [140.6547, 42.8622],
    baseElevationM: 255,
    summitElevationM: 1200,
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'hakuba-valley',
    name: 'Hakuba Valley',
    region: 'Nagano',
    country: 'Japan',
    countryCode: 'JP',
    continent: 'Asia',
    center: [137.8371, 36.6982],
    baseElevationM: 760,
    summitElevationM: 1831,
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'gudauri',
    name: 'Gudauri',
    region: 'Mtskheta-Mtianeti',
    country: 'Georgia',
    countryCode: 'GE',
    continent: 'Asia',
    center: [44.4762, 42.4785],
    baseElevationM: 1993,
    summitElevationM: 3276,
    timezone: 'Asia/Tbilisi',
  },
  // South America
  {
    id: 'valle-nevado',
    name: 'Valle Nevado',
    region: 'Santiago Metropolitan',
    country: 'Chile',
    countryCode: 'CL',
    continent: 'South America',
    center: [-70.2494, -33.3547],
    baseElevationM: 2860,
    summitElevationM: 3670,
    timezone: 'America/Santiago',
  },
  {
    id: 'cerro-catedral',
    name: 'Cerro Catedral',
    region: 'Río Negro',
    country: 'Argentina',
    countryCode: 'AR',
    continent: 'South America',
    center: [-71.4408, -41.1647],
    baseElevationM: 1030,
    summitElevationM: 2180,
    timezone: 'America/Argentina/Buenos_Aires',
  },
  // Oceania
  {
    id: 'cardrona',
    name: 'Cardrona Alpine Resort',
    region: 'Otago',
    country: 'New Zealand',
    countryCode: 'NZ',
    continent: 'Oceania',
    center: [168.9486, -44.8725],
    baseElevationM: 1260,
    summitElevationM: 1860,
    timezone: 'Pacific/Auckland',
  },
  {
    id: 'the-remarkables',
    name: 'The Remarkables',
    region: 'Otago',
    country: 'New Zealand',
    countryCode: 'NZ',
    continent: 'Oceania',
    center: [168.8136, -45.0539],
    baseElevationM: 1580,
    summitElevationM: 1943,
    timezone: 'Pacific/Auckland',
  },
  {
    id: 'perisher',
    name: 'Perisher',
    region: 'New South Wales',
    country: 'Australia',
    countryCode: 'AU',
    continent: 'Oceania',
    center: [148.4106, -36.4050],
    baseElevationM: 1605,
    summitElevationM: 2034,
    timezone: 'Australia/Sydney',
  },
  // Africa
  {
    id: 'afriski',
    name: 'Afriski Mountain Resort',
    region: 'Butha-Buthe',
    country: 'Lesotho',
    countryCode: 'LS',
    continent: 'Africa',
    center: [28.7278, -28.8236],
    baseElevationM: 3030,
    summitElevationM: 3222,
    timezone: 'Africa/Maseru',
  },
];

function haversineKm(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestWorldDestination(
  lat: number,
  lng: number,
): { destination: WorldSkiDestination; distanceKm: number } {
  let best = WORLD_SKI_DESTINATIONS[0];
  let bestDistKm = Infinity;

  for (const dest of WORLD_SKI_DESTINATIONS) {
    const d = haversineKm(lng, lat, dest.center[0], dest.center[1]);
    if (d < bestDistKm) {
      bestDistKm = d;
      best = dest;
    }
  }

  return {
    destination: best,
    distanceKm: Math.round(bestDistKm * 10) / 10,
  };
}

function extractCenterFromGeometry(geometry: any): [number, number] | null {
  if (!geometry || !geometry.type || !geometry.coordinates) return null;
  const { type, coordinates } = geometry;

  if (type === 'Point' && Array.isArray(coordinates) && coordinates.length >= 2) {
    return [Number(coordinates[0]), Number(coordinates[1])];
  }
  if (type === 'LineString' && Array.isArray(coordinates) && coordinates.length > 0) {
    const mid = coordinates[Math.floor(coordinates.length / 2)];
    return Array.isArray(mid) && mid.length >= 2 ? [Number(mid[0]), Number(mid[1])] : null;
  }
  if (type === 'MultiLineString' && Array.isArray(coordinates) && coordinates.length > 0) {
    const line = coordinates[0];
    if (Array.isArray(line) && line.length > 0) {
      const mid = line[Math.floor(line.length / 2)];
      return Array.isArray(mid) && mid.length >= 2 ? [Number(mid[0]), Number(mid[1])] : null;
    }
  }
  if (type === 'Polygon' && Array.isArray(coordinates) && Array.isArray(coordinates[0])) {
    return averageRing(coordinates[0]);
  }
  if (
    type === 'MultiPolygon' &&
    Array.isArray(coordinates) &&
    Array.isArray(coordinates[0]) &&
    Array.isArray(coordinates[0][0])
  ) {
    return averageRing(coordinates[0][0]);
  }
  return null;
}

function averageRing(ring: any[]): [number, number] | null {
  if (!ring.length) return null;
  let sumLng = 0;
  let sumLat = 0;
  let count = 0;
  for (const pt of ring) {
    if (Array.isArray(pt) && pt.length >= 2) {
      sumLng += Number(pt[0]);
      sumLat += Number(pt[1]);
      count += 1;
    }
  }
  if (count === 0) return null;
  return [sumLng / count, sumLat / count];
}

function parseOpenSkiMapFeature(feature: any): GlobalMountainSearchResult | null {
  const props = feature?.properties ?? {};
  const center = extractCenterFromGeometry(feature?.geometry);
  if (!center || !Number.isFinite(center[0]) || !Number.isFinite(center[1])) return null;

  const rawType = String(props.type ?? 'skiArea');
  const featureType: GlobalMountainSearchResult['featureType'] =
    rawType === 'run' ? 'run' : rawType === 'lift' ? 'lift' : 'skiArea';

  const name = String(props.name ?? props.ref ?? '').trim();
  if (!name) return null;

  const places = Array.isArray(props.places) ? props.places : [];
  const firstPlace = places[0]?.localized?.en ?? places[0] ?? {};
  const region = firstPlace.region ?? undefined;
  const country = firstPlace.country ?? undefined;
  const countryCode = places[0]?.iso3166_1Alpha2 ?? firstPlace.iso3166_1Alpha2 ?? undefined;

  const stats = props.statistics ?? {};
  const minElev =
    typeof stats.minElevation === 'number'
      ? Math.round(stats.minElevation)
      : typeof props.minElevation === 'number'
        ? Math.round(props.minElevation)
        : undefined;
  const maxElev =
    typeof stats.maxElevation === 'number'
      ? Math.round(stats.maxElevation)
      : typeof props.maxElevation === 'number'
        ? Math.round(props.maxElevation)
        : undefined;

  const locationLabel = [region, country].filter(Boolean).join(', ');
  const typeLabel =
    featureType === 'skiArea'
      ? 'Ski Area'
      : featureType === 'run'
        ? `Run${props.difficulty ? ` (${props.difficulty})` : ''}`
        : `Lift${props.liftType ? ` (${props.liftType})` : ''}`;

  const difficultyStats: Record<string, number> | undefined =
    stats.runs?.byDifficulty && typeof stats.runs.byDifficulty === 'object'
      ? Object.fromEntries(
          Object.entries(stats.runs.byDifficulty).map(([k, v]: [string, any]) => [
            k,
            typeof v === 'number' ? v : Number(v?.count ?? 0),
          ]),
        )
      : undefined;

  return {
    id: `osm:${featureType}:${String(props.id ?? name)}`,
    source: 'openskimap',
    featureType,
    name,
    subtitle: [typeLabel, locationLabel].filter(Boolean).join(' · '),
    center,
    minElevationM: minElev,
    maxElevationM: maxElev,
    country,
    countryCode,
    region,
    difficulty: typeof props.difficulty === 'string' ? props.difficulty : undefined,
    liftType: typeof props.liftType === 'string' ? props.liftType : undefined,
    websites: Array.isArray(props.websites) ? props.websites : undefined,
    difficultyStats,
  };
}

export async function searchGlobalMountains(
  query: string,
): Promise<GlobalMountainSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const openSkiUrl = `https://api.openskimap.org/search?query=${encodeURIComponent(trimmed)}`;
  const openMeteoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=6&language=en&format=json`;

  const [skiRes, geoRes] = await Promise.allSettled([
    fetch(openSkiUrl, { signal: AbortSignal.timeout(6000) }).then((r) =>
      r.ok ? r.json() : null,
    ),
    fetch(openMeteoUrl, { signal: AbortSignal.timeout(6000) }).then((r) =>
      r.ok ? r.json() : null,
    ),
  ]);

  const results: GlobalMountainSearchResult[] = [];

  if (skiRes.status === 'fulfilled' && skiRes.value) {
    const rawList = Array.isArray(skiRes.value)
      ? skiRes.value
      : Array.isArray(skiRes.value.features)
        ? skiRes.value.features
        : [];
    for (const feature of rawList) {
      const parsed = parseOpenSkiMapFeature(feature);
      if (parsed) results.push(parsed);
    }
  }

  if (geoRes.status === 'fulfilled' && Array.isArray(geoRes.value?.results)) {
    for (const place of geoRes.value.results) {
      if (typeof place.longitude !== 'number' || typeof place.latitude !== 'number') continue;
      const isPeak =
        typeof place.feature_code === 'string' &&
        (place.feature_code.startsWith('MT') || place.feature_code === 'PK');
      const elev =
        typeof place.elevation === 'number' ? Math.round(place.elevation) : undefined;
      const locationLabel = [place.admin1, place.country].filter(Boolean).join(', ');
      results.push({
        id: `om:${place.id ?? `${place.latitude},${place.longitude}`}`,
        source: 'openmeteo',
        featureType: isPeak ? 'peak' : 'place',
        name: String(place.name),
        subtitle: [
          isPeak ? 'Peak' : 'Mountain Place',
          locationLabel,
          elev !== undefined ? `${elev}m` : undefined,
        ]
          .filter(Boolean)
          .join(' · '),
        center: [place.longitude, place.latitude],
        maxElevationM: elev,
        country: place.country,
        countryCode: place.country_code,
        region: place.admin1,
        timezone: place.timezone,
      });
    }
  }

  return results;
}
