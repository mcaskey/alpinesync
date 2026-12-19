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

function deterministicHash(seedKey: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function buildCurvedCoordinates(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  curveOffset = 0,
  segments = 4,
): [number, number][] {
  if (segments <= 1) {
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
    if (i === 0) {
      coords.push([Number(fromLng.toFixed(5)), Number(fromLat.toFixed(5))]);
      continue;
    }
    if (i === segments) {
      coords.push([Number(toLng.toFixed(5)), Number(toLat.toFixed(5))]);
      continue;
    }
    const t = i / segments;
    const wave = Math.sin(t * Math.PI) * curveOffset;
    coords.push([
      Number((fromLng + dx * t + nx * wave).toFixed(5)),
      Number((fromLat + dy * t + ny * wave).toFixed(5)),
    ]);
  }
  return coords;
}

/**
 * Generates 5 smooth cable waypoints (4 segments) between lift stations,
 * strictly anchored at from and to nodes with subtle deterministic pylon sag alignment.
 */
export function buildLiftCableCoordinates(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  seedKey = '',
): [number, number][] {
  const segments = 4; // 5 smooth cable waypoints
  const cosLat = Math.max(0.35, Math.cos(toRad((fromLat + toLat) / 2)));
  const dxIso = (toLng - fromLng) * cosLat;
  const dyIso = toLat - fromLat;
  const chordIso = Math.hypot(dxIso, dyIso) || 1e-6;
  const nxIso = -dyIso / chordIso;
  const nyIso = dxIso / chordIso;

  const h = deterministicHash(seedKey || `${fromLng},${fromLat},${toLng},${toLat}`);
  const sign = h % 2 === 0 ? 1 : -1;
  const deflection = Math.min(0.00018, chordIso * 0.014) * sign;

  const coords: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    if (i === 0) {
      coords.push([fromLng, fromLat]);
      continue;
    }
    if (i === segments) {
      coords.push([toLng, toLat]);
      continue;
    }
    const t = i / segments;
    const offset = Math.sin(Math.PI * t) * deflection;
    const lng = fromLng + (toLng - fromLng) * t + (nxIso * offset) / cosLat;
    const lat = fromLat + (toLat - fromLat) * t + nyIso * offset;
    coords.push([Number(lng.toFixed(5)), Number(lat.toFixed(5))]);
  }
  return coords;
}

/**
 * Generates 15 to 17 deterministic alpine switchback waypoints (14 to 16 segments)
 * using multi-harmonic lateral terrain modulation following the slope descent,
 * strictly starting at [fromLng, fromLat] and ending at [toLng, toLat].
 */
export function buildAlpinePisteCoordinates(
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  options: {
    seedKey?: string;
    curveOffset?: number;
    switchbackIntensity?: number;
    segments?: number;
  } = {},
): [number, number][] {
  const h = deterministicHash(options.seedKey ?? `${fromLng}:${fromLat}:${toLng}:${toLat}`);
  const segments = options.segments ?? (15 + (h % 2)); // 15 or 16 segments -> 16 or 17 waypoints (strictly 14..18)
  const cosLat = Math.max(0.35, Math.cos(toRad((fromLat + toLat) / 2)));

  const dxIso = (toLng - fromLng) * cosLat;
  const dyIso = toLat - fromLat;
  const chordIso = Math.hypot(dxIso, dyIso) || 1e-6;

  const uxIso = dxIso / chordIso;
  const uyIso = dyIso / chordIso;
  const nxIso = -uyIso;
  const nyIso = uxIso;

  const sign =
    options.curveOffset !== undefined && options.curveOffset !== 0
      ? Math.sign(options.curveOffset)
      : h % 2 === 0
        ? 1
        : -1;

  const requestedAmp =
    options.curveOffset !== undefined ? Math.abs(options.curveOffset) : chordIso * 0.1;
  const primaryAmp = Math.min(Math.max(requestedAmp, chordIso * 0.055), Math.max(0.0005, chordIso * 0.24));
  const intensity = options.switchbackIntensity ?? 1.0;

  // Deterministic multi-harmonic switchback parameters
  const turns = 2.5 + ((h >>> 4) % 3) * 0.5; // 2.5, 3.0, or 3.5 alpine switchback turns
  const phase2 = (((h >>> 8) % 360) * Math.PI) / 180;
  const secondaryAmp = primaryAmp * 0.42 * intensity;
  const switchbackAmp = primaryAmp * 0.36 * intensity;

  const coords: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    if (i === 0) {
      coords.push([fromLng, fromLat]);
      continue;
    }
    if (i === segments) {
      coords.push([toLng, toLat]);
      continue;
    }

    const t = i / segments;
    const envelope = Math.sin(Math.PI * t);
    const taperedEnvelope = Math.pow(envelope, 0.85);

    // Multi-harmonic lateral terrain modulation:
    // 1) Broad valley contour arc
    const contourArc = sign * primaryAmp * envelope;
    // 2) Bowl shoulder S-bend
    const sBend = sign * secondaryAmp * Math.sin(2 * Math.PI * t);
    // 3) Rhythmic alpine switchbacks across the fall line
    const switchback = switchbackAmp * taperedEnvelope * Math.sin(turns * 2 * Math.PI * t + phase2);

    const lateralIso = contourArc + sBend + switchback;
    // Subtle longitudinal rounding at switchback apices while remaining strictly monotonic
    const alongEase = 0.018 * chordIso * taperedEnvelope * Math.cos(turns * 2 * Math.PI * t + phase2);

    const lng =
      fromLng + (toLng - fromLng) * t + (nxIso * lateralIso + uxIso * alongEase) / cosLat;
    const lat =
      fromLat + (toLat - fromLat) * t + (nyIso * lateralIso + uyIso * alongEase);

    coords.push([Number(lng.toFixed(5)), Number(lat.toFixed(5))]);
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
