export interface SolarPosition {
  azimuthDeg: number;
  altitudeDeg: number;
  hillshadeDirectionDeg: number;
  hillshadeExaggeration: number;
  isDaylight: boolean;
  summaryLabel: string;
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

function toCompassLabel(azimuthDeg: number): string {
  const normalized = ((azimuthDeg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return COMPASS_POINTS[idx];
}

/**
 * Computes solar azimuth, altitude, and MapLibre hillshade parameters using
 * NOAA solar declination and hour-angle equations for any latitude/longitude.
 */
export function computeSolarPosition(
  lat: number,
  lng: number,
  localHour: number,
  date?: Date,
): SolarPosition {
  const d = date ?? new Date();
  const hour = Math.max(0, Math.min(24, Number.isFinite(localHour) ? localHour : 12));

  const startOfYear = new Date(d.getFullYear(), 0, 0);
  const diffMs = d.getTime() - startOfYear.getTime();
  const dayOfYear = Math.max(1, Math.min(366, Math.floor(diffMs / 86_400_000)));

  // NOAA fractional year (radians)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hour - 12) / 24);

  // NOAA equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // NOAA solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // Approximate local standard meridian from longitude
  const tzOffsetHours = Math.round(lng / 15);
  const timeOffsetMin = eqTime + 4 * lng - 60 * tzOffsetHours;
  const trueSolarTimeMin = hour * 60 + timeOffsetMin;
  const hourAngleDeg = trueSolarTimeMin / 4 - 180;
  const ha = (hourAngleDeg * Math.PI) / 180;
  const latRad = (lat * Math.PI) / 180;

  const cosZenith = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(ha)),
  );
  const zenithRad = Math.acos(cosZenith);
  const altitudeDeg = Number((90 - (zenithRad * 180) / Math.PI).toFixed(1));

  // Azimuth clockwise from North (0 = N, 90 = E, 180 = S, 270 = W)
  const sinAz = -Math.cos(decl) * Math.sin(ha);
  const cosAz =
    Math.sin(decl) * Math.cos(latRad) -
    Math.cos(decl) * Math.sin(latRad) * Math.cos(ha);
  const rawAzimuth = (((Math.atan2(sinAz, cosAz) * 180) / Math.PI) + 360) % 360;
  const azimuthDeg = Number(rawAzimuth.toFixed(1));

  const hillshadeDirectionDeg = Number((((azimuthDeg + 360) % 360)).toFixed(1));
  const isDaylight = altitudeDeg > 0;
  const normAlt = Math.max(0, Math.min(1, altitudeDeg / 65));
  const hillshadeExaggeration = isDaylight
    ? Number((0.72 - normAlt * 0.3).toFixed(2))
    : 0.36;

  const compass = toCompassLabel(azimuthDeg);
  const summaryLabel = isDaylight
    ? `${compass} ${Math.round(azimuthDeg)}° · ${Math.round(altitudeDeg)}° alt`
    : `Below horizon · ${Math.round(altitudeDeg)}°`;

  return {
    azimuthDeg,
    altitudeDeg,
    hillshadeDirectionDeg,
    hillshadeExaggeration,
    isDaylight,
    summaryLabel,
  };
}
