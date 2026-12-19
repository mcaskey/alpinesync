export type WindHoldRisk = 'low' | 'moderate' | 'high';

export interface ElevationWeatherSnapshot {
  elevationM: number;
  temperatureC: number;
  apparentTemperatureC: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  windDirectionDeg: number;
  snowfallCm: number;
  weatherCode: number;
  condition: string;
  surfacePressureHpa: number;
  visibilityM?: number;
  snowDepthCm?: number;
  uvIndex?: number;
}

export interface DailyForecastItem {
  date: string;
  weatherCode: number;
  condition: string;
  tempMaxC: number;
  tempMinC: number;
  snowfallCm: number;
  windGustsMaxKmh: number;
}

export interface MountainWeatherReport {
  lat: number;
  lng: number;
  timezone: string;
  fetchedAtMs: number;
  fromCache: boolean;
  summit: ElevationWeatherSnapshot;
  base: ElevationWeatherSnapshot;
  windHoldRisk: WindHoldRisk;
  freezingLevelM: number | null;
  snowfall24hCm: number;
  snowfall7dCm: number;
  dailyForecast: DailyForecastItem[];
}

export interface WeatherFetchOutcome {
  data: MountainWeatherReport | null;
  error: string | null;
}

const CACHE_PREFIX = 'alpinesync:weather:';

export function describeWmoCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Freezing Fog';
  if (code >= 51 && code <= 55) return 'Drizzle';
  if (code === 56 || code === 57) return 'Freezing Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code === 66 || code === 67) return 'Freezing Rain';
  if (code === 71) return 'Light Snow';
  if (code === 73) return 'Moderate Snow';
  if (code === 75) return 'Heavy Snow';
  if (code === 77) return 'Snow Grains';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code === 85 || code === 86) return 'Snow Showers';
  if (code === 95) return 'Thunderstorm';
  if (code === 96 || code === 99) return 'Thunderstorm with Hail';
  return 'Variable Conditions';
}

export function computeWindHoldRisk(
  windSpeedKmh: number,
  windGustsKmh: number,
): WindHoldRisk {
  if (windGustsKmh >= 70 || windSpeedKmh >= 50) return 'high';
  if (windGustsKmh >= 45 || windSpeedKmh >= 32) return 'moderate';
  return 'low';
}

function buildCacheKey(
  lat: number,
  lng: number,
  baseElevM?: number,
  summitElevM?: number,
): string {
  const b = typeof baseElevM === 'number' && Number.isFinite(baseElevM) ? Math.round(baseElevM) : 'auto';
  const s = typeof summitElevM === 'number' && Number.isFinite(summitElevM) ? Math.round(summitElevM) : 'auto';
  return `${CACHE_PREFIX}${lat.toFixed(3)},${lng.toFixed(3)}:${b}:${s}`;
}

function readCachedWeather(key: string): MountainWeatherReport | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MountainWeatherReport;
    if (!parsed || typeof parsed.fetchedAtMs !== 'number' || !parsed.summit || !parsed.base) {
      return null;
    }
    return { ...parsed, fromCache: true };
  } catch {
    return null;
  }
}

function writeCachedWeather(key: string, report: MountainWeatherReport): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(report));
  } catch {
    // Ignore quota errors
  }
}

function buildOpenMeteoUrl(lat: number, lng: number, elevM?: number): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(5),
    longitude: lng.toFixed(5),
    current:
      'temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,wind_direction_10m,snowfall,weather_code,surface_pressure',
    hourly:
      'temperature_2m,snowfall,snow_depth,freezing_level_height,visibility,wind_speed_10m,wind_gusts_10m,uv_index',
    daily:
      'snowfall_sum,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,weather_code',
    timezone: 'auto',
    forecast_days: '7',
  });
  if (typeof elevM === 'number' && Number.isFinite(elevM)) {
    params.set('elevation', String(Math.round(elevM)));
  }
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

function parseSnapshot(payload: any, fallbackElevM: number): ElevationWeatherSnapshot {
  const cur = payload?.current ?? {};
  const hourly = payload?.hourly ?? {};
  const weatherCode = Number(cur.weather_code ?? 0);
  const rawSnowDepthM = hourly.snow_depth?.[0];

  return {
    elevationM:
      typeof payload?.elevation === 'number'
        ? Math.round(payload.elevation)
        : Math.round(fallbackElevM),
    temperatureC: Number(cur.temperature_2m ?? 0),
    apparentTemperatureC: Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0),
    windSpeedKmh: Number(cur.wind_speed_10m ?? 0),
    windGustsKmh: Number(cur.wind_gusts_10m ?? cur.wind_speed_10m ?? 0),
    windDirectionDeg: Number(cur.wind_direction_10m ?? 0),
    snowfallCm: Number(cur.snowfall ?? 0),
    weatherCode,
    condition: describeWmoCode(weatherCode),
    surfacePressureHpa: Number(cur.surface_pressure ?? 1013.25),
    visibilityM:
      typeof hourly.visibility?.[0] === 'number' ? Number(hourly.visibility[0]) : undefined,
    snowDepthCm:
      typeof rawSnowDepthM === 'number' ? Math.round(rawSnowDepthM * 100) : undefined,
    uvIndex: typeof hourly.uv_index?.[0] === 'number' ? Number(hourly.uv_index[0]) : undefined,
  };
}

