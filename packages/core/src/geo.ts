const EARTH_RADIUS_M = 6_371_000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function computeBearingDeg(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  const brng = (toDeg(Math.atan2(y, x)) + 360) % 360;
  return Number(brng.toFixed(1));
}

export function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return diff;
}

export function buildCurvedCoordinates(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  curveOffset = 0,
  segments = 4,
): [number, number][] {
  if (curveOffset === 0 || segments <= 1) {
    return [
      [Number(fromLng.toFixed(5)), Number(fromLat.toFixed(5))],
      [Number(toLng.toFixed(5)), Number(toLat.toFixed(5))],
    ];
  }
  const dx = toLng - fromLng;
  const dy = toLat - fromLat;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const coords: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const wave = Math.sin(t * Math.PI) * curveOffset;
    coords.push([
      Number((fromLng + dx * t + nx * wave).toFixed(5)),
      Number((fromLat + dy * t + ny * wave).toFixed(5)),
    ]);
  }
  return coords;
}

export function parseHhMmToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 16 * 60;
  return h * 60 + m;
}