let lastWeatherError: string | null = null;

export function getLastWeatherError(): string | null {
  return lastWeatherError;
}

export async function fetchMountainWeatherWithStatus(
  lat: number,
  lng: number,
  baseElevM?: number,
  summitElevM?: number,
): Promise<WeatherFetchOutcome> {
  const cacheKey = buildCacheKey(lat, lng, baseElevM, summitElevM);

  try {
    const sameElevation =
      baseElevM !== undefined &&
      summitElevM !== undefined &&
      Math.round(baseElevM) === Math.round(summitElevM);

    const summitPromise = fetch(buildOpenMeteoUrl(lat, lng, summitElevM), {
      signal: AbortSignal.timeout(7000),
    });
    const basePromise =
      baseElevM !== undefined && !sameElevation
        ? fetch(buildOpenMeteoUrl(lat, lng, baseElevM), {
            signal: AbortSignal.timeout(7000),
          })
        : null;

    const summitRes = await summitPromise;
    if (!summitRes.ok) {
      throw new Error(`Open-Meteo HTTP ${summitRes.status}`);
    }
    const summitJson = await summitRes.json();

    let baseJson = summitJson;
    if (basePromise) {
      const baseRes = await basePromise;
      if (baseRes.ok) {
        baseJson = await baseRes.json();
      }
    }

    const summit = parseSnapshot(summitJson, summitElevM ?? summitJson?.elevation ?? 0);
    const base = parseSnapshot(baseJson, baseElevM ?? baseJson?.elevation ?? summit.elevationM);

    const hourlySnow: number[] = Array.isArray(summitJson?.hourly?.snowfall)
      ? summitJson.hourly.snowfall.slice(0, 24).map((v: any) => Number(v) || 0)
      : [];
    const daily = summitJson?.daily ?? {};
    const dates: string[] = Array.isArray(daily.time) ? daily.time : [];
    const dailyForecast: DailyForecastItem[] = dates.map((date, idx) => {
      const code = Number(daily.weather_code?.[idx] ?? 0);
      return {
        date,
        weatherCode: code,
        condition: describeWmoCode(code),
        tempMaxC: Number(daily.temperature_2m_max?.[idx] ?? 0),
        tempMinC: Number(daily.temperature_2m_min?.[idx] ?? 0),
        snowfallCm: Number(daily.snowfall_sum?.[idx] ?? 0),
        windGustsMaxKmh: Number(daily.wind_gusts_10m_max?.[idx] ?? 0),
      };
    });

    const snowfall24hCm =
      hourlySnow.length > 0
        ? Math.round(hourlySnow.reduce((acc, n) => acc + n, 0) * 10) / 10
        : Math.round((dailyForecast[0]?.snowfallCm ?? 0) * 10) / 10;

    const snowfall7dCm =
      Math.round(dailyForecast.reduce((acc, d) => acc + d.snowfallCm, 0) * 10) / 10;

    const freezingRaw = summitJson?.hourly?.freezing_level_height?.[0];
    const freezingLevelM =
      typeof freezingRaw === 'number' && Number.isFinite(freezingRaw)
        ? Math.round(freezingRaw)
        : null;

    const report: MountainWeatherReport = {
      lat,
      lng,
      timezone: String(summitJson?.timezone ?? 'UTC'),
      fetchedAtMs: Date.now(),
      fromCache: false,
      summit,
      base,
      windHoldRisk: computeWindHoldRisk(summit.windSpeedKmh, summit.windGustsKmh),
      freezingLevelM,
      snowfall24hCm,
      snowfall7dCm,
      dailyForecast,
    };

    writeCachedWeather(cacheKey, report);
    lastWeatherError = null;
    return { data: report, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach Open-Meteo weather API';
    const cached = readCachedWeather(cacheKey);
    if (cached) {
      lastWeatherError = `${message} (serving cached forecast)`;
      return { data: cached, error: lastWeatherError };
    }
    lastWeatherError = `Weather unavailable offline: ${message}`;
    return { data: null, error: lastWeatherError };
  }
}

export async function fetchMountainWeather(
  lat: number,
  lng: number,
  baseElevM?: number,
  summitElevM?: number,
): Promise<MountainWeatherReport | null> {
  const outcome = await fetchMountainWeatherWithStatus(lat, lng, baseElevM, summitElevM);
  return outcome.data;
}
